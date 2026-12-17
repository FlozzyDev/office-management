/**
 * Object Creation — visual container factory
 * Creates object containers with all interaction handlers (drag, resize, rotation, hover).
 *
 * IMPORTANT: Uses module-level state from ./state.ts so event handlers always read
 * current values (not stale closures). This allows containers created in viewer mode
 * to support drag when the user switches to admin mode.
 *
 * Handles come from `../../utils/entity-handles.ts`; the resize wiring is
 * shared with desks and icons (`../../utils/entity-resize.ts`).
 */

import { useAdminCanvasStore } from "@/features/maps/store/admin-canvas-store";
import { useSelectionStore } from "@/features/maps/store/selection-store";
import type { ObjectTemplate } from "@/lib/api";
import { getSvgNativeSize } from "@/lib/svg-utils";
import { resolveFootprint, applyObjectTheme } from "@app/map-core";
import * as PIXI from "pixi.js";
import type { DuplicateEntityData, ObjectInstance } from "../../../../../types";
import { isDragInProgress, startDrag } from "../../drag-manager";
import { entitySize } from "../../entity-size";
import { createRotationHandle } from "../../utils/entity-handles";
import {
	type ResizableContainer,
	createEntityResizeHandle,
	fitArtToSize,
} from "../../utils/entity-resize";
import { type CloneEntry, startMultiClone } from "../../utils/multi-clone";
import { scheduleEntityShadowUpdate } from "../entity-shadows";
import { adminState, containerCache, positionOverrides } from "./state";
import { createPlaceholder, loadTextureAsync, textureCache } from "./textures";

/** Selection / hover ring around an object drawn at `size`. */
export function drawObjectRing(ring: PIXI.Graphics, size: { width: number; height: number }): void {
	ring.clear();
	ring.roundRect(-size.width / 2 - 4, -size.height / 2 - 4, size.width + 8, size.height + 8, 4);
	ring.stroke({ color: 0x5c9069, width: 2 });
}

/** Live resize preview: art, ring and rotation handle follow `size`. */
function applyObjectSize(container: ResizableContainer, size: { width: number; height: number }) {
	fitArtToSize(
		container.children.find((c) => c.label === "visualContent") as PIXI.Container | undefined,
		size,
	);
	const ring = container.children.find((c) => c.label === "highlightRing") as
		| PIXI.Graphics
		| undefined;
	if (ring) drawObjectRing(ring, size);
	(
		container as ResizableContainer & {
			_rotationHandleResult?: { updatePosition: (w: number, h: number) => void };
		}
	)._rotationHandleResult?.updatePosition(size.width, size.height);
}

/**
 * Position override written on drop: the pixel center the drag manager
 * resolved (already guide-snapped when snap is on) plus rotation.
 */
function makeObjectDropOverride(position: { x: number; y: number; rotation?: number }): {
	x: number;
	y: number;
	rotation?: number;
} {
	return { x: position.x, y: position.y, rotation: position.rotation };
}

/**
 * Create a semi-transparent ghost for duplicate dragging.
 * Renders the real themed art at the object's live size so the drag reads
 * as "carrying an exact copy" — the teal footprint rect is only a stand-in
 * while the texture loads (or when the template has no art).
 */
function createObjectGhost(
	obj: ObjectInstance,
	template: ObjectTemplate,
	parent: PIXI.Container,
	size: { width: number; height: number },
): PIXI.Container {
	const ghost = new PIXI.Container();
	ghost.position.set(obj.x, obj.y);
	ghost.rotation = (obj.rotation * Math.PI) / 180;
	ghost.alpha = 0.6;
	ghost.label = `ghost_object_${obj.id}`;

	const { width: w, height: h } = size;

	const nativeSz = template.svg_data ? getSvgNativeSize(template.svg_data) : null;
	const addSprite = (texture: PIXI.Texture) => {
		const sprite = new PIXI.Sprite(texture);
		sprite.anchor.set(0.5);
		ghost.addChild(sprite);
		fitArtToSize(ghost, size);
	};

	// Same cache key the live object uses, so the themed texture is almost
	// always already loaded by the time a clone drag starts.
	const cacheKey = `object_${template._id}_${obj.theme ?? "grey"}`;
	const cachedTexture = textureCache.get(cacheKey);
	if (cachedTexture) {
		addSprite(cachedTexture);
	} else {
		const rect = new PIXI.Graphics();
		rect.roundRect(-w / 2, -h / 2, w, h, 4);
		rect.fill({ color: 0x3e8a7e, alpha: 0.3 }); // teal color for objects
		rect.stroke({ color: 0x3e8a7e, width: 2 });
		ghost.addChild(rect);
		if (template.svg_data) {
			loadTextureAsync(applyObjectTheme(template.svg_data, obj.theme), cacheKey, nativeSz)
				.then((texture) => {
					if (ghost.destroyed) return;
					ghost.removeChild(rect);
					rect.destroy();
					addSprite(texture);
				})
				.catch(() => {
					// Keep the footprint rect on error
				});
		}
	}

	parent.addChild(ghost);
	return ghost;
}

