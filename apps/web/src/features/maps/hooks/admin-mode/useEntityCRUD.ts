/**
 * useEntityCRUD - create, duplicate, change and delete spaces, icons,
 * objects and labels. Every handler changes the map draft only; each call
 * is one undo step.
 */

import { useToast } from "@/components/feedback/Toast";
import type { FloorObjectTheme, LayoutPosition } from "@/lib/api";
import { clampSize } from "@app/map-core";
import { useCallback } from "react";
import { entitySize } from "../../components/canvas/pixi/entity-size";
import { getFloorMetrics } from "../../components/canvas/pixi/floor-metrics";
import { playDespawn } from "../../components/canvas/pixi/utils/despawn";
import { ICON_COLOR_DEFAULT } from "../../lib/icon-colors";
import {
	type MapDraft,
	type RecordKind,
	addIcon,
	addLabel,
	addObject,
	addSpace,
	newRecordId,
	patchPositions,
	removeRecords,
	updateLabel,
	updateObject,
} from "../../lib/map-draft";
import { useAdminCanvasStore } from "../../store/admin-canvas-store";
import { editDraft, getDraft } from "../../store/map-draft-store";
import type { DuplicateEntityData } from "../../types";
import type { UseAdminModeParams } from "./types";

function pluralize(label: string, count: number): string {
	return count === 1 ? label : `${label}s`;
}

interface DuplicateItem {
	entityType: "space" | "icon" | "object";
	sourceData: DuplicateEntityData;
	dropPosition: { x: number; y: number };
}

interface UseEntityCRUDDeps {
	params: Pick<
		UseAdminModeParams,
		| "placeId"
		| "objects"
		| "spaceTypes"
		| "spaceTemplates"
		| "iconTemplates"
		| "objectTemplates"
		| "setSelectedItemIds"
		| "setSelectedItemType"
		| "setSelectedVisualId"
	>;
}

const MAX_BATCH_POOFS = 12;

