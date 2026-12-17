/**
 * useAdminMode - composes the builder's hooks into one API for MapPage.
 *
 * - useAdminModeToggle  — the session: load the draft, save, discard, dialog
 * - useEntityDrag       — gesture ends on the canvas
 * - useEntityCRUD       — create, duplicate, change, delete records
 * - useAlignmentTools   — align, distribute, nudge, batch rotation
 * - useAdminKeyboard    — keyboard handler for every editing context
 *
 * Everything here changes the map draft; only the session hook talks to the API.
 */

import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect } from "react";
import { setIconLabelOffsetChangeCallback } from "../components/canvas/pixi/renderers/icons";
import { setSpaceLabelOffsetChangeCallback } from "../components/canvas/pixi/renderers/spaces";
import { getLatestCursorWorldPos } from "../components/canvas/pixi/cursor-tracker";
import { type ClipboardItem, copyToClipboard, getClipboardForPaste } from "../lib/clipboard";
import {
	buildFillerFromClipboard,
	copyFillerToClipboard,
	hasFillerInClipboard,
} from "../lib/filler-clipboard";
import { commitOverrides } from "../lib/draft-overrides";
import { useSectionEditStore } from "../store/section-edit-store";
import { useSelectionStore } from "../store/selection-store";
import { useAdminModeToggle, useAlignmentTools, useEntityCRUD, useEntityDrag } from "./admin-mode";
import type { UseAdminModeParams } from "./admin-mode";
import { useAdminKeyboard } from "./admin-mode/useAdminKeyboard";
import { getDraft } from "../store/map-draft-store";

export type { UseAdminModeParams };

// No-op requestRender — store updates cascade through React subscriptions
const noopRequestRender = () => {};

