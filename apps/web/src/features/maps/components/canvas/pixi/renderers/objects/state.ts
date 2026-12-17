/**
 * Module-level state for object rendering
 * Shared Maps, mutable variables, and getter/setter exports
 */

import type * as PIXI from "pixi.js";
import type { DuplicateEntityData } from "../../../../../types";

// Container cache - maps object ID to its PIXI container
// This allows us to reuse containers instead of recreating them
export const containerCache = new Map<string, PIXI.Container>();

/** Position override entry — the pixel center, the only position truth.
 *  `rotation` undefined = field
 *  omitted from the API payload so the server preserves the stored value. */
type ObjectPositionOverride = {
	x: number;
	y: number;
	rotation?: number;
};

export const positionOverrides = new Map<string, ObjectPositionOverride>();

/**
 * Mutable admin state object - mutations are visible across imports
 */
export const adminState = {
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
	 * Module-level selected object IDs for multi-select support.
	 * Handlers read this at runtime to determine if an object is selected.
	 */
	selectedObjectIds: [] as string[],
	/**
	 * Module-level callback for group position changes (multi-select drag).
	 */
	onGroupPositionChange: undefined as
		| ((positions: Array<{ id: string; x: number; y: number }>) => void)
		| undefined,
	/** Callback for position/rotation changes from rotation handle */
	onPositionChange: undefined as
		| ((resourceId: string, position: { x: number; y: number; rotation?: number }) => void)
		| undefined,
	/** Live preview callback — syncs panel rotation input during rotation drag */
	onRotationPreview: undefined as ((objectId: string, degrees: number) => void) | undefined,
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
};

export function setObjectDuplicateCallback(
	callback?: (
		entityType: "space" | "icon" | "object",
		sourceData: DuplicateEntityData,
		position: { x: number; y: number },
	) => Promise<void>,
): void {
	adminState.onDuplicate = callback;
}

export function setObjectDuplicateBatchCallback(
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
export function setObjectAdminModeState(
	isAdmin: boolean,
	onPositionChange?: (
		resourceId: string,
		position: { x: number; y: number; rotation?: number },
	) => void,
): void {
	adminState.isEditMode = isAdmin;
	// Drag positions are handled by the centralized drag manager,
	// but rotation from resize handles uses this callback directly
	adminState.onPositionChange = onPositionChange;
}

/** Update selected object IDs for multi-select support */
export function setSelectedObjectIds(ids: string[]): void {
	adminState.selectedObjectIds = ids;
}

/** Update group position change callback */
export function setObjectGroupPositionChangeCallback(
	callback?: (positions: Array<{ id: string; x: number; y: number }>) => void,
): void {
	adminState.onGroupPositionChange = callback;
}

/**
 * Clear the container cache (call when unmounting or switching floors)
 */
export function clearObjectContainerCache(): void {
	for (const container of containerCache.values()) {
		container.destroy({ children: true });
	}
	containerCache.clear();
	positionOverrides.clear();
}

/**
 * Get all position overrides (for batch saving)
 * Returns a copy of the Map so the original isn't modified
 */
export function getAllPositionOverrides(): Map<string, ObjectPositionOverride> {
	return new Map(positionOverrides);
}

/**
 * Clear all position overrides (for cancel without save)
 */
export function clearAllPositionOverrides(): void {
	positionOverrides.clear();
}

/**
 * Clear position override for a specific object (e.g., after panel rotation change)
 */
export function clearPositionOverride(objectId: string): void {
	positionOverrides.delete(objectId);
}

/**
 * Set position override for a specific object (for alignment operations)
 */
export function setPositionOverride(objectId: string, position: ObjectPositionOverride): void {
	positionOverrides.set(objectId, position);
}
