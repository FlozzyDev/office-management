/**
 * Module-level state for space visual rendering
 *
 * Exports Maps (reference types shared across modules) and getter/setter functions
 * for mutable state variables that other modules need to read.
 */

import { SPACE_SELECTION_RING_COLORS, hexToNumber } from "@app/map-core";
import type * as PIXI from "pixi.js";
import type { DuplicateEntityData } from "../../../../../types";
import type { SpacePortraitData } from "../../utils/portrait-renderer";

// Container cache - maps space ID to its PIXI container
// This allows us to reuse containers instead of recreating them on every render
export const containerCache = new Map<string, PIXI.Container>();

// Portrait data cache - stores the last rendered portrait data key for each space
// Used to detect when portrait needs to be re-rendered (e.g., after booking)
export const portraitDataCache = new Map<string, string>();

// Rotation cache - stores the last rotation a label was rendered for
// Used to detect when label needs to be repositioned
export const labelRotationCache = new Map<string, number>();

// Map orientation cache - tracks the last mapOrientation that labels/portraits were rendered with
// When this changes, all space labels and portraits need counter-rotation updates
let cachedMapOrientation = 0;

/** Get the cached map orientation */
export function getCachedMapOrientation(): number {
	return cachedMapOrientation;
}

/** Update the cached map orientation */
export function setCachedMapOrientation(orientation: number): void {
	cachedMapOrientation = orientation;
}

// Label text cache - stores the last label text for each space (can be single or multi-line joined by \n)
// Used to detect when label text needs to be updated
export const labelTextCache = new Map<string, string>();

// Group color cache - stores the last rendered group color for each space
// Used to detect when the baseRect fill needs to be updated
export const groupColorCache = new Map<string, string | undefined>();

// Label-offset preview overrides — live update during manual label drag (world-pixel dx/dy from desk center).
// Persisted to Layout.positions[].labelOffset on save.
export const labelOffsetPreviewOverrides = new Map<string, { dx: number; dy: number }>();

// Cache of the last rendered label offset key per space (so render.ts detects changes).
export const labelOffsetCache = new Map<string, string>();

// Position override cache - stores pixel positions that have been dragged but not yet saved to server.
// x/y are the pixel coordinates the drag resolved (guide-snapped when snap is on).
// This prevents the render loop from snapping items back to their original positions.
export const positionOverrides = new Map<string, { x: number; y: number; rotation?: number }>();

/**
 * Module-level admin mode state that handlers read at runtime.
 * This allows containers created in viewer mode to still support drag
 * when the user switches to admin mode, without recreating containers.
 *
 * Note: Position changes are now handled by the centralized drag manager
 * (drag-manager.ts) which uses window-level events for smooth dragging.
 */
let currentAdminMode = false;

/**
 * Module-level selected space IDs for multi-select support.
 * Handlers read this at runtime to determine if a space is selected.
 */
let currentSelectedSpaceIds: string[] = [];

/**
 * Module-level callback for group position changes (multi-select drag).
 */
let currentOnGroupPositionChange:
	| ((positions: Array<{ id: string; x: number; y: number }>) => void)
	| undefined;

/** Callback for entity duplication via Alt+drag */
let currentOnDuplicate:
	| ((
			entityType: "space" | "icon" | "object",
			sourceData: DuplicateEntityData,
			position: { x: number; y: number },
	  ) => Promise<void>)
	| undefined;

/** Callback for batch duplication (multi-select Alt+drag / paste) */
export interface DuplicateBatchItem {
	entityType: "space" | "icon" | "object";
	sourceData: DuplicateEntityData;
	dropPosition: { x: number; y: number };
}
let currentOnDuplicateBatch: ((items: DuplicateBatchItem[]) => Promise<void>) | undefined;

/** Live preview callback — syncs the panel rotation field during a rotation drag */
let currentOnRotationPreview: ((spaceId: string, degrees: number) => void) | undefined;

/** Callback fired when manual label drag changes the offset (mark dirty + bump preview). */
let currentOnLabelOffsetChange: ((spaceId: string) => void) | undefined;

// Getter functions for mutable variables that other modules read
export function isEditMode(): boolean {
	return currentAdminMode;
}

