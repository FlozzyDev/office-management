/**
 * Centralized Drag Manager for PixiJS Map Canvas
 *
 * This module provides a global drag handler that uses window-level events
 * for smooth, continuous dragging. It replaces container-level PixiJS events
 * which stop firing when the cursor leaves the object's hit area.
 *
 * Usage:
 * 1. PixiMapCanvas calls setDragHandler() to register the drag implementation
 * 2. Renderers call startDrag() on pointerdown to initiate dragging
 * 3. Window-level events handle the drag movement and completion
 */

import type * as PIXI from "pixi.js";
import { useAdminCanvasStore } from "../../../store/admin-canvas-store";

export type DragType = "space" | "icon" | "object" | "iconLabel" | "label";

export interface DragEndPosition {
	x: number;
	y: number;
	rotation?: number;
}

export interface GroupDragItem {
	id: string;
	container: PIXI.Container;
	startX: number;
	startY: number;
}

export interface StartDragParams {
	id: string;
	type: DragType;
	container: PIXI.Container;
	mouseX: number; // Screen coordinates relative to canvas
	mouseY: number;
	onSelectCallback?: () => void; // Called if click without drag
	onDragComplete?: (position: DragEndPosition) => void; // Called when drag ends with movement
	/** Group items for multi-select drag (includes the primary item) */
	groupItems?: GroupDragItem[];
	/** Called when group drag ends with all new positions */
	onGroupDragComplete?: (positions: Array<{ id: string; x: number; y: number }>) => void;
	/**
	 * Drag lift visual effect params. When present, the container shrinks to 80%
	 * and a sage green outline of the piece appears at 100% size during drag.
	 * Applied after the movement threshold is passed (not on click).
	 */
	liftEffect?: {
		footprintW: number;
		footprintH: number;
		offsetX?: number;
		offsetY?: number;
	};
}

type StartDragFunction = (params: StartDragParams) => void;
type IsDragInProgressFunction = () => boolean;

/** Module-level drag handler function */
let dragHandler: StartDragFunction | null = null;

/** Module-level check for drag in progress */
let dragInProgressChecker: IsDragInProgressFunction | null = null;

/**
 * Set the drag handler function.
 * Called by PixiMapCanvas to register its drag implementation.
 */
export function setDragHandler(
	handler: StartDragFunction,
	isDragInProgress: IsDragInProgressFunction,
): void {
	dragHandler = handler;
	dragInProgressChecker = isDragInProgress;
}

/**
 * Clear the drag handler (on unmount).
 */
export function clearDragHandler(): void {
	dragHandler = null;
	dragInProgressChecker = null;
}

/**
 * Start dragging an item.
 * Called by renderers on pointerdown to initiate window-level drag tracking.
 *
 * @param params - Drag parameters including id, type, container, and mouse position
 * @returns true if drag was started, false if no handler is registered
 */
export function startDrag(params: StartDragParams): boolean {
	// Pan tool armed (toolbar toggle, or held spacebar — which also routes
	// activeTool to "pan"): the canvas is in navigation mode, entity drags
	// must not start under the panning hand.
	if (useAdminCanvasStore.getState().activeTool === "pan") {
		return false;
	}
	if (!dragHandler) {
		console.warn("[DragManager] No drag handler registered");
		return false;
	}
	dragHandler(params);
	return true;
}

/**
 * Check if a drag is currently in progress (and has moved past threshold).
 * Used by hover handlers to skip hover effects during drag.
 */
export function isDragInProgress(): boolean {
	if (!dragInProgressChecker) return false;
	return dragInProgressChecker();
}

// ── Active drag id registry ─────────────────────────────────────────────
// The imperative render loop re-runs on unrelated React state changes (live
// reservations refetch, selection, preview bumps). Mid-drag, dragged items
// have NO position override yet (overrides are written on pointerup), so the
// update* renderers would reset them to their data positions — and drag-end
// used to read that reset position back, persisting a snap-back. Renderers
// MUST skip position writes for ids in this set.

let activeDragIds: Set<string> | null = null;

/** Register the ids being dragged (primary + group items). Cleared on end. */
export function setActiveDragIds(ids: Set<string> | null): void {
	activeDragIds = ids;
}

/** True while `id` (entity or group member) is part of an in-flight drag. */
export function isEntityDragging(id: string): boolean {
	return activeDragIds?.has(id) ?? false;
}
