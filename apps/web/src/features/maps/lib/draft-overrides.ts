/**
 * The renderers keep in-gesture values (a drag in progress, a resize, a label
 * being nudged) in their own override maps so a pointer move never touches
 * React. When the gesture ends, `commitOverrides` copies them into the map
 * draft as one undo step and empties the maps.
 */

import type { LayoutPosition } from "@/lib/api";
import { clearAllSizeOverrides, getAllSizeOverrides } from "../components/canvas/pixi/entity-size";
import {
	clearAllPositionOverrides as clearIconPositions,
	clearIconLabelOffsetPreviews,
	getAllPositionOverrides as getIconPositions,
	iconLabelOffsetPreviewOverrides,
} from "../components/canvas/pixi/renderers/icons";
import {
	clearAllPositionOverrides as clearLabelPositions,
	getAllPositionOverrides as getLabelPositions,
} from "../components/canvas/pixi/renderers/labels";
import {
	clearAllPositionOverrides as clearObjectPositions,
	getAllPositionOverrides as getObjectPositions,
} from "../components/canvas/pixi/renderers/objects";
import {
	clearAllLabelOffsetPreviews,
	clearAllPositionOverrides as clearSpacePositions,
	getAllPositionOverrides as getSpacePositions,
} from "../components/canvas/pixi/renderers/spaces";
import { labelOffsetPreviewOverrides } from "../components/canvas/pixi/renderers/spaces/state";
import { editDraft, getDraft } from "../store/map-draft-store";

function defined<T extends object>(value: T): Partial<T> {
	const out: Partial<T> = {};
	for (const key of Object.keys(value) as (keyof T)[]) {
		if (value[key] !== undefined) out[key] = value[key];
	}
	return out;
}

/** Throw away every in-gesture value without touching the draft. */
export function discardOverrides(): void {
	clearSpacePositions();
	clearIconPositions();
	clearObjectPositions();
	clearLabelPositions();
	clearAllSizeOverrides();
	clearAllLabelOffsetPreviews();
	clearIconLabelOffsetPreviews();
}

/**
 * Copy every in-gesture value into the draft's positions as one undo step.
 * `mergeKey` folds rapid repeats of the same control (a slider) into one step.
 */
export function commitOverrides(mergeKey?: string): void {
	const stored = getDraft().positions;
	const next: Record<string, LayoutPosition> = {};
	const merge = (id: string, patch: Partial<LayoutPosition>) => {
		const existing = next[id] ?? stored[id];
		if (existing) next[id] = { ...existing, ...patch };
	};

	for (const [id, pos] of getSpacePositions()) {
		if (Number.isNaN(pos.x) || Number.isNaN(pos.y)) merge(id, defined({ rotation: pos.rotation }));
		else merge(id, defined({ x: pos.x, y: pos.y, rotation: pos.rotation }));
	}
	for (const [id, pos] of getIconPositions()) merge(id, defined(pos));
	for (const [id, pos] of getObjectPositions()) merge(id, defined(pos));
	for (const [id, pos] of getLabelPositions()) merge(id, defined(pos));
	for (const [id, size] of getAllSizeOverrides()) {
		merge(id, { width: size.width, height: size.height });
	}
	for (const [id, labelOffset] of labelOffsetPreviewOverrides) merge(id, { labelOffset });
	for (const [id, labelOffset] of iconLabelOffsetPreviewOverrides) merge(id, { labelOffset });

	clearSpacePositions();
	clearIconPositions();
	clearObjectPositions();
	clearLabelPositions();
	clearAllSizeOverrides();
	clearAllLabelOffsetPreviews();
	clearIconLabelOffsetPreviews();

	if (Object.keys(next).length === 0) return;
	editDraft((draft) => ({ ...draft, positions: { ...draft.positions, ...next } }), mergeKey);
}
