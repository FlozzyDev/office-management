/**
 * Space visual creation - createSpaceVisual and createSpaceGhost
 *
 * The largest function in the module, handles building the full composite
 * visual container for each space including drag/duplicate logic.
 */

import { useAdminCanvasStore } from "@/features/maps/store/admin-canvas-store";
import { useSelectionStore } from "@/features/maps/store/selection-store";
import type { SpaceVisualObject } from "@/lib/api";
/** Stroke width for space selection rings — matches the visual weight of the
 * area-selection overlay, scaled down for desks' smaller footprint. */
import {
	type DeskLayout,
	SPACE_SELECTION_RING_WIDTH,
	type Size,
	getEffectiveLayout,
	getLabelPositionForRotation,
	getPortraitCenteringOffsets,
	resolveFootprint,
	seatNodeSizeFor,
} from "@app/map-core";
import * as PIXI from "pixi.js";
import type {
	DuplicateEntityData,
	SpaceAvailabilityStatus,
	SpaceVisualInstance,
} from "../../../../../types";
import { isDragInProgress, startDrag } from "../../drag-manager";
import { registerTapCandidate } from "../../tap-gesture";
import { scheduleEntityShadowUpdate } from "../entity-shadows";
import { type CloneEntry, startMultiClone } from "../../utils/multi-clone";
import { animateHoverScale, cancelScaleAnimation } from "../../utils/entity-animations";
import { entitySize } from "../../entity-size";
import { getFloorMetrics } from "../../floor-metrics";
import { type RotationHandleResult, createRotationHandle } from "../../utils/entity-handles";
import {
	type ResizableContainer,
	createEntityResizeHandle,
	fitArtToSize,
} from "../../utils/entity-resize";
import { type SpacePortraitData, renderPortrait } from "../../utils/portrait-renderer";
import { registerPulseTarget } from "../../utils/selection-pulse";
import { buildTextLabel } from "../../utils/text-label";

/** A desk container and what the render pass and the handlers read off it. */
export interface SpaceContainer extends ResizableContainer {
	_visual?: SpaceVisualInstance;
	_template?: SpaceVisualObject;
	/** Layout at the drawn size: box, seat, node and label spots. */
	_layout?: DeskLayout;
	_rotationHandle?: RotationHandleResult;
}

/** Layout of a placed desk drawn at `size`. */
function spaceLayout(visual: SpaceVisualInstance, template: SpaceVisualObject, size: Size) {
	return getEffectiveLayout(template, {
		flip: visual.flip,
		size,
		nodeSize: seatNodeSizeFor(getFloorMetrics(), visual.slots),
	});
}

/** The stored size to hand a clone: none while the desk is at its template size. */
function customSize(container: SpaceContainer): Partial<Size> {
	const size = container._size;
	const template = container._templateSize;
	if (!size || !template) return {};
	if (size.width === template.width && size.height === template.height) return {};
	return { width: size.width, height: size.height };
}

export function drawSpaceSelectionRing(
	ring: PIXI.Graphics,
	layout: DeskLayout,
	color: number,
): void {
	ring.clear();
	ring.roundRect(
		-layout.width / 2 - 3,
		-layout.height / 2 - 3,
		layout.width + 6,
		layout.height + 6,
		layout.baseRect.rx + 2,
	);
	ring.stroke({ color, width: SPACE_SELECTION_RING_WIDTH });
}

export function drawSpaceHoverRing(ring: PIXI.Graphics, size: Size, color: number): void {
	ring.clear();
	ring.roundRect(-size.width / 2 - 4, -size.height / 2 - 4, size.width + 8, size.height + 8, 4);
	ring.stroke({ color, width: 2, alpha: 0.6 });
}

/**
 * Label position in container-local pixels: the layout's slot for the
 * rotation, or a manual offset. The offset is in world pixels from the desk
 * centre and does not turn with the desk, so it is rotated back here.
 */
export function spaceLabelPosition(
	layout: DeskLayout,
	slot: { x: number; y: number },
	rotationRad: number,
	offset: { dx: number; dy: number } | undefined,
): { x: number; y: number } {
	if (offset) {
		const cos = Math.cos(rotationRad);
		const sin = Math.sin(rotationRad);
		return { x: offset.dx * cos + offset.dy * sin, y: -offset.dx * sin + offset.dy * cos };
	}
	return { x: slot.x - layout.width / 2, y: slot.y - layout.height / 2 };
}