export function useEntityCRUD({ params }: UseEntityCRUDDeps) {
	const {
		placeId,
		objects,
		spaceTypes,
		spaceTemplates,
		iconTemplates,
		objectTemplates,
		setSelectedItemIds,
		setSelectedItemType,
		setSelectedVisualId,
	} = params;

	const { showToast } = useToast();

	/** Add a desk from its template. Returns the draft unchanged when the template has no space type. */
	const withNewDesk = useCallback(
		(draft: MapDraft, id: string, templateId: string, position: LayoutPosition): MapDraft => {
			const template = spaceTemplates.get(templateId);
			const spaceType = spaceTypes.find((st) => st._id === template?.space_type_id);
			if (!placeId || !template || !spaceType) return draft;
			return addSpace(draft, { id, floorId: placeId, spaceType, templateId, position });
		},
		[placeId, spaceTemplates, spaceTypes],
	);

	const handleCreateFromTemplate = useCallback(
		(
			templateId: string,
			resourceType: "space" | "icon" | "object",
			position: { x: number; y: number },
		) => {
			if (!placeId) return;
			const id = newRecordId();

			if (resourceType === "space") {
				editDraft((draft) => withNewDesk(draft, id, templateId, { ...position, rotation: 0 }));
			} else if (resourceType === "icon") {
				const template = iconTemplates.get(templateId);
				const color = useAdminCanvasStore.getState().iconDefaultColor;
				editDraft((draft) =>
					addIcon(draft, {
						id,
						floorId: placeId,
						templateId,
						name: template?.name || "New Icon",
						color: color === ICON_COLOR_DEFAULT ? undefined : color,
						position: {
							...position,
							rotation: 0,
							width: template?.width,
							height: template?.height,
						},
					}),
				);
			} else {
				const template = objectTemplates.get(templateId);
				const theme = useAdminCanvasStore.getState().pendingTemplate?.theme;
				editDraft((draft) =>
					addObject(draft, {
						id,
						floorId: placeId,
						templateId,
						name: template?.name || "New Object",
						theme,
						position: {
							...position,
							rotation: 0,
							width: template?.width,
							height: template?.height,
						},
					}),
				);
			}
		},
		[placeId, iconTemplates, objectTemplates, withNewDesk],
	);

	/** Swap variant, keeping each object's scale against its old template. */
	const handleBatchObjectVariant = useCallback(
		async (objectIds: string[], newTemplateId: string) => {
			const newTemplate = objectTemplates.get(newTemplateId);
			if (!newTemplate) return;

			let updated = 0;
			editDraft((draft) => {
				let next = draft;
				const sizes: Record<string, Partial<LayoutPosition>> = {};
				for (const objectId of objectIds) {
					const obj = objects.find((o) => o.id === objectId);
					if (!obj || obj.templateId === newTemplateId) continue;
					const oldTemplate = obj.templateId ? objectTemplates.get(obj.templateId) : undefined;
					const currentW = entitySize(objectId, obj, oldTemplate ?? newTemplate).width;
					const oldNativeW = oldTemplate?.width ?? currentW;
					const scale = oldNativeW > 0 ? currentW / oldNativeW : 1;
					const { width, height } = clampSize(
						getFloorMetrics(),
						"object",
						newTemplate,
						newTemplate.width * scale,
					);
					next = updateObject(next, objectId, { template_id: newTemplateId });
					sizes[objectId] = { width, height };
					updated++;
				}
				return patchPositions(next, sizes);
			});

			if (objectIds.length > 1) showToast(`${updated} ${pluralize("object", updated)} updated`);
		},
		[objects, objectTemplates, showToast],
	);

	const handleChangeObjectVariant = useCallback(
		(objectId: string, newTemplateId: string) =>
			handleBatchObjectVariant([objectId], newTemplateId),
		[handleBatchObjectVariant],
	);

	const handleBatchObjectTheme = useCallback(
		async (objectIds: string[], theme: FloorObjectTheme) => {
			editDraft((draft) =>
				objectIds.reduce((next, id) => updateObject(next, id, { theme }), draft),
			);
			if (objectIds.length > 1) {
				showToast(`${objectIds.length} ${pluralize("object", objectIds.length)} updated`);
			}
		},
		[showToast],
	);

	const handleCreateLabel = useCallback(
		async (
			text: string,
			position: { x: number; y: number },
			style?: { fontSize?: number; color?: string; hasBackground?: boolean },
		): Promise<string | null> => {
			const trimmed = text.trim();
			if (!placeId || !trimmed) return null;
			const id = newRecordId();
			editDraft((draft) =>
				addLabel(draft, { id, floorId: placeId, text: trimmed, ...style, position }),
			);
			return id;
		},
		[placeId],
	);

	const handleUpdateLabel = useCallback(
		async (
			labelId: string,
			updates: { text?: string; fontSize?: number; color?: string; hasBackground?: boolean },
		) => {
			editDraft((draft) => updateLabel(draft, labelId, updates), `label:${labelId}`);
		},
		[],
	);

	const handleDuplicateBatch = useCallback(
		async (items: DuplicateItem[]) => {
			if (!placeId || items.length === 0) return;
			const newSpaceIds: string[] = [];
			let created = 0;

			editDraft((draft) => {
				let next = draft;
				for (const { entityType, sourceData, dropPosition } of items) {
					const id = newRecordId();
					const before = next;
					const position: LayoutPosition = {
						...dropPosition,
						width: sourceData.width,
						height: sourceData.height,
						flip: sourceData.flip,
					};
					if (entityType === "icon") {
						next = addIcon(next, {
							id,
							floorId: placeId,
							templateId: sourceData.templateId,
							name: iconTemplates.get(sourceData.templateId)?.name || "Icon",
							color: sourceData.color,
							position,
						});
					} else if (entityType === "object") {
						next = addObject(next, {
							id,
							floorId: placeId,
							templateId: sourceData.templateId,
							name: objectTemplates.get(sourceData.templateId)?.name || "Object",
							theme: sourceData.theme,
							position: { ...position, rotation: sourceData.rotation ?? 0 },
						});
					} else {
						next = withNewDesk(next, id, sourceData.templateId, {
							...position,
							rotation: sourceData.rotation ?? 0,
							labelOffset: sourceData.labelOffset,
						});
						if (next !== before) newSpaceIds.push(id);
					}
					if (next !== before) created++;
				}
				return next;
			});

			if (newSpaceIds.length > 0) {
				setSelectedItemIds(newSpaceIds);
				setSelectedItemType("space");
			}
			if (items.length > 1 && created > 0) {
				const type = items[0].entityType;
				let label = type === "icon" ? "Icon" : type === "object" ? "Object" : "Space";
				if (type === "space") {
					const template = spaceTemplates.get(items[0].sourceData.templateId);
					label = spaceTypes.find((st) => st._id === template?.space_type_id)?.name ?? label;
				}
				showToast(`${created} ${pluralize(label, created)} created`);
			}
		},
		[
			placeId,
			iconTemplates,
			objectTemplates,
			spaceTemplates,
			spaceTypes,
			withNewDesk,
			setSelectedItemIds,
			setSelectedItemType,
			showToast,
		],
	);

	const handleDuplicateEntity = useCallback(
		(
			entityType: "space" | "icon" | "object",
			sourceData: DuplicateEntityData,
			dropPosition: { x: number; y: number },
		) => handleDuplicateBatch([{ entityType, sourceData, dropPosition }]),
		[handleDuplicateBatch],
	);

	/** Delete from the draft. Undo brings everything back; nothing is stored until the map is saved. */
	const handleDeleteBatch = useCallback(
		async (type: RecordKind | "filler", ids: string[]) => {
			if (ids.length === 0 || type === "filler") return;
			const gone = new Set(ids);
			setSelectedVisualId(null);
			setSelectedItemIds((prev) => prev.filter((id) => !gone.has(id)));
			setSelectedItemType(null);

			let label = type[0].toUpperCase() + type.slice(1);
			if (type === "space") {
				const first = getDraft().spaces.find((s) => s._id === ids[0]);
				label = spaceTypes.find((st) => st._id === first?.space_type_id)?.name ?? label;
			}

			await Promise.all(ids.map((id, index) => playDespawn(type, id, index < MAX_BATCH_POOFS)));
			editDraft((draft) => removeRecords(draft, type, ids));

			if (ids.length > 1) showToast(`${ids.length} ${pluralize(label, ids.length)} deleted`);
		},
		[spaceTypes, setSelectedItemIds, setSelectedItemType, setSelectedVisualId, showToast],
	);

	const handleDeleteSpace = useCallback(
		(spaceId: string) => handleDeleteBatch("space", [spaceId]),
		[handleDeleteBatch],
	);
	const handleDeleteIcon = useCallback(
		(iconId: string) => handleDeleteBatch("icon", [iconId]),
		[handleDeleteBatch],
	);
	const handleDeleteObject = useCallback(
		(objectId: string) => handleDeleteBatch("object", [objectId]),
		[handleDeleteBatch],
	);
	const handleDeleteLabel = useCallback(
		(labelId: string) => handleDeleteBatch("label", [labelId]),
		[handleDeleteBatch],
	);

	return {
		handleCreateFromTemplate,
		handleDuplicateEntity,
		handleDuplicateBatch,
		handleChangeObjectVariant,
		handleBatchObjectVariant,
		handleBatchObjectTheme,
		handleCreateLabel,
		handleUpdateLabel,
		handleDeleteLabel,
		handleDeleteSpace,
		handleDeleteIcon,
		handleDeleteObject,
		handleDeleteBatch,
	};
}
