/**
 * Object Rendering — render loop
 * Renders objects (furniture, decorations, etc.) with rotation and interaction.
 *
 * Uses container caching to avoid recreating sprites on every render.
 * This is critical for smooth dragging — we reuse existing containers and only
 * update their properties (position, selection state) instead of destroying/recreating.
 */

import { useAdminCanvasStore } from "@/features/maps/store/admin-canvas-store";
import type { ObjectTemplate } from "@/lib/api";
import type * as PIXI from "pixi.js";
import { type ObjectInstance, isOverlayObjectTemplate } from "../../../../../types";
import { isDragInProgress, isEntityDragging } from "../../drag-manager";
import { spawnPoof } from "../../utils/poof";
import { animateHoverScale, popIn } from "../../utils/entity-animations";
import { entitySize, isResizing } from "../../entity-size";
import { type ResizableContainer, entityBuildKey } from "../../utils/entity-resize";
import { createObjectVisual } from "./create";
import { containerCache, positionOverrides } from "./state";

/**
 * Render all objects as PixiJS containers
 * Uses caching to reuse existing containers for smooth updates
 */
export function renderObjects(
	container: PIXI.Container,
	objects: ObjectInstance[],
	templates: Map<string, ObjectTemplate>,
	selectedVisualId: string | null,
	hoveredVisualId: string | null,
	onSelect: (poiId: string, addToSelection?: boolean) => void,
	onHover: (poiId: string | null) => void,
	isEditMode = false,
	onPositionChange?: (
		resourceId: string,
		position: { x: number; y: number; rotation?: number },
	) => void,
	selectedVisualIds: string[] = [],
): void {
	const currentIds = new Set(objects.map((o) => o.id));
	const existingIds = new Set(containerCache.keys());

	// Remove containers for objects that no longer exist
	for (const id of existingIds) {
		if (!currentIds.has(id)) {
			const cached = containerCache.get(id);
			if (cached) {
				container.removeChild(cached);
				cached.destroy({ children: true });
				containerCache.delete(id);
			}
		}
	}

	// Pop-in is for user placements, not bulk loads: if the cache still holds
	// containers after the removal pass we're adding to an already-rendered
	// floor; a pending template means a click-to-place just happened (covers
	// the very first placement on an empty floor). Initial loads and floor
	// switches (cache emptied above) get no pop.
	const allowPop =
		containerCache.size > 0 || useAdminCanvasStore.getState().pendingTemplate !== null;

	// Update or create containers for each object
	for (const obj of objects) {
		const template = templates.get(obj.templateId);
		if (!template) continue;

		// Check both single-select (backwards compat) and multi-select arrays
		const isSelected = selectedVisualIds.includes(obj.id) || obj.id === selectedVisualId;
		const isHovered = obj.id === hoveredVisualId;
		let existingContainer = containerCache.get(obj.id);
		let isRebuild = false;

		// Template, finish, flip and size are built into the container, so a
		// change to any of them recreates it. A handle drag previews its size
		// in place and is rebuilt once it ends.
		const size = entitySize(obj.id, obj, template);
		const buildKey = entityBuildKey([obj.templateId, obj.theme, obj.flip, size.width, size.height]);
		if (
			existingContainer &&
			!isResizing(obj.id) &&
			!isEntityDragging(obj.id) &&
			(existingContainer as PIXI.Container & { _buildKey?: string })._buildKey !== buildKey
		) {
			container.removeChild(existingContainer);
			existingContainer.destroy({ children: true });
			containerCache.delete(obj.id);
			existingContainer = undefined;
			isRebuild = true;
		}

		if (existingContainer) {
			// REUSE existing container - just update position and selection state
			// This is the key optimization for smooth dragging
			updateObjectContainer(existingContainer, obj, isSelected, isHovered, isEditMode);
		} else {
			// Create new container only for new objects
			const objContainer = createObjectVisual(
				obj,
				template,
				isSelected,
				isHovered,
				onSelect,
				onHover,
				isEditMode,
				onPositionChange,
			);
			objContainer.label = `object_${obj.id}`;
			// Overlay families (Sink) sort above siblings — the objects layer
			// has sortableChildren enabled (setup.ts), so this also gives the
			// overlay first crack at pointer hits.
			objContainer.zIndex = isOverlayObjectTemplate(template) ? 1 : 0;
			container.addChild(objContainer);
			containerCache.set(obj.id, objContainer);
			(objContainer as PIXI.Container & { _lastHovered?: boolean })._lastHovered = isHovered;
			(objContainer as PIXI.Container & { _buildKey?: string })._buildKey = buildKey;

			// Placement pop for newly placed objects (overshoot scale-in + dust)
			// — but not for rebuilds, which happen in place.
			if (allowPop && !isRebuild) {
				popIn(objContainer);
				spawnPoof(
					objContainer.position.x,
					objContainer.position.y,
					Math.max(size.width, size.height),
				);
			}
		}
	}
}

