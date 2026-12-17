/**
 * Label Creation — visual container factory for standalone text labels.
 *
 * Visuals come from the shared text-label util (same pill/rings/text as
 * space + icon labels). This module owns only what's freestanding-specific:
 * freeform drag (DragType "label", no guide snap), multi-select group drag,
 * and the `_label` data stash.
 *
 * Reads module-level state (./state.ts) so handlers always see current admin
 * mode + selection without stale closures.
 */

import { FLOOR_LABEL_DEFAULT_COLOR, FLOOR_LABEL_DEFAULT_FONT_SIZE } from "@app/core-domain";
import type * as PIXI from "pixi.js";
import type { LabelInstance, MapOrientation } from "../../../../../types";
import { isDragInProgress, startDrag } from "../../drag-manager";
import { type TextLabelStyle, buildTextLabel } from "../../utils/text-label";
import { adminState, containerCache, positionOverrides } from "./state";

/** Fixed pill padding — freestanding labels keep their historical 6/4 px
 *  instead of the space-label font-scaled formula. */
const RING_PADDING_X = 6;
const RING_PADDING_Y = 4;

/** Shared style mapping: LabelInstance → text-label util style. */
export function labelInstanceToStyle(label: LabelInstance): TextLabelStyle {
	return {
		lines: label.text.split("\n"),
		fontSize: label.fontSize ?? FLOOR_LABEL_DEFAULT_FONT_SIZE,
		color: label.color ?? FLOOR_LABEL_DEFAULT_COLOR,
		hasBackground: label.hasBackground ?? false,
		backgroundColor: label.backgroundColor,
		wrapWidth: label.maxWidth,
		paddingX: RING_PADDING_X,
		paddingY: RING_PADDING_Y,
		boundsMode: "measure",
	};
}

/** Build the freeform position override written on drag end. */
function makeLabelDropOverride(position: { x: number; y: number }) {
	return { x: position.x, y: position.y };
}

/**
 * Create a single label visual container.
 */
export function createLabelVisual(
	label: LabelInstance,
	isSelected: boolean,
	isHovered: boolean,
	onSelect: (labelId: string, addToSelection?: boolean) => void,
	onHover: (labelId: string | null) => void,
	mapOrientation: MapOrientation,
): PIXI.Container {
	const handle = buildTextLabel(labelInstanceToStyle(label));
	const container = handle.container;
	container.position.set(label.x, label.y);
	// Counter-rotate so the text stays horizontal in screen space regardless
	// of the master map orientation.
	container.rotation = -((mapOrientation * Math.PI) / 180);
	(container as PIXI.Container & { _label?: LabelInstance })._label = label;
	handle.setSelected(isSelected);
	handle.setHover(isHovered);

	// ── Interaction (admin mode only) ──
	container.on("pointerdown", (e: PIXI.FederatedPointerEvent) => {
		if (!adminState.isEditMode) return;
		const isCtrlHeld = e.ctrlKey || e.metaKey;
		e.stopPropagation();

		// Group drag when this label is part of a multi-selection.
		const isInMultiSelect =
			adminState.selectedLabelIds.length > 1 && adminState.selectedLabelIds.includes(label.id);

		if (isInMultiSelect && !isCtrlHeld) {
			const groupItems: Array<{
				id: string;
				container: PIXI.Container;
				startX: number;
				startY: number;
			}> = [];
			for (const selectedId of adminState.selectedLabelIds) {
				const c = containerCache.get(selectedId);
				if (c) {
					groupItems.push({
						id: selectedId,
						container: c,
						startX: c.position.x,
						startY: c.position.y,
					});
				}
			}
			startDrag({
				id: label.id,
				type: "label",
				container,
				mouseX: e.globalX,
				mouseY: e.globalY,
				onSelectCallback: () => {},
				onDragComplete: (position) => {
					positionOverrides.set(label.id, makeLabelDropOverride(position));
				},
				groupItems,
				onGroupDragComplete: (positions) => {
					for (const pos of positions) {
						positionOverrides.set(pos.id, makeLabelDropOverride(pos));
					}
					adminState.onGroupPositionChange?.(positions);
				},
			});
		} else {
			startDrag({
				id: label.id,
				type: "label",
				container,
				mouseX: e.globalX,
				mouseY: e.globalY,
				onSelectCallback: () => onSelect(label.id, isCtrlHeld),
				onDragComplete: (position) => {
					positionOverrides.set(label.id, makeLabelDropOverride(position));
				},
			});
		}
	});

	container.on("pointerover", () => {
		if (!adminState.isEditMode) return;
		if (isDragInProgress()) return;
		onHover(label.id);
	});
	container.on("pointerout", () => {
		if (!adminState.isEditMode) return;
		if (isDragInProgress()) return;
		onHover(null);
	});

	container.eventMode = adminState.isEditMode ? "static" : "none";
	container.cursor = adminState.isEditMode ? "grab" : "default";

	return container;
}