export function useAdminMode(params: UseAdminModeParams) {
	const queryClient = useQueryClient();

	// A label dragged on the canvas (desk label or icon name) ends here.
	useEffect(() => {
		const commit = () => commitOverrides();
		setSpaceLabelOffsetChangeCallback(commit);
		setIconLabelOffsetChangeCallback(commit);
		return () => {
			setSpaceLabelOffsetChangeCallback(undefined);
			setIconLabelOffsetChangeCallback(undefined);
		};
	}, []);

	const drag = useEntityDrag();
	const alignment = useAlignmentTools({ params });
	const crud = useEntityCRUD({ params });
	const session = useAdminModeToggle({ params, queryClient });

	// ── Copy/Paste callbacks ──
	const handleCopy = useCallback(() => {
		// Wall fillers live in the section-edit-store, not in the layout — they
		// have their own clipboard. Check the unified selection store first.
		const sel = useSelectionStore.getState().selection;
		if (sel.type === "entities" && sel.itemType === "filler" && sel.ids.length === 1) {
			const section = getDraft().sections.get(sel.ids[0]);
			if (section) copyFillerToClipboard(section);
			return;
		}

		const {
			selectedItemIds,
			selectedItemType,
			selectedVisualId,
			icons,
			objects,
			spaces,
			defaultLayout,
		} = params;

		const items: ClipboardItem[] = [];

		// Multi-select: selectedItemType + selectedItemIds covers the
		// shift-click selection of any entity type. Single-visual fallback
		// (selectedVisualId) catches click-without-shift on an icon/object.
		if (selectedItemType === "icon" && selectedItemIds.length > 0) {
			for (const id of selectedItemIds) {
				const icon = icons.find((i) => i.id === id);
				if (!icon) continue;
				const pos = defaultLayout?.positions?.[icon.id];
				items.push({
					type: "icon",
					templateId: icon.templateId,
					offsetX: pos?.x ?? icon.x,
					offsetY: pos?.y ?? icon.y,
					width: icon.width,
					height: icon.height,
				});
			}
		} else if (selectedItemType === "object" && selectedItemIds.length > 0) {
			for (const id of selectedItemIds) {
				const obj = objects.find((o) => o.id === id);
				if (!obj) continue;
				const pos = defaultLayout?.positions?.[obj.id];
				items.push({
					type: "object",
					templateId: obj.templateId,
					offsetX: pos?.x ?? obj.x,
					offsetY: pos?.y ?? obj.y,
					rotation: pos?.rotation ?? obj.rotation,
					flip: obj.flip,
					width: obj.width,
					height: obj.height,
				});
			}
		} else if (selectedItemType === "space" && selectedItemIds.length > 0) {
			for (const spaceId of selectedItemIds) {
				const space = spaces.find((s) => s._id === spaceId);
				const pos = defaultLayout?.positions?.[spaceId];
				if (!space?.template_id || !pos) continue;
				items.push({
					type: "space",
					templateId: space.template_id,
					offsetX: pos.x,
					offsetY: pos.y,
					rotation: pos.rotation ?? 0,
					flip: pos.flip,
					width: pos.width,
					height: pos.height,
					labelOffset: pos?.labelOffset,
				});
			}
		} else if (selectedVisualId) {
			// Fallback: single icon or object via selectedVisualId.
			const icon = icons.find((i) => i.id === selectedVisualId);
			if (icon) {
				const pos = defaultLayout?.positions?.[icon.id];
				items.push({
					type: "icon",
					templateId: icon.templateId,
					offsetX: pos?.x ?? icon.x,
					offsetY: pos?.y ?? icon.y,
					width: icon.width,
					height: icon.height,
				});
			}
			const obj = objects.find((o) => o.id === selectedVisualId);
			if (obj) {
				const pos = defaultLayout?.positions?.[obj.id];
				items.push({
					type: "object",
					templateId: obj.templateId,
					offsetX: pos?.x ?? obj.x,
					offsetY: pos?.y ?? obj.y,
					rotation: obj.rotation,
					flip: obj.flip,
					width: obj.width,
					height: obj.height,
				});
			}
		}

		if (items.length > 0) {
			copyToClipboard(items);
		}
	}, [params]);

	const handlePaste = useCallback(() => {
		// Wall-filler paste path runs first — its own clipboard, no template.
		if (hasFillerInClipboard()) {
			const cursorPos = getLatestCursorWorldPos() ?? { x: 0, y: 0 };
			const newFiller = buildFillerFromClipboard(cursorPos);
			if (newFiller) {
				useSectionEditStore.getState().addSection(newFiller);
				useSelectionStore.getState().select({
					type: "entities",
					ids: [newFiller.id],
					itemType: "filler",
				});
			}
			return;
		}

		// Anchor at the latest canvas cursor position. Falls back to the
		// stacking-offset paste if the cursor isn't tracked (cursor never
		// entered the canvas this session).
		const cursorPos = getLatestCursorWorldPos();
		const result = getClipboardForPaste(cursorPos);
		if (!result) return;

		// Same-type items go in as one batch: one undo step per type.
		const batches: Record<
			"space" | "icon" | "object",
			Array<{
				entityType: "space" | "icon" | "object";
				sourceData: import("./admin-mode/types").DuplicateEntityData;
				dropPosition: { x: number; y: number };
			}>
		> = { space: [], icon: [], object: [] };

		for (const item of result.items) {
			batches[item.type].push({
				entityType: item.type,
				sourceData: {
					templateId: item.templateId,
					width: item.width,
					height: item.height,
					rotation: item.rotation,
					flip: item.flip,
					labelOffset: item.labelOffset,
				},
				dropPosition: { x: item.pasteX, y: item.pasteY },
			});
		}

		for (const list of Object.values(batches)) {
			if (list.length === 0) continue;
			if (list.length === 1) {
				crud.handleDuplicateEntity(list[0].entityType, list[0].sourceData, list[0].dropPosition);
			} else {
				crud.handleDuplicateBatch(list);
			}
		}
	}, [crud.handleDuplicateEntity, crud.handleDuplicateBatch]);

	// ── Unified keyboard handler ──
	useAdminKeyboard({
		isEditMode: session.isEditMode,
		selectedItemIds: params.selectedItemIds,
		selectedItemType: params.selectedItemType,
		setSelectedItemIds: params.setSelectedItemIds,
		setSelectedItemType: params.setSelectedItemType,
		selectedVisualId: params.selectedVisualId,
		setSelectedVisualId: params.setSelectedVisualId,
		handleAlign: alignment.handleAlign,
		handleDistribute: alignment.handleDistribute,
		handleNudge: alignment.handleNudge,
		handleDeleteIcon: crud.handleDeleteIcon,
		handleDeleteObject: crud.handleDeleteObject,
		handleDeleteLabel: crud.handleDeleteLabel,
		handleDeleteSpace: crud.handleDeleteSpace,
		handleDeleteBatch: crud.handleDeleteBatch,
		icons: params.icons,
		objects: params.objects,
		spaces: params.spaces,
		requestRender: noopRequestRender,
		handleCopy,
		handlePaste,
		openLabelEditor: params.openLabelEditor,
	});

	return {
		// Session
		isEditMode: session.isEditMode,
		isLoading: session.isLoading,
		isDirty: session.isDirty,
		enterAdminMode: session.enterAdminMode,
		requestSave: session.requestSave,
		requestLeave: session.requestLeave,
		confirmSave: session.confirmSave,
		discard: session.discard,
		keepEditing: session.keepEditing,
		dialog: session.dialog,
		newMapPrompt: session.newMapPrompt,
		dismissNewMapPrompt: session.dismissNewMapPrompt,

		// Gesture ends
		handlePositionChange: drag.handlePositionChange,
		handleGroupPositionChange: drag.handleGroupPositionChange,
		handleSizeChange: drag.handleSizeChange,

		...crud,

		handleBatchRotation: alignment.handleBatchRotation,
		handleAlign: alignment.handleAlign,
		handleDistribute: alignment.handleDistribute,
		handleNudge: alignment.handleNudge,
	};
}
