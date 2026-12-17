import { rotatedBoundsSize } from "@app/map-core";
import * as PIXI from "pixi.js";
import { useAdminCanvasStore } from "../../../store/admin-canvas-store";
import { applyDragLiftEffect, removeDragLiftEffect } from "./drag-effects";
import { setActiveDragIds } from "./drag-manager";
import { updateEntityShadows } from "./renderers/entity-shadows";
import type { SpaceContainer } from "./renderers/spaces/create";
import { spawnPoof } from "./utils/poof";
import { positionOverrides as iconPositionOverrides } from "./renderers/icons/state";
import { positionOverrides as objectPositionOverrides } from "./renderers/objects/state";
import {
	type SnapItem,
	calculateSnapGuides,
	clearSnapGuides,
	getActiveSnapCandidates,
	renderSnapGuides,
	setActiveSnapCandidates,
} from "./renderers/snap-guides";
import {
	containerCache as spaceContainerCache,
	positionOverrides as spacePositionOverrides,
} from "./renderers/spaces/state";

const DRAG_THRESHOLD = 3; // Pixels before drag activates (distinguishes click from drag)

/** Apply drag lift effect to a drag container and group items */
function applyLiftToContainer(drag: DragState): void {
	if (!drag.liftEffect) return;
	const { footprintW, footprintH, offsetX, offsetY } = drag.liftEffect;

	// Multi-clone group container: lift each ghost child individually so
	// every ghost shows its own outline at its own position. The
	// parent itself is NOT scaled (scaling the parent would shrink + draw
	// only one anchor-sized outline, leaving sibling ghosts bare).
	const cloneGroup = drag.container as PIXI.Container & { _isCloneGroup?: boolean };
	if (cloneGroup._isCloneGroup) {
		for (const child of drag.container.children) {
			if (!(child instanceof PIXI.Container)) continue;
			const c = child as PIXI.Container & {
				_cloneFootprintW?: number;
				_cloneFootprintH?: number;
			};
			const w = c._cloneFootprintW ?? footprintW;
			const h = c._cloneFootprintH ?? footprintH;
			applyDragLiftEffect(child, w, h);
		}
		return;
	}

	applyDragLiftEffect(drag.container, footprintW, footprintH, offsetX, offsetY);
	if (drag.groupItems) {
		for (const item of drag.groupItems) {
			if (item.id === drag.id) continue;
			// Each sibling is outlined at its own size.
			const own = (item.container as PIXI.Container & { _size?: { width: number; height: number } })
				._size;
			applyDragLiftEffect(
				item.container,
				own?.width ?? footprintW,
				own?.height ?? footprintH,
				offsetX,
				offsetY,
			);
		}
	}
}

/** Remove drag lift effect from a drag container and group items */
function removeLiftFromContainer(drag: DragState): void {
	if (!drag.liftEffect) return;

	const cloneGroup = drag.container as PIXI.Container & { _isCloneGroup?: boolean };
	if (cloneGroup._isCloneGroup) {
		for (const child of drag.container.children) {
			if (!(child instanceof PIXI.Container)) continue;
			removeDragLiftEffect(child);
		}
		return;
	}

	removeDragLiftEffect(drag.container);
	if (drag.groupItems) {
		for (const item of drag.groupItems) {
			if (item.id !== drag.id) {
				removeDragLiftEffect(item.container);
			}
		}
	}
}

// ─── Snap Guide State ──────────────────────────────────────────────────────
// Module-level state for snap guides — set by useCanvasDrag, read during drag

let snapGuidesContainer: PIXI.Container | null = null;
let snapPieces: SnapPiece[] = [];

/** Alignment reach in screen pixels. */
const GUIDE_REACH_PX = 7;

/** A placed piece the guides can align to: centre, own size, rotation in degrees. */
export interface SnapPiece {
	id: string;
	x: number;
	y: number;
	width: number;
	height: number;
	rotation: number;
}

/**
 * Set the snap guides container reference.
 * Called from useCanvasRendering when layers are available.
 */
