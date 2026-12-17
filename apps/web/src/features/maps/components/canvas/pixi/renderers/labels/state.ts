/**
 * Module-level state for standalone text-label rendering.
 * Mirrors the objects renderer's state module (container cache + position
 * override map) but trimmed — labels have no size/rotation handles.
 */

import type * as PIXI from "pixi.js";

/** Container cache — maps label ID to its PIXI container so we reuse
 *  containers across renders instead of recreating them (smooth dragging). */
export const containerCache = new Map<string, PIXI.Container>();

/** Position override entry — freeform pixel position (labels never snap to guides). */
export type LabelPositionOverride = {
	x: number;
	y: number;
};

export const positionOverrides = new Map<string, LabelPositionOverride>();

/** Mutable admin state read by handlers at runtime (not closure-captured). */
export const adminState = {
	isEditMode: false,
	selectedLabelIds: [] as string[],
	/** Group-drag callback (multi-select). */
	onGroupPositionChange: undefined as
		| ((positions: Array<{ id: string; x: number; y: number }>) => void)
		| undefined,
	/** Position-change callback — marks unsaved + persists on drag end. */
	onPositionChange: undefined as
		| ((resourceId: string, position: { x: number; y: number }) => void)
		| undefined,
};

export function setLabelAdminModeState(
	isAdmin: boolean,
	onPositionChange?: (resourceId: string, position: { x: number; y: number }) => void,
): void {
	adminState.isEditMode = isAdmin;
	adminState.onPositionChange = onPositionChange;
}

export function setSelectedLabelIds(ids: string[]): void {
	adminState.selectedLabelIds = ids;
}

export function setLabelGroupPositionChangeCallback(
	callback?: (positions: Array<{ id: string; x: number; y: number }>) => void,
): void {
	adminState.onGroupPositionChange = callback;
}

/** Get all position overrides (copy) for batch saving. */
export function getAllPositionOverrides(): Map<string, LabelPositionOverride> {
	return new Map(positionOverrides);
}

/** Clear all position overrides (cancel without save). */
export function clearAllPositionOverrides(): void {
	positionOverrides.clear();
}

/** Set a position override for a specific label (drag / alignment / nudge). */
export function setPositionOverride(labelId: string, position: LabelPositionOverride): void {
	positionOverrides.set(labelId, position);
}

/** Clear the position override for a specific label. */
export function clearPositionOverride(labelId: string): void {
	positionOverrides.delete(labelId);
}

/** Destroy and clear the container cache (unmount / floor switch). */
export function clearLabelContainerCache(): void {
	for (const container of containerCache.values()) {
		container.destroy({ children: true });
	}
	containerCache.clear();
	positionOverrides.clear();
}