export function getSelectedSpaceIds(): string[] {
	return currentSelectedSpaceIds;
}

export function getOnGroupPositionChange():
	| ((positions: Array<{ id: string; x: number; y: number }>) => void)
	| undefined {
	return currentOnGroupPositionChange;
}

export function getOnDuplicate():
	| ((
			entityType: "space" | "icon" | "object",
			sourceData: DuplicateEntityData,
			position: { x: number; y: number },
	  ) => Promise<void>)
	| undefined {
	return currentOnDuplicate;
}

export function getOnDuplicateBatch():
	| ((items: DuplicateBatchItem[]) => Promise<void>)
	| undefined {
	return currentOnDuplicateBatch;
}

/** Update admin mode state - call this on each render */
export function setAdminModeState(
	isAdmin: boolean,
	_onPositionChange?: (
		resourceId: string,
		position: {
			x: number;
			y: number;
			rotation?: number;
			width?: number;
			height?: number;
		},
	) => void,
): void {
	currentAdminMode = isAdmin;
	// Position changes are handled by the centralized drag manager
}

/** Update selected space IDs for multi-select support */
export function setSelectedSpaceIds(ids: string[]): void {
	currentSelectedSpaceIds = ids;
}

/** Update group position change callback */
export function setGroupPositionChangeCallback(
	callback?: (positions: Array<{ id: string; x: number; y: number }>) => void,
): void {
	currentOnGroupPositionChange = callback;
}

// ── Group-dot hover (dwell tooltip) ─────────────────────────────────────
// Runtime-read callback so the dot handlers (attached at container creation)
// always reach the CURRENT React handler.

let groupDotHoverCallback:
	| ((spaceId: string | null, pos: { x: number; y: number } | null) => void)
	| undefined;

export function setGroupDotHoverCallback(
	callback?: (spaceId: string | null, pos: { x: number; y: number } | null) => void,
): void {
	groupDotHoverCallback = callback;
}

/** Called by the group-indicator hover handlers (textures.ts). */
export function fireGroupDotHover(
	spaceId: string | null,
	pos: { x: number; y: number } | null,
): void {
	groupDotHoverCallback?.(spaceId, pos);
}

export function setSpaceDuplicateCallback(
	callback?: (
		entityType: "space" | "icon" | "object",
		sourceData: DuplicateEntityData,
		position: { x: number; y: number },
	) => Promise<void>,
): void {
	currentOnDuplicate = callback;
}

export function setSpaceDuplicateBatchCallback(
	callback?: (items: DuplicateBatchItem[]) => Promise<void>,
): void {
	currentOnDuplicateBatch = callback;
}

/** Fire the rotation-preview callback (called from create.ts during drag) */
export function fireSpaceRotationPreview(spaceId: string, degrees: number): void {
	currentOnRotationPreview?.(spaceId, degrees);
}

/** Register a callback that fires when manual label drag changes the offset. */
export function setSpaceLabelOffsetChangeCallback(callback?: (spaceId: string) => void): void {
	currentOnLabelOffsetChange = callback;
}

/** Fire the label-offset-change callback (called from create.ts during/after label drag). */
export function fireSpaceLabelOffsetChange(spaceId: string): void {
	currentOnLabelOffsetChange?.(spaceId);
}

/**
 * Clear ALL visual overrides (e.g., when exiting admin mode without saving)
 * This resets all preview changes to show original server data
 */
export function clearAllVisualOverrides(): void {
	positionOverrides.clear();
}

/**
 * Get all position overrides (for batch saving)
 * Returns a copy of the Map so the original isn't modified
 */
export function getAllPositionOverrides(): Map<
	string,
	{ x: number; y: number; rotation?: number }
> {
	return new Map(positionOverrides);
}

/**
 * Clear all position overrides (for cancel without save)
 * This is an alias for clearAllVisualOverrides for consistency across renderers
 */
export function clearAllPositionOverrides(): void {
	positionOverrides.clear();
}

/**
 * Set position override for a specific space (for alignment operations)
 * This allows programmatic position changes (alignment/distribution) without dragging.
 * Accepts pixel coordinates.
 */
export function setPositionOverride(
	spaceId: string,
	position: { x: number; y: number; rotation?: number },
): void {
	positionOverrides.set(spaceId, position);
}