export function setSnapGuidesContainer(container: PIXI.Container | null): void {
	snapGuidesContainer = container;
}

/**
 * Update the list of pieces the guides align to (spaces, icons, objects).
 * Called when the data changes so the drag handler always has fresh data.
 */
export function setSnapItems(pieces: SnapPiece[]): void {
	snapPieces = pieces;
}

/** The axis-aligned box around a piece at a centre and rotation. */
function snapBox(
	id: string,
	centerX: number,
	centerY: number,
	width: number,
	height: number,
	rotation: number,
): SnapItem {
	const box = rotatedBoundsSize(width, height, rotation);
	return {
		id,
		x: centerX - box.width / 2,
		y: centerY - box.height / 2,
		width: box.width,
		height: box.height,
	};
}

/**
 * Alignment candidates: every piece at its unsaved position and rotation
 * when it has one (the base list only knows saved layout positions), minus
 * the ids in `excludeIds` (a drag excludes its own selection). Ids are
 * unique across spaces, icons and objects, so checking all three override
 * maps is safe.
 */
function buildSnapCandidates(excludeIds: Set<string>): SnapItem[] {
	const candidates: SnapItem[] = [];
	for (const piece of snapPieces) {
		if (excludeIds.has(piece.id)) continue;
		const override: { x: number; y: number; rotation?: number } | undefined =
			spacePositionOverrides.get(piece.id) ??
			iconPositionOverrides.get(piece.id) ??
			objectPositionOverrides.get(piece.id);
		const moved = override && !Number.isNaN(override.x) && !Number.isNaN(override.y);
		candidates.push(
			snapBox(
				piece.id,
				moved ? override.x : piece.x,
				moved ? override.y : piece.y,
				piece.width,
				piece.height,
				override?.rotation ?? piece.rotation,
			),
		);
	}
	return candidates;
}

/**
 * Snap a piece's centre to the alignment guides and draw them. An axis with
 * no guide match lands on a whole pixel. With snapping off the guides are
 * cleared and both axes round.
 */
function snapCenterToGuides(
	box: SnapItem,
	candidates: SnapItem[],
	viewportScale: number,
): { x: number; y: number } {
	const centerX = box.x + box.width / 2;
	const centerY = box.y + box.height / 2;
	const rounded = { x: Math.round(centerX), y: Math.round(centerY) };
	if (!snapGuidesContainer) return rounded;
	if (!useAdminCanvasStore.getState().snapEnabled) {
		clearSnapGuides();
		snapGuidesContainer.visible = false;
		return rounded;
	}

	const scale = viewportScale || 1;
	const result = calculateSnapGuides(box, candidates, GUIDE_REACH_PX / scale);
	snapGuidesContainer.visible = result.guides.length > 0;
	renderSnapGuides(snapGuidesContainer, result.guides, scale);
	return {
		x: result.snappedX !== null ? result.snappedX + box.width / 2 : rounded.x,
		y: result.snappedY !== null ? result.snappedY + box.height / 2 : rounded.y,
	};
}

/**
 * Where a palette piece of `width` × `height` lands for a pointer position:
 * the same guide snap a drag gets, against every placed piece.
 */
export function snapPlacement(
	pointer: { x: number; y: number },
	width: number,
	height: number,
	viewportScale: number,
): { x: number; y: number } {
	const box = snapBox("placement", pointer.x, pointer.y, width, height, 0);
	return snapCenterToGuides(box, buildSnapCandidates(new Set()), viewportScale);
}

/**
 * Where a free box (a counter being moved) lands for a centre: the guide snap
 * against every placed piece but itself.
 */
export function snapFreeBox(
	id: string,
	center: { x: number; y: number },
	width: number,
	height: number,
	rotation: number,
	viewportScale: number,
): { x: number; y: number } {
	const box = snapBox(id, center.x, center.y, width, height, rotation);
	return snapCenterToGuides(box, buildSnapCandidates(new Set([id])), viewportScale);
}

