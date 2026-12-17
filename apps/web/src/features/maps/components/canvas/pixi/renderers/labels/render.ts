/**
 * Label Rendering — render loop for standalone text labels.
 *
 * Container caching mirrors the objects renderer: reuse containers across
 * renders, updating only position / text / selection state for smooth drags.
 * Visual updates flow through the shared text-label handle (utils/text-label).
 */

import type * as PIXI from "pixi.js";
import type { LabelInstance, MapOrientation } from "../../../../../types";
import { isEntityDragging } from "../../drag-manager";
import { getTextLabelHandle } from "../../utils/text-label";
import { createLabelVisual, labelInstanceToStyle } from "./create";
import { adminState, containerCache, positionOverrides } from "./state";

/**
 * Render all standalone labels as PixiJS containers.
 */
export function renderLabels(
	container: PIXI.Container,
	labels: LabelInstance[],
	selectedVisualId: string | null,
	selectedVisualIds: string[],
	hoveredVisualId: string | null,
	onSelect: (labelId: string, addToSelection?: boolean) => void,
	onHover: (labelId: string | null) => void,
	mapOrientation: MapOrientation,
): void {
	const currentIds = new Set(labels.map((l) => l.id));

	// Remove containers for labels that no longer exist.
	for (const id of Array.from(containerCache.keys())) {
		if (!currentIds.has(id)) {
			const cached = containerCache.get(id);
			if (cached) {
				container.removeChild(cached);
				cached.destroy({ children: true });
				containerCache.delete(id);
			}
		}
	}

	for (const label of labels) {
		const isSelected = selectedVisualIds.includes(label.id) || label.id === selectedVisualId;
		const isHovered = label.id === hoveredVisualId;
		const existing = containerCache.get(label.id);

		if (existing) {
			updateLabelContainer(existing, label, isSelected, isHovered, mapOrientation);
		} else {
			const labelContainer = createLabelVisual(
				label,
				isSelected,
				isHovered,
				onSelect,
				onHover,
				mapOrientation,
			);
			labelContainer.label = `label_${label.id}`;
			container.addChild(labelContainer);
			containerCache.set(label.id, labelContainer);
		}
	}
}

/** Update an existing label container without recreating it. */
function updateLabelContainer(
	container: PIXI.Container,
	label: LabelInstance,
	isSelected: boolean,
	isHovered: boolean,
	mapOrientation: MapOrientation,
): void {
	// Position: prefer drag/nudge/align override, else data. Skip entirely
	// while this label is part of an in-flight drag — no override exists
	// until pointerup, and a mid-drag re-render would snap it back.
	if (!isEntityDragging(label.id)) {
		const override = positionOverrides.get(label.id);
		if (override) {
			container.position.set(override.x, override.y);
		} else {
			container.position.set(label.x, label.y);
		}
	}
	container.rotation = -((mapOrientation * Math.PI) / 180);

	const handle = getTextLabelHandle(container);
	const prev = (container as PIXI.Container & { _label?: LabelInstance })._label;
	const styleChanged =
		!prev ||
		prev.text !== label.text ||
		prev.fontSize !== label.fontSize ||
		prev.color !== label.color ||
		prev.hasBackground !== label.hasBackground ||
		prev.backgroundColor !== label.backgroundColor ||
		prev.maxWidth !== label.maxWidth;

	if (handle && styleChanged) {
		// Re-lays text + redraws pill/rings + hitArea in one pass.
		handle.setText(labelInstanceToStyle(label));
	}
	handle?.setSelected(isSelected);
	handle?.setHover(isHovered);

	(container as PIXI.Container & { _label?: LabelInstance })._label = label;

	container.eventMode = adminState.isEditMode ? "static" : "none";
	container.cursor = adminState.isEditMode ? "grab" : "default";
}