const HANDLE_HIT_RADIUS = 6;

/**
 * Hit area of a desk: its box at the drawn size, plus its handles while they
 * show and its label while that takes clicks. Handles sit on and outside the
 * corner and a label can be dragged anywhere, where the box alone would cut
 * them off.
 */
function spaceHitArea(container: SpaceContainer): { contains(x: number, y: number): boolean } {
	return {
		contains(x, y) {
			const size = container._size;
			if (!size) return false;
			if (Math.abs(x) <= size.width / 2 && Math.abs(y) <= size.height / 2) return true;
			const label = container.children.find((c) => c.label === "labelContainer");
			if (label?.visible && label.eventMode === "static" && label.hitArea) {
				const dx = x - label.x;
				const dy = y - label.y;
				const cos = Math.cos(label.rotation);
				const sin = Math.sin(label.rotation);
				if (label.hitArea.contains(dx * cos + dy * sin, -dx * sin + dy * cos)) return true;
			}
			const handles = container.children.find((c) => c.label === "handleGroup");
			if (!handles?.visible) return false;
			return handles.children.some(
				(handle) =>
					(handle.label === "resizeHandle" || handle.label === "rotationHandle") &&
					Math.hypot(x - handle.x, y - handle.y) <= HANDLE_HIT_RADIUS,
			);
		},
	};
}

/** Live resize preview: everything but the node and the label text follows `size`. */
function applySpaceSize(container: SpaceContainer, size: Size): void {
	const visual = container._visual;
	const template = container._template;
	if (!visual || !template) return;
	const layout = spaceLayout(visual, template, size);
	container._layout = layout;

	const visualContent = container.children.find((c) => c.label === "visualContent") as
		| PIXI.Container
		| undefined;
	fitArtToSize(visualContent, size);
	const selectionRing = visualContent?.children.find((c) => c.label === "selectionRing") as
		| (PIXI.Graphics & { _cachedColor?: number })
		| undefined;
	if (selectionRing) {
		drawSpaceSelectionRing(selectionRing, layout, selectionRing._cachedColor ?? 0x5c9069);
	}
	const groupDot = visualContent?.children.find((c) => c.label === "groupIndicator");
	if (groupDot) {
		const dot = groupDotPosition(layout, (container.rotation * 180) / Math.PI);
		groupDot.position.set(dot.x, dot.y);
	}
	const hoverRing = container.children.find((c) => c.label === "hoverRing") as
		| (PIXI.Graphics & { _cachedHoverColor?: number })
		| undefined;
	if (hoverRing) drawSpaceHoverRing(hoverRing, size, hoverRing._cachedHoverColor ?? 0x5c9069);

	container.children
		.find((c) => c.label === "portraitContainer")
		?.position.set(layout.seat.x, layout.seat.y);

	const label = container.children.find((c) => c.label === "labelContainer");
	const offset = labelOffsetPreviewOverrides.get(visual.spaceId) ?? visual.labelOffset;
	if (label && !offset) {
		const rotationDeg = (container.rotation * 180) / Math.PI;
		const slot = getLabelPositionForRotation(layout, rotationDeg);
		const local = spaceLabelPosition(layout, slot, container.rotation, undefined);
		label.position.set(local.x, local.y);
	}

	container._rotationHandle?.updatePosition(size.width, size.height);
}
import {
	containerCache,
	fireSpaceLabelOffsetChange,
	fireSpaceRotationPreview,
	getOnDuplicate,
	getOnDuplicateBatch,
	getOnGroupPositionChange,
	getSelectedSpaceIds,
	getSelectionRingColor,
	isEditMode,
	labelOffsetPreviewOverrides,
	positionOverrides,
	setLabelOffsetPreview,
} from "./state";

/**
 * Store a pixel position override directly.
 * The drag manager provides pixel positions (guide-snapped when snap is on).
 * We store the exact pixel position.
 */
function storePixelPositionOverride(
	spaceId: string,
	pixelPosition: { x: number; y: number; rotation?: number },
): void {
	positionOverrides.set(spaceId, {
		x: pixelPosition.x,
		y: pixelPosition.y,
		rotation: pixelPosition.rotation,
	});
}
import {
	addBaseSprite,
	createPlaceholder,
	getCachedTexture,
	groupDotPosition,
	loadBaseTextureAsync,
	renderGroupIndicator,
} from "./textures";

