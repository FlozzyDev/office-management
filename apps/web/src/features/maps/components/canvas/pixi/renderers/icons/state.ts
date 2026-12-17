/**
 * Module-level state for icon rendering
 * Shared Maps, mutable variables, and getter/setter exports
 */

import type * as PIXI from "pixi.js";
import type { DuplicateEntityData } from "../../../../../types";

// Container cache - maps icon ID to its PIXI container
export const containerCache = new Map<string, PIXI.Container>();

// Position override cache - stores positions that have been dragged but not yet saved to server
/** Position override entry — the pixel center, the only position truth. */
type IconPositionOverride = {
	x: number;
	y: number;
};

export const positionOverrides = new Map<string, IconPositionOverride>();

// Label-offset preview cache — mirrors the space label-offset preview system.
// World-pixel offsets from the icon's center, drained into Layout.positions
// on edit-mode save.
export const iconLabelOffsetPreviewOverrides = new Map<string, { dx: number; dy: number }>();

/**
 * Mutable admin state object - mutations are visible across imports
 */
export const adminState = {
	/** Track which icon is currently selected */
	selectedIconId: null as string | null,
	/**
	 * Module-level admin mode state that handlers read at runtime.
	 * This allows containers created in viewer mode to still support drag
	 * when the user switches to admin mode, without recreating containers.
	 *
	 * Note: Position changes are now handled by the centralized drag manager
	 * (drag-manager.ts) which uses window-level events for smooth dragging.
	 */
	isEditMode: false,
	/**
	 * Module-level selected icon IDs for multi-select support.
	 * Handlers read this at runtime to determine if an icon is selected.
	 */
	selectedIconIds: [] as string[],
	/**
	 * Module-level callback for group position changes (multi-select drag).
	 */
	onGroupPositionChange: undefined as
		| ((positions: Array<{ id: string; x: number; y: number }>) => void)
		| undefined,
	/** Callback for entity duplication via Alt+drag */
	onDuplicate: undefined as
		| ((
				entityType: "space" | "icon" | "object",
				sourceData: DuplicateEntityData,
				position: { x: number; y: number },
		  ) => Promise<void>)
		| undefined,
	/** Callback for batch duplication (multi-select Alt+drag / paste) */
	onDuplicateBatch: undefined as
		| ((
				items: Array<{
					entityType: "space" | "icon" | "object";
					sourceData: DuplicateEntityData;
					dropPosition: { x: number; y: number };
				}>,
		  ) => Promise<void>)
		| undefined,
	/** Callback fired when an icon's label offset changes (the offset is then committed to the map draft) */
	onLabelOffsetChange: undefined as ((iconId: string) => void) | undefined,
};

/** Set an icon label-offset preview (world px from icon center) */
export function setIconLabelOffsetPreview(
	iconId: string,
	offset: { dx: number; dy: number },
): void {
	iconLabelOffsetPreviewOverrides.set(iconId, offset);
}

/** Clear all icon label-offset previews after save/cancel */
export function clearIconLabelOffsetPreviews(): void {
	iconLabelOffsetPreviewOverrides.clear();
}

export function setIconLabelOffsetChangeCallback(callback?: (iconId: string) => void): void {
	adminState.onLabelOffsetChange = callback;
}

/** Fire the label-offset change callback (renderer → React dirty flag) */
export function fireIconLabelOffsetChange(iconId: string): void {
	adminState.onLabelOffsetChange?.(iconId);
}

export function setIconDuplicateCallback(
	callback?: (
		entityType: "space" | "icon" | "object",
		sourceData: DuplicateEntityData,
		position: { x: number; y: number },
	) => Promise<void>,
): void {
	adminState.onDuplicate = callback;
}

export function setIconDuplicateBatchCallback(
	callback?: (
		items: Array<{
			entityType: "space" | "icon" | "object";
			sourceData: DuplicateEntityData;
			dropPosition: { x: number; y: number };
		}>,
	) => Promise<void>,
): void {
	adminState.onDuplicateBatch = callback;
}

/** Update admin mode state - call this on each render */
export function setIconAdminModeState(isAdmin: boolean): void {
	adminState.isEditMode = isAdmin;
	// Position changes are handled by the centralized drag manager
}

/** Update selected icon IDs for multi-select support */
export function setSelectedIconIds(ids: string[]): void {
	adminState.selectedIconIds = ids;
}

/** Update group position change callback */
export function setGroupPositionChangeCallback(
	callback?: (positions: Array<{ id: string; x: number; y: number }>) => void,
): void {
	adminState.onGroupPositionChange = callback;
}

/** Set the currently selected icon */
export function setSelectedIconId(iconId: string | null): void {
	adminState.selectedIconId = iconId;
}

/**
 * Get all position overrides (for batch saving)
 * Returns a copy of the Map so the original isn't modified
 */
export function getAllPositionOverrides(): Map<string, IconPositionOverride> {
	return new Map(positionOverrides);
}

/**
 * Clear all position overrides (for cancel without save)
 */
export function clearAllPositionOverrides(): void {
	positionOverrides.clear();
}

/**
 * Set position override for a specific icon (for alignment operations)
 */
export function setPositionOverride(iconId: string, position: IconPositionOverride): void {
	positionOverrides.set(iconId, position);
}

/**
 * Clear the container cache (call when unmounting or switching floors)
 */
export function clearIconContainerCache(): void {
	for (const container of containerCache.values()) {
		container.destroy({ children: true });
	}
	containerCache.clear();
	positionOverrides.clear();
	iconLabelOffsetPreviewOverrides.clear();
}