/** Hide the guides drawn for a placement preview. */
export function clearPlacementGuides(): void {
	clearSnapGuides();
	if (snapGuidesContainer) snapGuidesContainer.visible = false;
}

/**
 * The dragged piece's box at a centre: the size the drag was started with
 * (also set for clone ghosts, which are not in the piece list) at the
 * container's live rotation.
 */
function getDraggedItemBounds(drag: DragState, centerX: number, centerY: number): SnapItem {
	const piece = snapPieces.find((item) => item.id === drag.id);
	const width = drag.liftEffect?.footprintW ?? piece?.width ?? 20;
	const height = drag.liftEffect?.footprintH ?? piece?.height ?? 20;
	const rotation = (drag.container.rotation * 180) / Math.PI;
	return snapBox(drag.id, centerX, centerY, width, height, rotation);
}

/** Group drag item for multi-select */
export interface GroupDragItem {
	id: string;
	container: PIXI.Container;
	startX: number;
	startY: number;
}

/** Drag state for smooth object dragging */
export interface DragState {
	id: string;
	type: "space" | "icon" | "object" | "iconLabel" | "label";
	container: PIXI.Container;
	startMouseX: number;
	startMouseY: number;
	startContainerX: number;
	startContainerY: number;
	hasMoved: boolean;
	/**
	 * Last position computed by the move handler. Drag-end MUST use these
	 * (not container.x/y): an unrelated React re-render mid-drag re-runs the
	 * imperative renderers, which reset container positions to data values
	 * (no override exists until pointerup) — reading the container back would
	 * persist the ORIGINAL positions and snap the whole selection back.
	 */
	lastX?: number;
	lastY?: number;
	onDragComplete?: (position: {
		x: number;
		y: number;
		rotation?: number;
	}) => void;
	groupItems?: GroupDragItem[];
	onGroupDragComplete?: (positions: Array<{ id: string; x: number; y: number }>) => void;
	/**
	 * Booking nodes of the dragged objects. They ride along with the drag and
	 * are redrawn from the draft once the drop is stored.
	 */
	linkedNodes?: GroupDragItem[];
	/**
	 * Drag lift visual effect params. Applied after movement threshold.
	 */
	liftEffect?: {
		footprintW: number;
		footprintH: number;
		offsetX?: number;
		offsetY?: number;
	};
}

/** Refs needed by the interaction handlers */
export interface InteractionRefs {
	containerRef: React.RefObject<HTMLDivElement | null>;
	viewportRef: React.RefObject<PIXI.Container | null>;
	dragStateRef: React.MutableRefObject<DragState | null>;
	isEditModeRef: React.RefObject<boolean>;
	contentBoundsRef: React.RefObject<{
		x: number;
		y: number;
		width: number;
		height: number;
	}>;
	callbacksRef: React.RefObject<{
		onPositionChange?: (
			resourceId: string,
			position: {
				x: number;
				y: number;
				rotation?: number;
				width?: number;
				height?: number;
			},
		) => void;
		onGroupPositionChange?: (positions: Array<{ id: string; x: number; y: number }>) => void;
		onCreateFromTemplate?: (
			templateId: string,
			resourceType: "space" | "icon" | "object",
			position: { x: number; y: number },
		) => void;
	}>;
}

/** The window mousemove listener for a drag, plus a way to apply a queued move NOW. */
export interface DragMoveHandler {
	(e: MouseEvent): void;
	/** Apply the latest queued mousemove synchronously (drag-end calls this
	 *  before reading `lastX/lastY`, so the drop lands where the cursor is). */
	flush(): void;
}

/**
 * Create the window-level drag move handler.
 * Converts screen deltas to world deltas accounting for zoom and rotation.
 *
 * Moves are coalesced to one apply per animation frame: a mouse reports
 * 125–1000 events/s, but the canvas only paints 60, and each apply runs the
 * alignment-guide search + a snap-guide Graphics rebuild. Applying the LAST
 * event per frame is visually identical and caps that work at frame rate.
 */