/**
 * Create a semi-transparent ghost for duplicate dragging
 * The ghost represents the entity being duplicated while dragging
 */
export function createSpaceGhost(
	visual: SpaceVisualInstance,
	size: Size,
	parent: PIXI.Container,
): PIXI.Container {
	const ghost = new PIXI.Container();
	ghost.position.set(visual.x, visual.y);
	ghost.rotation = (visual.rotation * Math.PI) / 180;
	ghost.alpha = 0.6;
	ghost.label = `ghost_space_${visual.spaceId}`;

	const { width: w, height: h } = size;

	// Add placeholder rect to represent the space
	const rect = new PIXI.Graphics();
	rect.roundRect(-w / 2, -h / 2, w, h, 4);
	rect.fill({ color: 0x5c9069, alpha: 0.3 }); // sage green color for spaces
	rect.stroke({ color: 0x5c9069, width: 2 });
	ghost.addChild(rect);

	parent.addChild(ghost);
	return ghost;
}

/**
 * Create a single space visual container with composite rendering
 */
export function createSpaceVisual(
	visual: SpaceVisualInstance,
	template: SpaceVisualObject,
	status: SpaceAvailabilityStatus | undefined,
	groupColor: string | undefined,
	portraitData: SpacePortraitData,
	isSelected: boolean,
	onSelect: (spaceId: string, addToSelection?: boolean) => void,
	onHover: (spaceId: string | null, globalX?: number, globalY?: number) => void,
	mapOrientation: number,
	isEditModeParam = false,
	onPositionChange?: (
		resourceId: string,
		position: {
			x: number;
			y: number;
			rotation?: number;
			width?: number;
			height?: number;
		},
	) => void,
): PIXI.Container {
	const spaceContainer: SpaceContainer = new PIXI.Container();
	spaceContainer.position.set(visual.x, visual.y);
	spaceContainer.rotation = (visual.rotation * Math.PI) / 180;
	// Stash visual + template so multi-select alt-drag can read sibling
	// source data without a separate parallel cache.
	spaceContainer._visual = visual;
	spaceContainer._template = template;

	// Drawn size: an unsaved resize, else the stored size, else the template's.
	const size = entitySize(visual.spaceId, visual, template);
	const layout = spaceLayout(visual, template, size);
	spaceContainer._size = size;
	spaceContainer._templateSize = resolveFootprint(undefined, template);
	spaceContainer._layout = layout;
	const liveSize = (): Size => spaceContainer._size ?? size;

	// Drag handler - uses centralized drag manager for smooth window-level tracking
	// This allows continuous dragging even when cursor leaves the object's hit area
	spaceContainer.on("pointerdown", (e: PIXI.FederatedPointerEvent) => {
		if (isEditMode() && useAdminCanvasStore.getState().layerLocked.spaces) return;
		const isCtrlHeld = e.ctrlKey || e.metaKey;
		const isAltHeld = e.altKey;

		if (isEditMode()) {
			// In admin mode: initiate drag via centralized manager
			e.stopPropagation();

			// ALT+DRAG: Duplicate the entity (single or multi-select group).
			// `visual` is closed over from creation time and goes stale after
			// the source is rotated/resized — read rotation/position live off
			// the container instead.
			const currentOnDuplicate = getOnDuplicate();
			if (isAltHeld && currentOnDuplicate) {
				const parent = spaceContainer.parent;
				if (!parent) return;

				const liveRotation = spaceContainer.rotation;
				const liveRotationDeg = (liveRotation * 180) / Math.PI;
				const { width: fpW, height: fpH } = liveSize();

				// Preserve label customization on alt-drag so the clone inherits
				// the slot + manual nudge. Live preview wins over persisted value.
				const liveAnchorOffset =
					labelOffsetPreviewOverrides.get(visual.spaceId) ?? visual.labelOffset;
				const anchorSourceData: DuplicateEntityData = {
					templateId: visual.templateId,
					...customSize(spaceContainer),
					rotation: liveRotationDeg,
					flip: visual.flip,
					labelOffset: liveAnchorOffset,
				};

				// Multi-select group clone: only fires when the dragged space is
				// part of a >1 entity selection of type "space". Mixed-type and
				// single selections fall through to the single-clone path below.
				const sel = useSelectionStore.getState().selection;
				const onDupBatch = getOnDuplicateBatch();
				const isGroupClone =
					onDupBatch &&
					sel.type === "entities" &&
					sel.itemType === "space" &&
					sel.ids.length > 1 &&
					sel.ids.includes(visual.spaceId);

				if (isGroupClone && onDupBatch) {
					const entries: CloneEntry[] = [];
					// Anchor first, offset (0, 0).
					entries.push({
						ghost: createSpaceGhost(visual, liveSize(), parent),
						sourceData: anchorSourceData,
						offsetX: 0,
						offsetY: 0,
						rotation: liveRotation,
						footprintW: fpW,
						footprintH: fpH,
					});
					// Siblings — pull `_visual` and `_template` we stash at
					// container creation. If either is missing, skip (defensive
					// — shouldn't happen in normal flow).
					for (const sibId of sel.ids) {
						if (sibId === visual.spaceId) continue;
						const sibContainer = containerCache.get(sibId) as SpaceContainer | undefined;
						if (!sibContainer) continue;
						const sibVisual = sibContainer._visual;
						const sibSize = sibContainer._size;
						if (!sibVisual || !sibSize) continue;
						const sibRot = sibContainer.rotation;
						const sibLabelOffset =
							labelOffsetPreviewOverrides.get(sibVisual.spaceId) ?? sibVisual.labelOffset;
						entries.push({
							ghost: createSpaceGhost(sibVisual, sibSize, parent),
							sourceData: {
								templateId: sibVisual.templateId,
								...customSize(sibContainer),
								flip: sibVisual.flip,
								rotation: (sibRot * 180) / Math.PI,
								labelOffset: sibLabelOffset,
							},
							offsetX: sibContainer.position.x - spaceContainer.position.x,
							offsetY: sibContainer.position.y - spaceContainer.position.y,
							rotation: sibRot,
							footprintW: sibSize.width,
							footprintH: sibSize.height,
						});
					}

					startMultiClone({
						type: "space",
						anchorId: visual.spaceId,
						anchorWorldX: spaceContainer.position.x,
						anchorWorldY: spaceContainer.position.y,
						footprintW: fpW,
						footprintH: fpH,
						entries,
						parentLayer: parent,
						mouseX: e.globalX,
						mouseY: e.globalY,
						onDuplicateBatch: onDupBatch,
					});
					return;
				}

				// Single-entity clone. The ghost MUST start where the space currently sits: the drag
				// manager records the ghost's position at startDrag as the origin
				// and drops at origin + pointer delta. `visual.x/y` is the
				// persisted position captured when this container was created
				// (containers are reused across renders, so it never refreshes —
				// not even after a save); the container's position is the live
				// one, including unsaved moves from `positionOverrides`.
				const ghost = createSpaceGhost(visual, liveSize(), parent);
				ghost.position.copyFrom(spaceContainer.position);
				ghost.rotation = liveRotation;

				startDrag({
					id: `duplicate_${visual.spaceId}_${Date.now()}`,
					type: "space",
					container: ghost,
					mouseX: e.globalX,
					mouseY: e.globalY,
					liftEffect: { footprintW: fpW, footprintH: fpH },
					onDragComplete: async (position) => {
						ghost.parent?.removeChild(ghost);
						ghost.destroy({ children: true });
						await currentOnDuplicate?.("space", anchorSourceData, position);
					},
				});
				return;
			}

			// Check if this item is part of multi-selection
			const currentSelectedSpaceIds = getSelectedSpaceIds();
			const isInMultiSelect =
				currentSelectedSpaceIds.length > 1 && currentSelectedSpaceIds.includes(visual.spaceId);

			if (isInMultiSelect && !isCtrlHeld) {
				// Dragging an item that's part of multi-selection: group drag
				// Collect all selected container positions for group drag
				const groupItems: Array<{
					id: string;
					container: PIXI.Container;
					startX: number;
					startY: number;
				}> = [];

				for (const selectedId of currentSelectedSpaceIds) {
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

				const currentOnGroupPositionChange = getOnGroupPositionChange();

				const { width: fpW, height: fpH } = liveSize();
				const dragExtras = {
					liftEffect: { footprintW: fpW, footprintH: fpH },
				};

				startDrag({
					id: visual.spaceId,
					type: "space",
					container: spaceContainer,
					mouseX: e.globalX,
					mouseY: e.globalY,
					onSelectCallback: () => {}, // Don't change selection during group drag
					onDragComplete: (position) => {
						storePixelPositionOverride(visual.spaceId, position);
					},
					// Pass group items for group drag
					groupItems,
					onGroupDragComplete: (positions) => {
						// Store overrides for all group items (exact pixel positions)
						for (const pos of positions) {
							storePixelPositionOverride(pos.id, {
								x: pos.x,
								y: pos.y,
							});
						}
						// Notify parent of group position change
						currentOnGroupPositionChange?.(positions);
					},
					...dragExtras,
				});
			} else {
				// Single item drag or Ctrl+click to add/remove from selection
				const { width: fpW, height: fpH } = liveSize();

				startDrag({
					id: visual.spaceId,
					type: "space",
					container: spaceContainer,
					mouseX: e.globalX,
					mouseY: e.globalY,
					onSelectCallback: () => onSelect(visual.spaceId, isCtrlHeld),
					onDragComplete: (position) => {
						// Store exact pixel position — no conversion needed
						storePixelPositionOverride(visual.spaceId, position);
					},
					liftEffect: { footprintW: fpW, footprintH: fpH },
				});
			}
		} else if (e.pointerType === "touch") {
			// Viewer mode, touch — defer to a clean tap so a pan/pinch that
			// STARTS on this desk doesn't open its panel (tap-gesture.ts)
			registerTapCandidate(() => onSelect(visual.spaceId));
		} else {
			// Viewer mode - just select
			onSelect(visual.spaceId);
		}
	});

	const { width: w, height: h } = size;

	// Selection/hover ring color — computed once, used in multiple places
	const ringColor = getSelectionRingColor(portraitData);

	// The art, the group dot and the selection ring. A flip mirrors this
	// container only, never the node, the label or the handles.
	const visualContent = new PIXI.Container();
	visualContent.label = "visualContent";
	if (visual.flip) visualContent.scale.x = -1;
	spaceContainer.addChild(visualContent);

	// Hover highlight (hidden by default) — uses availability color to match
	// selection ring. Added BEFORE portraitContainer so the avatar covers the
	// ring on hover, matching how the selection ring sits behind the portrait.
	const hoverRing = new PIXI.Graphics();
	drawSpaceHoverRing(hoverRing, size, ringColor);
	hoverRing.label = "hoverRing";
	hoverRing.visible = false;
	hoverRing.eventMode = "none";
	spaceContainer.addChild(hoverRing);

	// The node sits on the seat anchor at its fixed size.
	const portraitContainer = new PIXI.Container();
	portraitContainer.label = "portraitContainer";
	portraitContainer.eventMode = "none";
	portraitContainer.position.set(layout.seat.x, layout.seat.y);
	spaceContainer.addChild(portraitContainer);

	// Layer order (bottom to top):
	// 1. baseSprite (desk art)                  [in visualContent]
	// 2. group dot (only with a group color)    [in visualContent]
	// 3. selectionRing (around the box)         [in visualContent]
	// 4. node (ring + fill)                     [in portraitContainer]
	{
		const cacheKey = `base_${template._id}`;
		const cachedTexture = getCachedTexture(cacheKey);

		if (cachedTexture) {
			addBaseSprite(visualContent, cachedTexture, size);
		} else {
			const placeholder = createPlaceholder(w, h, status);
			visualContent.addChild(placeholder);

			loadBaseTextureAsync(template, cacheKey)
				.then((texture) => {
					if (spaceContainer.parent) {
						const placeholderChild = visualContent.getChildByLabel?.("placeholder");
						if (placeholderChild) {
							visualContent.removeChild(placeholderChild);
						}
						// The live size: a resize drag may be running while the art loads.
						addBaseSprite(visualContent, texture, liveSize(), 0);
						// Art just arrived — bake/attach its silhouette shadow.
						scheduleEntityShadowUpdate();
					}
				})
				.catch(() => {
					// Keep placeholder on error
				});
		}
	}

	renderGroupIndicator(visualContent, layout, groupColor, visual.rotation, visual.spaceId);

	{
		const selectionRing = new PIXI.Graphics() as PIXI.Graphics & { _cachedColor?: number };
		selectionRing.label = "selectionRing";
		drawSpaceSelectionRing(selectionRing, layout, ringColor);
		selectionRing._cachedColor = ringColor;
		selectionRing.eventMode = "none";
		selectionRing.visible = isSelected;
		visualContent.addChild(selectionRing);
		registerPulseTarget(selectionRing);
	}

	{
		const portraitCounterRotation = -(visual.rotation + mapOrientation);
		const portraitOffsets = getPortraitCenteringOffsets(layout);
		renderPortrait(
			portraitContainer,
			layout,
			portraitData,
			portraitOffsets.offsetX,
			portraitOffsets.offsetY,
			portraitCounterRotation,
		);
	}

	// Add label if available - use rotation-aware positioning
	// Only render labels if bitmap fonts are ready (initialized at app startup)
	// Support both single-line (visual.label) and multi-line (visual.labelLines) labels
	const labelLines = visual.labelLines?.length
		? visual.labelLines
		: visual.label
			? [visual.label]
			: [];

	// Label container — hoisted so the rotation handle's onRotateMove can
	// counter-rotate it live during drag (label stays horizontal in world space).
	let labelContainer: PIXI.Container | undefined;
	if (labelLines.length > 0) {
		// Default label position: rotation-aware slot on the desk's back edge.
		// Manual placement (visual.labelOffset) overrides this further down.
		const labelPos = getLabelPositionForRotation(
			layout,
			visual.rotation,
			mapOrientation,
			labelLines,
		);

		// Manual label drag — WORLD-PIXEL offset from desk center. When present,
		// the label sits at desk.world + (dx, dy) regardless of desk rotation.
		// Drag preview wins over persisted visual.labelOffset.
		const effectiveLabelOffset =
			labelOffsetPreviewOverrides.get(visual.spaceId) ?? visual.labelOffset;

		const labelLocal = spaceLabelPosition(
			layout,
			labelPos,
			(visual.rotation * Math.PI) / 180,
			effectiveLabelOffset,
		);

		// Build via the shared text-label util (pill + hover/selection rings +
		// oversampled lines + hitArea). "estimate" bounds = pixel-parity with
		// the historical char-count heuristic. Persistence of the pill flag:
		// LayoutPosition.labelHasBackground (per-layout).
		const effectiveLabelHasBackground = visual.labelHasBackground ?? false;
		const effectiveLabelBackgroundColor = visual.labelBackgroundColor;
		const labelHandle = buildTextLabel({
			lines: labelLines,
			fontSize: labelPos.fontSize,
			textAnchor: labelPos.textAnchor,
			hasBackground: effectiveLabelHasBackground,
			backgroundColor: effectiveLabelBackgroundColor,
			boundsMode: "estimate",
		});
		labelContainer = labelHandle.container;
		labelContainer.visible = labelPos.visible;
		labelContainer.position.set(labelLocal.x, labelLocal.y);
		// Counter-rotate label container to keep text horizontal in world space
		labelContainer.rotation = (labelPos.counterRotation * Math.PI) / 180;

		// Label interactivity is EDIT-MODE ONLY, checked at runtime (containers
		// are cached across the viewer/editor toggle, so a creation-time gate
		// would leave stale interactivity behind — labels must be fully inert
		// in viewer mode so clicks fall through to the space). eventMode is
		// kept in sync per render by updateSpaceContainer. Hover ring shows on
		// pointerover only when the parent space is selected (label not yet
		// drilled into). Click promotes selection to the label. Drag is gated
		// on label-selected state and is wired below (window-level move/up).
		// Capture a non-undefined alias so closures don't trip TS narrowing.
		const lbl = labelContainer;
		{
			lbl.eventMode = isEditMode() ? "static" : "none";

			const labelInteractionAllowed = (): boolean =>
				isEditMode() && !useAdminCanvasStore.getState().layerLocked.spaces;

			const isParentSpaceSelected = (): boolean => {
				const sel = useSelectionStore.getState().selection;
				if (sel.type === "entityLabel")
					return sel.parentKind === "space" && sel.id === visual.spaceId;
				return (
					sel.type === "entities" && sel.itemType === "space" && sel.ids.includes(visual.spaceId)
				);
			};
			const isLabelSelected = (): boolean => {
				const sel = useSelectionStore.getState().selection;
				return (
					sel.type === "entityLabel" && sel.parentKind === "space" && sel.id === visual.spaceId
				);
			};

			lbl.on("pointerover", () => {
				if (!labelInteractionAllowed()) return;
				if (!isParentSpaceSelected() || isLabelSelected()) return;
				labelHandle.setHover(true);
				lbl.cursor = "pointer";
			});
			lbl.on("pointerout", () => {
				labelHandle.setHover(false);
				lbl.cursor = "default";
			});

			lbl.on("pointerdown", (event) => {
				if (!labelInteractionAllowed()) return;

				// Parent space not selected → let the click bubble so the space gets selected first.
				if (!isParentSpaceSelected()) return;

				// Parent space IS selected but label isn't → claim the click and select the label.
				if (!isLabelSelected()) {
					event.stopPropagation();
					labelHandle.setHover(false);
					useSelectionStore.getState().selectEntityLabel("space", visual.spaceId);
					// Drawn last, so the label can still be grabbed where it lies over
					// a neighbouring desk.
					spaceContainer.parent?.addChild(spaceContainer);
					return;
				}

				// Label already selected → start a drag. CRITICAL: stopPropagation so
				// the parent space drag system never sees this gesture.
				event.stopPropagation();
				if (isDragInProgress()) return;

				const nativeTarget = event.nativeEvent?.target as HTMLElement | null;
				const canvasEl = nativeTarget?.closest("canvas") ?? document.querySelector("canvas");
				if (!canvasEl) return;
				const canvasRect = canvasEl.getBoundingClientRect();

				// Capture initial pointer in WORLD frame (= spaceContainer.parent's local
				// coords — the spacesLayer doesn't rotate, so its local frame == world).
				// We measure drag deltas in this frame and store them directly as labelOffset,
				// so the label is anchored to a fixed point relative to the desk's center
				// and does NOT rotate when the desk rotates.
				const parent = spaceContainer.parent;
				if (!parent) return;
				const startPointerWorld = parent.toLocal(event.global);
				// Start from where the label is drawn now, as a world offset from the
				// desk centre. A label still on its default slot has no stored offset,
				// and `visual` is the creation-time record, so neither can be the start.
				// The hover lift scales the desk and its label; it is held at 1 for the
				// drag, so the drawn position is taken with the scale it has now.
				const startCos = Math.cos(spaceContainer.rotation);
				const startSin = Math.sin(spaceContainer.rotation);
				const drawnX = lbl.position.x * spaceContainer.scale.x;
				const drawnY = lbl.position.y * spaceContainer.scale.y;
				const startOffset = {
					dx: drawnX * startCos - drawnY * startSin,
					dy: drawnX * startSin + drawnY * startCos,
				};
				const held = spaceContainer as SpaceContainer & { _labelDrag?: boolean };
				held._labelDrag = true;
				cancelScaleAnimation(spaceContainer);
				spaceContainer.scale.set(1);
				let liveOffset = startOffset;
				let didChangeOffset = false;

				const placeLabel = (offset: { dx: number; dy: number }) => {
					const cos = Math.cos(spaceContainer.rotation);
					const sin = Math.sin(spaceContainer.rotation);
					lbl.position.set(offset.dx * cos + offset.dy * sin, -offset.dx * sin + offset.dy * cos);
				};
				placeLabel(startOffset);

				const onMove = (moveEvent: PointerEvent) => {
					// The canvas can unmount mid-drag (floor switch, save-and-exit);
					// bail and unhook instead of touching destroyed containers.
					if (lbl.destroyed || spaceContainer.destroyed) {
						window.removeEventListener("pointermove", onMove);
						window.removeEventListener("pointerup", onUp);
						return;
					}
					const canvasX = moveEvent.clientX - canvasRect.left;
					const canvasY = moveEvent.clientY - canvasRect.top;
					const globalPoint = new PIXI.Point(canvasX, canvasY);
					const pointerWorld = parent.toLocal(globalPoint);
					const dxWorld = pointerWorld.x - startPointerWorld.x;
					const dyWorld = pointerWorld.y - startPointerWorld.y;
					if (dxWorld !== 0 || dyWorld !== 0) didChangeOffset = true;
					// The label follows the pointer exactly; the stored offset is
					// rounded to whole world pixels at release.
					liveOffset = { dx: startOffset.dx + dxWorld, dy: startOffset.dy + dyWorld };
					setLabelOffsetPreview(visual.spaceId, liveOffset);
					placeLabel(liveOffset);
				};

				const onUp = () => {
					window.removeEventListener("pointermove", onMove);
					window.removeEventListener("pointerup", onUp);
					held._labelDrag = false;
					if (!didChangeOffset) return;
					const stored = { dx: Math.round(liveOffset.dx), dy: Math.round(liveOffset.dy) };
					setLabelOffsetPreview(visual.spaceId, stored);
					if (!lbl.destroyed && !spaceContainer.destroyed) placeLabel(stored);
					fireSpaceLabelOffsetChange(visual.spaceId);
				};

				window.addEventListener("pointermove", onMove);
				window.addEventListener("pointerup", onUp);
			});
		}

		spaceContainer.addChild(labelContainer);
	}

	// Handle layer — sits inside spaceContainer so the rotation handle rotates
	// with the desk (feels like dragging the desk by its corner). Rotation
	// snaps to 30°; the resize handle is proportional and clamped.
	{
		const handleGroup = new PIXI.Container();
		handleGroup.label = "handleGroup";
		handleGroup.visible = isSelected && isEditModeParam;

		const mapOrientRad = (mapOrientation * Math.PI) / 180;
		const rotation = createRotationHandle({
			initialW: w,
			initialH: h,
			color: ringColor,
			getContainer: () => spaceContainer,
			onRotateMove: () => {
				const rotDeg = (spaceContainer.rotation * 180) / Math.PI;
				storePixelPositionOverride(visual.spaceId, {
					x: spaceContainer.x,
					y: spaceContainer.y,
					rotation: rotDeg,
				});
				// Counter-rotate the label live so text stays horizontal in
				// world space as the entity ticks through 30° increments.
				if (labelContainer) {
					labelContainer.rotation = -spaceContainer.rotation - mapOrientRad;
				}
				// Fire live preview so the detail panel rotation field updates
				// in real time as the user drags the handle.
				fireSpaceRotationPreview(visual.spaceId, rotDeg);

				// Shadow tracks the rotation live (RAF-debounced, transform-only).
				scheduleEntityShadowUpdate();
			},
			onRotateEnd: (angleDeg) => {
				const position = {
					x: spaceContainer.x,
					y: spaceContainer.y,
					rotation: angleDeg,
				};
				storePixelPositionOverride(visual.spaceId, position);
				onPositionChange?.(visual.spaceId, position);
				// Shadow silhouette rotates with the desk.
				scheduleEntityShadowUpdate();
			},
		});
		handleGroup.addChild(rotation.handle);
		// Overlay lives in the same layer so its world position tracks the
		// rotated handle; createRotationHandle counter-rotates the overlay
		// itself so its text reads horizontally.
		handleGroup.addChild(rotation.overlay);
		spaceContainer._rotationHandle = rotation;

		const resize = createEntityResizeHandle({
			kind: "desk",
			id: visual.spaceId,
			container: spaceContainer,
			color: ringColor,
			getSelectedIds: getSelectedSpaceIds,
			getContainer: (memberId) => containerCache.get(memberId),
			applySize: applySpaceSize,
		});
		handleGroup.addChild(resize.handle);
		handleGroup.addChild(resize.sizeOverlay);

		spaceContainer.addChild(handleGroup);
	}

	// Interaction - cursor is set based on mode, handlers check currentAdminMode at runtime
	spaceContainer.eventMode = isEditMode() && visual.linkedObjectId ? "none" : "static";
	spaceContainer.cursor = isEditMode() ? "grab" : "pointer";

	// A piece smaller than its node (the Spot) is hard to hit by art alone.
	spaceContainer.hitArea = spaceHitArea(spaceContainer);

	// Click handler is now part of the unified drag handler above

	spaceContainer.on("pointerover", (e: PIXI.FederatedPointerEvent) => {
		if (isEditMode() && useAdminCanvasStore.getState().layerLocked.spaces) return;
		// Skip hover effects while dragging anything
		if (isDragInProgress()) return;
		// Check selection at runtime to avoid stale closure
		const currentlySelected = getSelectedSpaceIds().includes(visual.spaceId);
		hoverRing.visible = !currentlySelected;
		// Hover lift — skip while a drag lift owns container.scale
		const lift = spaceContainer as PIXI.Container & { _dragLift?: boolean; _labelDrag?: boolean };
		if (!lift._dragLift && !lift._labelDrag) {
			animateHoverScale(spaceContainer, true);
		}
		onHover(visual.spaceId, e.globalX, e.globalY);
	});

	spaceContainer.on("pointerout", () => {
		if (isEditMode() && useAdminCanvasStore.getState().layerLocked.spaces) return;
		// Skip hover effects while dragging anything
		if (isDragInProgress()) return;
		hoverRing.visible = false;
		if (!(spaceContainer as PIXI.Container & { _dragLift?: boolean })._dragLift) {
			animateHoverScale(spaceContainer, false);
		}
		onHover(null);
	});

	return spaceContainer;
}