/**
 * Update an existing object container without recreating it
 * Only updates position, rotation, and selection highlight
 */
function updateObjectContainer(
	objContainer: ResizableContainer,
	obj: ObjectInstance,
	isSelected: boolean,
	isHovered: boolean,
	isEditMode: boolean,
): void {
	// Check for position override (dragged but not yet saved). Skip entirely
	// while this object is part of an in-flight drag — no override exists
	// until pointerup, and a mid-drag re-render would snap it back (see spaces).
	if (!isEntityDragging(obj.id)) {
		const override = positionOverrides.get(obj.id);
		if (override) {
			objContainer.position.set(override.x, override.y);
			if (override.rotation !== undefined) {
				objContainer.rotation = (override.rotation * Math.PI) / 180;
			}
		} else {
			// Use original position from data
			objContainer.position.set(obj.x, obj.y);
			objContainer.rotation = (obj.rotation * Math.PI) / 180;
		}
	}

	// Find and update selection highlight (the viewer-mode hover outline is
	// a separate sprite managed by useObjectHover, not this ring).
	const highlightRing = objContainer.children.find((child) => child.label === "highlightRing") as
		| PIXI.Graphics
		| undefined;

	const shouldShowHighlight = isSelected || isHovered;

	// Hover lift: gentle scale tween on hover change. Skip while dragging —
	// the drag lift owns container.scale (checked via the _dragLift flag set
	// by drag-effects, plus the global drag-in-progress guard).
	const hoverState = objContainer as PIXI.Container & {
		_lastHovered?: boolean;
		_dragLift?: boolean;
	};
	if (isHovered !== (hoverState._lastHovered ?? false)) {
		hoverState._lastHovered = isHovered;
		if (!hoverState._dragLift && !isDragInProgress()) {
			animateHoverScale(objContainer, isHovered);
		}
	}

	if (shouldShowHighlight) {
		if (highlightRing) {
			highlightRing.alpha = isHovered && !isSelected ? 0.7 : 1;
			highlightRing.visible = true;
		}
		// Note: If highlight doesn't exist, it will be created on next full render
	} else if (highlightRing) {
		highlightRing.visible = false;
	}

	// Update handle group. It now rotates with the object (no counter-rotation)
	// so the rotation handle feels attached to the corner of the rotated entity.
	const handleGroup = objContainer.children.find((child) => child.label === "handleGroup") as
		| PIXI.Container
		| undefined;
	if (handleGroup) {
		const rotationResult = (objContainer as any)._rotationHandleResult as
			| {
					handle: PIXI.Graphics;
					updatePosition: (w: number, h: number) => void;
			  }
			| undefined;

		if (rotationResult) {
			rotationResult.handle.visible = isSelected && isEditMode;
		}
		if (objContainer._resizeHandle) {
			objContainer._resizeHandle.handle.visible = isSelected && isEditMode;
		}
	}

	objContainer.eventMode = isEditMode ? "static" : "none";
	objContainer.cursor = isEditMode ? "grab" : "default";
}