export function createDragMoveHandler(refs: InteractionRefs): DragMoveHandler {
	let pending: MouseEvent | null = null;
	let rafId = 0;

	const handler = ((e: MouseEvent) => {
		pending = e;
		if (rafId) return;
		rafId = requestAnimationFrame(() => {
			rafId = 0;
			const ev = pending;
			pending = null;
			if (ev) applyMove(ev);
		});
	}) as DragMoveHandler;

	handler.flush = () => {
		if (rafId) {
			cancelAnimationFrame(rafId);
			rafId = 0;
		}
		const ev = pending;
		pending = null;
		if (ev) applyMove(ev);
	};

	return handler;

	function applyMove(e: MouseEvent): void {
		const drag = refs.dragStateRef.current;
		if (!drag || !refs.containerRef.current || !refs.viewportRef.current) return;

		const rect = refs.containerRef.current.getBoundingClientRect();
		const mouseX = e.clientX - rect.left;
		const mouseY = e.clientY - rect.top;

		// Calculate delta from start (in screen coordinates)
		const deltaX = mouseX - drag.startMouseX;
		const deltaY = mouseY - drag.startMouseY;

		// Check if we've moved past threshold (distinguishes click from drag)
		if (!drag.hasMoved) {
			const distance = Math.sqrt(deltaX * deltaX + deltaY * deltaY);
			if (distance < DRAG_THRESHOLD) return;
			drag.hasMoved = true;
			drag.container.cursor = "grabbing";

			// Selection ring stays visible the entire time the entity is selected,
			// including during a drag. The ring tracks selection, not drag state.

			// Apply drag lift effect (shrink to 80% + show the piece outline)
			applyLiftToContainer(drag);

			// Picked-up entities lose their ground shadow immediately — the
			// dragged ids are in activeDragIds, so this pass removes theirs
			// (it would otherwise sit frozen at the lift point until drop).
			// One call per gesture (lift moment), not per move.
			updateEntityShadows();
		}

		// Convert screen delta to world delta (account for zoom AND rotation)
		// The viewport may be rotated (e.g., mapOrientation 90, 180, 270)
		const scale = refs.viewportRef.current.scale.x;
		const rotation = refs.viewportRef.current.rotation;

		// Apply inverse rotation to the screen delta, then scale
		// Rotation is counter-clockwise in PixiJS, so inverse is clockwise
		const cos = Math.cos(-rotation);
		const sin = Math.sin(-rotation);
		const rotatedDeltaX = deltaX * cos - deltaY * sin;
		const rotatedDeltaY = deltaX * sin + deltaY * cos;

		const worldDeltaX = rotatedDeltaX / scale;
		const worldDeltaY = rotatedDeltaY / scale;

		// Update container position directly (immediate feedback)
		let newX = drag.startContainerX + worldDeltaX;
		let newY = drag.startContainerY + worldDeltaY;

		// Pieces snap to the alignment guides; labels move freely. Everything
		// lands on whole pixels.
		if (drag.type === "iconLabel" || drag.type === "label") {
			newX = Math.round(newX);
			newY = Math.round(newY);
		} else {
			const snapped = snapCenterToGuides(
				getDraggedItemBounds(drag, newX, newY),
				getActiveSnapCandidates() ?? [],
				refs.viewportRef.current.scale.x,
			);
			newX = snapped.x;
			newY = snapped.y;
		}

		drag.container.x = newX;
		drag.container.y = newY;
		// Authoritative record of the drag position — see DragState.lastX docs.
		drag.lastX = newX;
		drag.lastY = newY;

		// If group drag, update all group items
		if (drag.groupItems && drag.groupItems.length > 0) {
			const groupDeltaX = newX - drag.startContainerX;
			const groupDeltaY = newY - drag.startContainerY;
			for (const item of drag.groupItems) {
				// Skip the primary item (already updated above)
				if (item.id === drag.id) continue;
				item.container.x = item.startX + groupDeltaX;
				item.container.y = item.startY + groupDeltaY;
			}
		}

		for (const node of drag.linkedNodes ?? []) {
			node.container.x = node.startX + newX - drag.startContainerX;
			node.container.y = node.startY + newY - drag.startContainerY;
		}
	}
}