/** Set label-offset preview for a space (live canvas update during drag). */
export function setLabelOffsetPreview(spaceId: string, offset: { dx: number; dy: number }): void {
	labelOffsetPreviewOverrides.set(spaceId, offset);
}

/** Clear all label-offset previews (e.g., on save / cancel of admin mode). */
export function clearAllLabelOffsetPreviews(): void {
	labelOffsetPreviewOverrides.clear();
}

/** Selection ring colors based on space state (hex values in @app/map-core) */
const SELECTION_RING_COLORS = {
	available: hexToNumber(SPACE_SELECTION_RING_COLORS.available), // sage green
	booked: hexToNumber(SPACE_SELECTION_RING_COLORS.booked), // amber (booked)
	restricted: hexToNumber(SPACE_SELECTION_RING_COLORS.restricted), // soft crimson (owner-restricted)
	unavailable: hexToNumber(SPACE_SELECTION_RING_COLORS.unavailable), // warm gray
} as const;

/** Get selection ring color based on portrait data */
export function getSelectionRingColor(data: SpacePortraitData | undefined): number {
	if (!data) return SELECTION_RING_COLORS.available;
	if (data.restricted) return SELECTION_RING_COLORS.restricted;
	if (data.status === "busy") return SELECTION_RING_COLORS.booked;
	if (data.status === "unavailable") return SELECTION_RING_COLORS.unavailable;
	return SELECTION_RING_COLORS.available;
}

/** Map availability status to portrait status (implemented in @app/map-core) */
export { availabilityToPortraitStatus } from "@app/map-core";

/**
 * Generate a cache key for portrait data to detect changes
 * This allows us to know when the portrait needs to be re-rendered
 */
export function getPortraitDataKey(data: SpacePortraitData): string {
	return `${data.status}_${data.ownerId ?? ""}_${data.ownerAvatarUrl ?? ""}_${data.reservationType ?? ""}_${data.reservedUserId ?? ""}_${data.reservedUserAvatarUrl ?? ""}_${data.reservationCount ?? 0}_${data.checkedIn ?? false}_${data.restricted ?? false}_${data.openSlots ?? ""}`;
}

/**
 * Split portrait keys for delta updates.
 * Instead of rebuilding the entire portrait on any change, we split the key
 * into separate concerns so we can identify what actually changed.
 */
export interface PortraitSplitKeys {
	/** Status key - determines ring stroke color and default fill color */
	statusKey: string;
	/** Avatar key - determines which avatar is shown (URL + type + alpha) */
	avatarKey: string;
	/** Structure key - determines the portrait layout (reservation type, owner presence) */
	structureKey: string;
}

// Cache for split portrait keys per space
export const portraitSplitKeyCache = new Map<string, PortraitSplitKeys>();

/**
 * Generate split keys from portrait data for fine-grained change detection.
 * - statusKey: changes when availability status changes (ring color)
 * - avatarKey: changes when the displayed avatar URL changes
 * - structureKey: changes when the portrait layout changes (e.g., single user -> meeting group)
 */
export function getPortraitSplitKeys(data: SpacePortraitData): PortraitSplitKeys {
	return {
		statusKey: `${data.status}_${data.checkedIn ?? false}_${data.restricted ?? false}`,
		avatarKey: `${data.reservedUserAvatarUrl ?? ""}_${data.ownerAvatarUrl ?? ""}`,
		structureKey: `${data.ownerId ?? ""}_${data.reservationType ?? ""}_${data.reservedUserId ?? ""}_${data.reservationCount ?? 0}_${data.openSlots ?? ""}`,
	};
}

/**
 * Clear the container cache (call when unmounting or switching floors)
 */
export function clearSpaceContainerCache(): void {
	for (const container of containerCache.values()) {
		container.destroy({ children: true });
	}
	containerCache.clear();
	portraitDataCache.clear();
	portraitSplitKeyCache.clear();
	positionOverrides.clear();
	labelRotationCache.clear();
	labelTextCache.clear();
	labelOffsetPreviewOverrides.clear();
	labelOffsetCache.clear();
	groupColorCache.clear();
	cachedMapOrientation = 0;
}