/**
 * Create a single object visual container
 */
export function createObjectVisual(
	obj: ObjectInstance,
	template: ObjectTemplate,
	isSelected: boolean,
	isHovered: boolean,
	onSelect: (poiId: string, addToSelection?: boolean) => void,
	onHover: (poiId: string | null) => void,
	isEditMode = false,
	_onPositionChange?: (
		resourceId: string,
		position: { x: number; y: number; rotation?: number },
	) => void,
): PIXI.Container {
	const objContainer: ResizableContainer = new PIXI.Container();
	// Live transform: honor an unsaved drag/rotate override so a mid-session
	// recreate (theme/variant swap) doesn't flash the stale persisted
	// position/rotation before the render pass reapplies the override.
	const posInit = positionOverrides.get(obj.id);
	objContainer.position.set(posInit?.x ?? obj.x, posInit?.y ?? obj.y);
	objContainer.rotation = ((posInit?.rotation ?? obj.rotation) * Math.PI) / 180;
	// Stash visual + template for multi-select alt-drag sibling lookup.
	(objContainer as PIXI.Container & { _obj?: ObjectInstance })._obj = obj;
	(objContainer as PIXI.Container & { _template?: ObjectTemplate })._template = template;

	// Drag handler - uses centralized drag manager for smooth window-level tracking
	// This allows continuous dragging even when cursor leaves the object's hit area
	objContainer.on("pointerdown", (e: PIXI.FederatedPointerEvent) => {
		if (!adminState.isEditMode) return;
		if (useAdminCanvasStore.getState().layerLocked.objects) return;
		const isCtrlHeld = e.ctrlKey || e.metaKey;
		const isAltHeld = e.altKey;

		e.stopPropagation();

		// ALT+DRAG: Duplicate the entity (single or multi-select group).
		if (isAltHeld && adminState.onDuplicate) {
			const parent = objContainer.parent;
			if (!parent) return;

			// Live source data for an object container: an unsaved resize must
			// clone at the resized dimensions, not the template default.
			const buildObjSource = (
				objInst: ObjectInstance,
				container: ResizableContainer,
				tmpl: ObjectTemplate,
			): {
				sourceData: DuplicateEntityData;
				size: { width: number; height: number };
				rotationDeg: number;
			} => {
				const size = container._size ?? entitySize(objInst.id, objInst, tmpl);
				const posOv = positionOverrides.get(objInst.id);
				const rotDeg = posOv?.rotation ?? objInst.rotation ?? 0;
				return {
					sourceData: {
						templateId: objInst.templateId,
						width: size.width,
						height: size.height,
						flip: objInst.flip,
						rotation: rotDeg,
						theme: objInst.theme,
					},
					size,
					rotationDeg: rotDeg,
				};
			};

			const anchorBuilt = buildObjSource(obj, objContainer, template);

			// Multi-select group clone — only fires when the dragged object is
			// part of a >1 entity selection of type "object".
			const sel = useSelectionStore.getState().selection;
			const onDupBatch = adminState.onDuplicateBatch;
			const isGroupClone =
				onDupBatch &&
				sel.type === "entities" &&
				sel.itemType === "object" &&
				sel.ids.length > 1 &&
				sel.ids.includes(obj.id);

			if (isGroupClone && onDupBatch) {
				const entries: CloneEntry[] = [];
				// Anchor — ghost at offset (0, 0).
				{
					const ghostObj = { ...obj, x: 0, y: 0, rotation: anchorBuilt.rotationDeg };
					entries.push({
						ghost: createObjectGhost(ghostObj, template, parent, anchorBuilt.size),
						sourceData: anchorBuilt.sourceData,
						offsetX: 0,
						offsetY: 0,
						rotation: (anchorBuilt.rotationDeg * Math.PI) / 180,
						footprintW: anchorBuilt.size.width,
						footprintH: anchorBuilt.size.height,
					});
				}
				// Siblings.
				for (const sibId of sel.ids) {
					if (sibId === obj.id) continue;
					const sibContainer = containerCache.get(sibId) as ResizableContainer | undefined;
					if (!sibContainer) continue;
					const sibObj = (sibContainer as PIXI.Container & { _obj?: ObjectInstance })._obj;
					const sibTemplate = (sibContainer as PIXI.Container & { _template?: ObjectTemplate })
						._template;
					if (!sibObj || !sibTemplate) continue;
					const built = buildObjSource(sibObj, sibContainer, sibTemplate);
					const ghostSib = { ...sibObj, x: 0, y: 0, rotation: built.rotationDeg };
					entries.push({
						ghost: createObjectGhost(ghostSib, sibTemplate, parent, built.size),
						sourceData: built.sourceData,
						offsetX: sibContainer.position.x - objContainer.position.x,
						offsetY: sibContainer.position.y - objContainer.position.y,
						rotation: (built.rotationDeg * Math.PI) / 180,
						footprintW: built.size.width,
						footprintH: built.size.height,
					});
				}

				startMultiClone({
					type: "object",
					anchorId: obj.id,
					anchorWorldX: objContainer.position.x,
					anchorWorldY: objContainer.position.y,
					footprintW: anchorBuilt.size.width,
					footprintH: anchorBuilt.size.height,
					entries,
					parentLayer: parent,
					mouseX: e.globalX,
					mouseY: e.globalY,
					onDuplicateBatch: onDupBatch,
				});
				return;
			}

			// Single-entity clone.
			const ghostObj = {
				...obj,
				x: objContainer.position.x,
				y: objContainer.position.y,
				rotation: anchorBuilt.rotationDeg,
			};
			const ghost = createObjectGhost(ghostObj, template, parent, anchorBuilt.size);

			startDrag({
				id: `duplicate_${obj.id}_${Date.now()}`,
				type: "object",
				container: ghost,
				mouseX: e.globalX,
				mouseY: e.globalY,
				liftEffect: {
					footprintW: anchorBuilt.size.width,
					footprintH: anchorBuilt.size.height,
				},
				onDragComplete: async (position) => {
					ghost.parent?.removeChild(ghost);
					ghost.destroy({ children: true });
					await adminState.onDuplicate?.("object", anchorBuilt.sourceData, position);
				},
			});
			return;
		}

		// Check if this item is part of multi-selection
		const isInMultiSelect =
			adminState.selectedObjectIds.length > 1 && adminState.selectedObjectIds.includes(obj.id);

		if (isInMultiSelect && !isCtrlHeld) {
			// Dragging an item that's part of multi-selection: group drag
			// Collect all selected container positions for group drag
			const groupItems: Array<{
				id: string;
				container: PIXI.Container;
				startX: number;
				startY: number;
			}> = [];

			for (const selectedId of adminState.selectedObjectIds) {
				const container = containerCache.get(selectedId);
				if (container) {
					groupItems.push({
						id: selectedId,
						container,
						startX: container.position.x,
						startY: container.position.y,
					});
				}
			}

			const { width: oGW, height: oGH } = objContainer._size ?? size;
			startDrag({
				id: obj.id,
				type: "object",
				container: objContainer,
				mouseX: e.globalX,
				mouseY: e.globalY,
				onSelectCallback: () => {},
				onDragComplete: (position) => {
					positionOverrides.set(obj.id, makeObjectDropOverride(position));
				},
				groupItems,
				onGroupDragComplete: (positions) => {
					for (const pos of positions) {
						positionOverrides.set(pos.id, makeObjectDropOverride(pos));
					}
					adminState.onGroupPositionChange?.(positions);
				},
				liftEffect: { footprintW: oGW, footprintH: oGH },
			});
		} else {
			// Single item drag or Ctrl+click to add/remove from selection.
			const { width: objW, height: objH } = objContainer._size ?? size;
			startDrag({
				id: obj.id,
				type: "object",
				container: objContainer,
				mouseX: e.globalX,
				mouseY: e.globalY,
				onSelectCallback: () => onSelect(obj.id, isCtrlHeld),
				onDragComplete: (position) => {
					positionOverrides.set(obj.id, makeObjectDropOverride(position));
				},
				liftEffect: { footprintW: objW, footprintH: objH },
			});
		}
	});

	// Drawn size: an unsaved resize, else the stored size, else the template's.
	const size = entitySize(obj.id, obj, template);
	objContainer._size = size;
	objContainer._templateSize = resolveFootprint(undefined, template);

	// Create a container for the visual content
	const visualContent = new PIXI.Container();
	visualContent.label = "visualContent";
	if (obj.flip) visualContent.scale.x = -1;
	objContainer.addChild(visualContent);

	// Cache key: per template AND per theme — instances of the same
	// template in different finishes need separate textures.
	const cacheKey = `object_${template._id}_${obj.theme ?? "grey"}`;
	const cachedTexture = textureCache.get(cacheKey);

	if (cachedTexture) {
		const sprite = new PIXI.Sprite(cachedTexture);
		sprite.anchor.set(0.5);
		visualContent.addChild(sprite);
		fitArtToSize(visualContent, size);
	} else if (template.svg_data) {
		const placeholder = createPlaceholder(size.width, size.height, 0x8a8680); // gray
		visualContent.addChild(placeholder);

		loadTextureAsync(
			applyObjectTheme(template.svg_data, obj.theme),
			cacheKey,
			getSvgNativeSize(template.svg_data),
		)
			.then((texture) => {
				if (objContainer.parent) {
					visualContent.removeChildren();
					const sprite = new PIXI.Sprite(texture);
					sprite.anchor.set(0.5);
					visualContent.addChild(sprite);
					// The live size: a resize drag may be running while the art loads.
					fitArtToSize(visualContent, objContainer._size ?? size);
					// Art just arrived — bake/attach its silhouette shadow.
					scheduleEntityShadowUpdate();
				}
			})
			.catch(() => {
				// Keep placeholder on error
			});
	} else {
		// No visual data - just show placeholder
		const placeholder = createPlaceholder(size.width, size.height, 0x8a8680);
		visualContent.addChild(placeholder);
	}

	// Selection/hover highlight - always create but show/hide based on state
	// This allows updateObjectContainer to toggle visibility without recreating
	const highlightRing = new PIXI.Graphics();
	highlightRing.label = "highlightRing";
	drawObjectRing(highlightRing, size);
	highlightRing.alpha = isHovered && !isSelected ? 0.7 : 1;
	highlightRing.eventMode = "none";
	highlightRing.visible = isSelected || isHovered;
	objContainer.addChild(highlightRing);

	// ─── Handles (rotation + proportional resize) ───────────────────

	// Plain container; sits inside objContainer so the handles rotate
	// with the object (feels like dragging the object by its corner).
	const handleGroup = new PIXI.Container();
	handleGroup.label = "handleGroup";
	objContainer.addChild(handleGroup);

	// Rotation handle (offset circle beyond SE corner). Snaps to 30°.
	const rotationResult = createRotationHandle({
		initialW: size.width,
		initialH: size.height,
		getContainer: () => objContainer,
		onRotateMove(angleDeg: number) {
			// Store override so the render loop doesn't reset rotation during drag.
			// Spread the existing override so fields set by an earlier drag stay intact.
			const currentPos = positionOverrides.get(obj.id);
			positionOverrides.set(obj.id, {
				...currentPos,
				x: currentPos?.x ?? obj.x,
				y: currentPos?.y ?? obj.y,
				rotation: angleDeg,
			});

			// Fire live preview so the edit panel rotation input updates in real-time
			adminState.onRotationPreview?.(obj.id, angleDeg);

			// Shadow tracks the rotation live (RAF-debounced, transform-only).
			scheduleEntityShadowUpdate();
		},
		onRotateEnd(angleDeg: number) {
			const currentPos = positionOverrides.get(obj.id);
			const posX = currentPos?.x ?? obj.x;
			const posY = currentPos?.y ?? obj.y;
			positionOverrides.set(obj.id, {
				...currentPos,
				x: posX,
				y: posY,
				rotation: angleDeg,
			});
			adminState.onPositionChange?.(obj.id, { x: posX, y: posY, rotation: angleDeg });
			// Shadow silhouette rotates with the object.
			scheduleEntityShadowUpdate();
		},
	});
	rotationResult.handle.visible = isSelected && isEditMode;
	handleGroup.addChild(rotationResult.handle);
	// Angle overlay (shows current rotation while dragging, then fades).
	// Added to handleGroup so it inherits the counter-rotation (text upright).
	handleGroup.addChild(rotationResult.overlay);

	// Store handle result on container so render.ts can call updatePosition
	(objContainer as any)._rotationHandleResult = rotationResult;

	// Resize handle (SE corner): pixels, proportional, clamped to the limits.
	const resizeResult = createEntityResizeHandle({
		kind: "object",
		id: obj.id,
		container: objContainer,
		getSelectedIds: () => adminState.selectedObjectIds,
		getContainer: (memberId) => containerCache.get(memberId),
		applySize: applyObjectSize,
	});

	resizeResult.handle.visible = isSelected && isEditMode;
	handleGroup.addChild(resizeResult.handle);
	handleGroup.addChild(resizeResult.sizeOverlay);

	// Interaction - check currentAdminMode at runtime for cursor
	// Handlers are already attached above and check mode at runtime
	objContainer.eventMode = adminState.isEditMode ? "static" : "none";
	objContainer.cursor = adminState.isEditMode ? "grab" : "default";

	// ALWAYS attach hover handlers - they check currentAdminMode at runtime
	// This allows containers created in viewer mode to support hover when admin mode is enabled
	objContainer.on("pointerover", () => {
		if (!adminState.isEditMode) return;
		if (useAdminCanvasStore.getState().layerLocked.objects) return;
		if (isDragInProgress()) return;
		onHover(obj.id);
	});

	objContainer.on("pointerout", () => {
		if (!adminState.isEditMode) return;
		if (useAdminCanvasStore.getState().layerLocked.objects) return;
		if (isDragInProgress()) return;
		onHover(null);
	});

	return objContainer;
}