function collectLinkedNodes(objectIds: Set<string>): GroupDragItem[] {
	const nodes: GroupDragItem[] = [];
	for (const [spaceId, container] of spaceContainerCache) {
		const objectId = (container as SpaceContainer)._visual?.linkedObjectId;
		if (objectId && objectIds.has(objectId) && !container.destroyed) {
			nodes.push({ id: spaceId, container, startX: container.x, startY: container.y });
		}
	}
	return nodes;
}

/**
 * Create the window-level drag end handler.
 * Clamps to content bounds and fires position change callbacks.
 */
export function createDragEndHandler(refs: InteractionRefs, handleDragMove: DragMoveHandler) {
	const handleDragEnd = () => {
		const drag = refs.dragStateRef.current;

		// Remove listeners first, then apply any move still queued for the next
		// frame so lastX/lastY reflect the cursor at release.
		window.removeEventListener("mousemove", handleDragMove);
		window.removeEventListener("mouseup", handleDragEnd);
		handleDragMove.flush();

		// Renderers may resume writing positions for these ids — by the end of
		// this handler every dragged id has its override stored.
		setActiveDragIds(null);
		setActiveSnapCandidates(null);

		if (!drag) return;

		// Clear snap guides on drag end
		clearSnapGuides();
		if (snapGuidesContainer) {
			snapGuidesContainer.visible = false;
		}

		// Reset cursor
		drag.container.cursor = refs.isEditModeRef.current ? "grab" : "pointer";

		// If we didn't move, treat as click — just clean up
		if (!drag.hasMoved) {
			refs.dragStateRef.current = null;
			return;
		}

		// Remove drag lift effect before saving final position
		removeLiftFromContainer(drag);

		// We moved - save the new position. Use the move handler's recorded
		// position (drag.lastX/lastY), NOT container.x/y — a mid-drag React
		// re-render can reset the container to its data position (no override
		// exists yet), and reading it back would persist the snap-back.
		const bounds = refs.contentBoundsRef.current;
		let finalX: number;
		let finalY: number;

		if (drag.type === "iconLabel" || drag.type === "label") {
			// iconLabel: child of an icon container — x/y are LOCAL offsets.
			// label: standalone annotation — freeform world placement, no guide
			// snap and no bounds clamp (labels may sit outside the walls, e.g.
			// a title above the map). Either way, use the recorded drag position.
			finalX = drag.lastX ?? drag.container.x;
			finalY = drag.lastY ?? drag.container.y;
			// Re-apply in case a mid-drag re-render reset the container.
			drag.container.x = finalX;
			drag.container.y = finalY;
		} else {
			const rawX = drag.lastX ?? drag.container.x;
			const rawY = drag.lastY ?? drag.container.y;

			// World-space items: clamp to content bounds (keep inside map walls)
			finalX = Math.max(bounds.x, Math.min(bounds.x + bounds.width, rawX));
			finalY = Math.max(bounds.y, Math.min(bounds.y + bounds.height, rawY));

			// Apply clamped position
			drag.container.x = finalX;
			drag.container.y = finalY;
		}

		// Get rotation if applicable
		const rotationDegrees = (drag.container.rotation * 180) / Math.PI;

		const finalPosition = {
			x: finalX,
			y: finalY,
			rotation: rotationDegrees,
		};

		// Physical entities land with a little dust (labels aren't physical)
		const isPhysical = drag.type !== "iconLabel" && drag.type !== "label";
		const poofSize = drag.liftEffect
			? Math.max(drag.liftEffect.footprintW, drag.liftEffect.footprintH)
			: 48;

		// Check if this is a group drag
		if (drag.groupItems && drag.groupItems.length > 0) {
			// Calculate the delta from the primary item's movement
			const deltaX = finalX - drag.startContainerX;
			const deltaY = finalY - drag.startContainerY;

			// Build final positions for all group items
			const groupPositions: Array<{ id: string; x: number; y: number }> = [];

			for (const item of drag.groupItems) {
				const itemFinalX = Math.max(
					bounds.x,
					Math.min(bounds.x + bounds.width, item.startX + deltaX),
				);
				const itemFinalY = Math.max(
					bounds.y,
					Math.min(bounds.y + bounds.height, item.startY + deltaY),
				);

				// Apply clamped position to container
				item.container.x = itemFinalX;
				item.container.y = itemFinalY;

				groupPositions.push({
					id: item.id,
					x: itemFinalX,
					y: itemFinalY,
				});

				if (isPhysical) {
					spawnPoof(itemFinalX, itemFinalY, poofSize * 0.75);
				}
			}

			// Call the group drag complete callback
			if (drag.onGroupDragComplete) {
				drag.onGroupDragComplete(groupPositions);
			}
		} else {
			if (isPhysical) {
				spawnPoof(finalX, finalY, poofSize);
			}
			// Single item drag
			// Call the renderer's callback to update its position override cache
			// This prevents snapping back during React re-renders
			drag.onDragComplete?.(finalPosition);

			// Notify parent to save position to server
			refs.callbacksRef.current.onPositionChange?.(drag.id, finalPosition);
		}

		refs.dragStateRef.current = null;

		// Dropped entities regain their sun shadow at the new position
		// (overrides are stored above, so the shadow lands where they did).
		updateEntityShadows();
	};

	return handleDragEnd;
}

/**
 * Create the startDrag function that initiates window-level drag tracking.
 * Called by renderers on pointerdown.
 */
export function createStartDragFn(
	refs: InteractionRefs,
	handleDragMove: DragMoveHandler,
	handleDragEnd: () => void,
) {
	return (
		id: string,
		type: "space" | "icon" | "object" | "iconLabel" | "label",
		container: PIXI.Container,
		mouseX: number,
		mouseY: number,
		onSelectCallback?: () => void,
		onDragComplete?: (position: {
			x: number;
			y: number;
			rotation?: number;
		}) => void,
		groupItems?: GroupDragItem[],
		onGroupDragComplete?: (positions: Array<{ id: string; x: number; y: number }>) => void,
		liftEffect?: {
			footprintW: number;
			footprintH: number;
			offsetX?: number;
			offsetY?: number;
		},
	) => {
		// Only allow drag in admin mode
		if (!refs.isEditModeRef.current) return;

		// Select immediately on pointerdown (not just on click-without-drag)
		// This shows the selection indicator and details panel right away
		if (onSelectCallback) {
			onSelectCallback();
		}

		// Freeze renderer position writes for every dragged id — the update*
		// renderers would otherwise reset them to data positions on any React
		// re-render mid-drag (overrides don't exist until pointerup).
		const draggedIds = new Set([id, ...(groupItems?.map((item) => item.id) ?? [])]);
		setActiveDragIds(draggedIds);

		// Snapshot alignment candidates for this drag (override-aware positions,
		// dragged group excluded) — see buildSnapCandidates.
		if (type !== "iconLabel" && type !== "label") {
			setActiveSnapCandidates(buildSnapCandidates(draggedIds));
		}

		refs.dragStateRef.current = {
			id,
			type,
			container,
			startMouseX: mouseX,
			startMouseY: mouseY,
			startContainerX: container.x,
			startContainerY: container.y,
			hasMoved: false,
			onDragComplete,
			groupItems,
			onGroupDragComplete,
			linkedNodes: type === "object" ? collectLinkedNodes(draggedIds) : undefined,
			liftEffect,
		};

		// Add window-level listeners for continuous tracking
		window.addEventListener("mousemove", handleDragMove);
		window.addEventListener("mouseup", handleDragEnd);
	};
}

/**
 * Check if a drag is currently in progress (moved past threshold).
 * Used by hover handlers to skip hover effects during drag.
 */
export function createIsDragInProgressFn(dragStateRef: React.MutableRefObject<DragState | null>) {
	return () => dragStateRef.current?.hasMoved ?? false;
}
