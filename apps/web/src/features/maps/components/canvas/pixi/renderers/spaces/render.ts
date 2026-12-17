/**
 * Space Visual Rendering for PixiJS
 *
 * Composite rendering layers:
 * - Base texture (static desk outline)
 * - Group indicator (dynamic PIXI.Graphics fill)
 * - Portrait (dynamic PIXI.Graphics ring + fill)
 * - Label (PIXI.Text with 4× oversampling for crisp rendering)
 *
 * Portrait updates use DELTA UPDATES for performance:
 * - Status-only change → update ring stroke color + fill color in-place
 * - Structural change (owner swap, reservation type) → full portrait rebuild
 * - Rotation change → full portrait rebuild (counter-rotation recalc needed)
 *
 * Viewport culling:
 * - Above the culling threshold, only spaces within viewport + 200px margin are updated
 * - Offscreen containers are hidden (visible=false) but kept in cache for instant reuse
 * - Selected/dragged spaces always update regardless of viewport position
 */

import type { SpaceVisualObject } from "@/lib/api";
import type { AABB } from "@/lib/spatial-index";
import * as PIXI from "pixi.js";
import type { SpaceAvailabilityStatus, SpaceVisualInstance } from "../../../../../types";
import {
	getLabelPositionForRotation,
	getPortraitCenteringOffsets,
	DESK_PORTRAIT_STATES,
	resolvePortraitGlyph,
	resolvePortraitState,
} from "@app/map-core";
import { entitySize, isResizing } from "../../entity-size";
import { entityBuildKey } from "../../utils/entity-resize";
import { isEntityDragging } from "../../drag-manager";
import { popIn } from "../../utils/entity-animations";
import { spawnPoof } from "../../utils/poof";
import {
	type PortraitHost,
	type SpacePortraitData,
	renderPortrait,
	renderPortraitGlyph,
} from "../../utils/portrait-renderer";
import { renderGroupIndicator } from "./textures";
import { getTextLabelHandle } from "../../utils/text-label";
import {
	type SpaceContainer,
	createSpaceVisual,
	drawSpaceHoverRing,
	drawSpaceSelectionRing,
	spaceLabelPosition,
} from "./create";
import { useAdminCanvasStore } from "../../../../../store/admin-canvas-store";
import { useSelectionStore } from "../../../../../store/selection-store";
import {
	availabilityToPortraitStatus,
	containerCache,
	getCachedMapOrientation,
	getPortraitDataKey,
	getPortraitSplitKeys,
	getSelectionRingColor,
	groupColorCache,
	labelOffsetCache,
	labelOffsetPreviewOverrides,
	labelRotationCache,
	labelTextCache,
	portraitDataCache,
	portraitSplitKeyCache,
	positionOverrides,
	setCachedMapOrientation,
} from "./state";

/** Margin in world-space pixels added to viewport bounds for culling */
const VIEWPORT_CULLING_MARGIN = 200;

/** Minimum space count to enable viewport culling (not worth it for small floors) */
const VIEWPORT_CULLING_THRESHOLD = 50;

/**
 * Check if a space visual is within the viewport bounds (with margin).
 * Uses the space's effective position (override or data position).
 */
function isSpaceInViewport(visual: SpaceVisualInstance, viewportBounds: AABB): boolean {
	// Use position override if available (dragged position)
	const override = positionOverrides.get(visual.spaceId);
	let x: number;
	let y: number;
	if (override && !Number.isNaN(override.x) && !Number.isNaN(override.y)) {
		x = override.x;
		y = override.y;
	} else {
		x = visual.x;
		y = visual.y;
	}

	const size = entitySize(visual.spaceId, visual, null);
	const halfW = size.width / 2;
	const halfH = size.height / 2;

	// Expand viewport bounds by margin
	const left = viewportBounds.x - VIEWPORT_CULLING_MARGIN;
	const top = viewportBounds.y - VIEWPORT_CULLING_MARGIN;
	const right = viewportBounds.x + viewportBounds.width + VIEWPORT_CULLING_MARGIN;
	const bottom = viewportBounds.y + viewportBounds.height + VIEWPORT_CULLING_MARGIN;

	// Check if space AABB overlaps expanded viewport
	return x + halfW >= left && x - halfW <= right && y + halfH >= top && y - halfH <= bottom;
}

/**
 * Render all space visuals as PixiJS sprites
 * Uses caching to reuse existing containers for smooth updates
 * @param mapOrientation Global map orientation in degrees (0, 90, 180, 270) - used for counter-rotating labels
 * @param selectedSpaceIds Array of selected space IDs for multi-select support
 * @param viewportBounds Current viewport bounds in world coordinates for culling (null = no culling)
 */
export function renderSpaceVisuals(
	container: PIXI.Container,
	spaceVisuals: SpaceVisualInstance[],
	templates: Map<string, SpaceVisualObject>,
	availability: Map<string, SpaceAvailabilityStatus>,
	groupColors: Map<string, string>,
	spacePortraitData: Map<string, SpacePortraitData>,
	selectedSpaceId: string | null,
	selectedSpaceIds: string[],
	onSelect: (spaceId: string, addToSelection?: boolean) => void,
	onHover: (spaceId: string | null, globalX?: number, globalY?: number) => void,
	mapOrientation = 0,
	isEditMode = false,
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
	viewportBounds?: AABB | null,
): void {
	const currentIds = new Set(spaceVisuals.map((v) => v.spaceId));
	const existingIds = new Set(containerCache.keys());

	// Remove containers for spaces that no longer exist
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

	// Build set of selected IDs for fast lookup during culling bypass
	const selectedSet = new Set<string>();
	if (selectedSpaceId) selectedSet.add(selectedSpaceId);
	for (const id of selectedSpaceIds) selectedSet.add(id);

	// Enable culling only when viewport bounds are available and there are enough spaces
	const enableCulling = viewportBounds != null && spaceVisuals.length > VIEWPORT_CULLING_THRESHOLD;

	// Pop-in is for user placements, not bulk loads (see ../objects/render.ts
	// for the base rationale). Spaces add one twist: with culling active, a
	// container can be created just because the user scrolled it into view —
	// that must NOT pop, so cache-based gating only applies below the culling
	// threshold. A pending template (click-to-place in progress) always pops.
	const allowPop =
		useAdminCanvasStore.getState().pendingTemplate !== null ||
		(containerCache.size > 0 && !enableCulling);

	// Detect map orientation changes — forces label + portrait counter-rotation update on all spaces
	const prevMapOrientation = getCachedMapOrientation();
	const orientationChanged = prevMapOrientation !== mapOrientation;
	if (orientationChanged) {
		setCachedMapOrientation(mapOrientation);
	}

	// Update or create containers for each space
	for (const visual of spaceVisuals) {
		const template = templates.get(visual.templateId);
		if (!template) continue;

		// Get portrait data for this space, or create default
		const portraitData = spacePortraitData.get(visual.spaceId) ?? {
			status: availabilityToPortraitStatus(availability.get(visual.spaceId)),
		};

		// Check if selected (multi-select or single-select)
		const isSelected =
			selectedSpaceIds.length > 0
				? selectedSpaceIds.includes(visual.spaceId)
				: visual.spaceId === selectedSpaceId;
		let existingContainer: SpaceContainer | undefined = containerCache.get(visual.spaceId);
		let isRebuild = false;

		// Template, flip and size are built into the container, so a change to
		// any of them recreates it. A handle drag previews its size in place
		// and is rebuilt once it ends.
		const size = entitySize(visual.spaceId, visual, template);
		const buildKey = entityBuildKey([
			visual.templateId,
			visual.flip,
			size.width,
			size.height,
			(visual.slots ?? 1) > 1,
		]);
		if (
			existingContainer &&
			!isResizing(visual.spaceId) &&
			!isEntityDragging(visual.spaceId) &&
			(existingContainer as SpaceContainer & { _buildKey?: string })._buildKey !== buildKey
		) {
			container.removeChild(existingContainer);
			existingContainer.destroy({ children: true });
			containerCache.delete(visual.spaceId);
			labelOffsetCache.delete(visual.spaceId);
			existingContainer = undefined;
			isRebuild = true;
		}

		if (existingContainer) {
			// Viewport culling: skip expensive update for offscreen containers
			// Always update selected spaces (user is interacting with them)
			if (
				enableCulling &&
				!selectedSet.has(visual.spaceId) &&
				!isSpaceInViewport(visual, viewportBounds)
			) {
				existingContainer.visible = false;
				continue;
			}

			// Make sure visible containers are shown
			existingContainer.visible = true;

			// REUSE existing container - update position, selection state, and portrait if changed
			updateSpaceContainer(
				existingContainer,
				visual,
				isSelected,
				isEditMode,
				portraitData,
				mapOrientation,
				groupColors.get(visual.spaceId),
				orientationChanged,
			);
		} else {
			// For new containers, skip creation if offscreen (will be created when scrolled into view)
			if (
				enableCulling &&
				!isRebuild &&
				!selectedSet.has(visual.spaceId) &&
				!isSpaceInViewport(visual, viewportBounds)
			) {
				continue;
			}

			// Create new container only for new spaces
			const spaceContainer = createSpaceVisual(
				visual,
				template,
				availability.get(visual.spaceId),
				groupColors.get(visual.spaceId),
				portraitData,
				isSelected,
				onSelect,
				onHover,
				mapOrientation,
				isEditMode,
				onPositionChange,
			);
			spaceContainer.label = `space_${visual.spaceId}`;
			(spaceContainer as SpaceContainer & { _buildKey?: string })._buildKey = buildKey;
			container.addChild(spaceContainer);
			containerCache.set(visual.spaceId, spaceContainer);

			// Placement pop for newly placed spaces (overshoot scale-in + dust)
			// — but not for rebuilds, which happen in place.
			if (allowPop && !isRebuild) {
				popIn(spaceContainer);
				spawnPoof(spaceContainer.position.x, spaceContainer.position.y, size.width);
			}
			// Cache the initial group color for change detection
			groupColorCache.set(visual.spaceId, groupColors.get(visual.spaceId));
			// Cache the portrait data key for change detection
			portraitDataCache.set(visual.spaceId, getPortraitDataKey(portraitData));
			// Cache split keys for delta update detection
			portraitSplitKeyCache.set(visual.spaceId, getPortraitSplitKeys(portraitData));
			// Cache the initial rotation for label update detection
			labelRotationCache.set(visual.spaceId, visual.rotation);
			// Cache the initial label text key for change detection (join lines with newline)
			const initialLabelLines = visual.labelLines?.length
				? visual.labelLines
				: visual.label
					? [visual.label]
					: [];
			labelTextCache.set(visual.spaceId, initialLabelLines.join("\n"));

			// A rebuilt container picks up unsaved moves and label previews now,
			// not one render later.
			if (isRebuild) {
				updateSpaceContainer(
					spaceContainer,
					visual,
					isSelected,
					isEditMode,
					portraitData,
					mapOrientation,
					groupColors.get(visual.spaceId),
					orientationChanged,
				);
			}
		}
	}
}

/**
 * Update an existing space container without recreating it
 * Updates position, rotation, selection highlight, and portrait if data changed
 */
function updateSpaceContainer(
	spaceContainer: SpaceContainer,
	visual: SpaceVisualInstance,
	isSelected: boolean,
	isEditMode: boolean,
	portraitData: SpacePortraitData,
	mapOrientation: number,
	groupColor: string | undefined,
	orientationChanged = false,
): void {
	// Check for position override (dragged but not yet saved, or preview).
	// While the space is part of an IN-FLIGHT drag, do NOT touch its position:
	// no override exists until pointerup, so writing here would snap the item
	// back to its data position whenever an unrelated React re-render (live
	// reservations refetch, selection change) fires mid-drag.
	const layout = spaceContainer._layout;
	const size = spaceContainer._size;
	if (!layout || !size) return;
	const override = positionOverrides.get(visual.spaceId);
	if (!isEntityDragging(visual.spaceId)) {
		if (override) {
			// Only use position override if x/y are not NaN (NaN indicates rotation-only preview)
			if (!Number.isNaN(override.x) && !Number.isNaN(override.y)) {
				spaceContainer.position.set(override.x, override.y);
			} else {
				spaceContainer.position.set(visual.x, visual.y);
			}
			// Apply rotation override if present
			if (override.rotation !== undefined) {
				spaceContainer.rotation = (override.rotation * Math.PI) / 180;
			} else {
				spaceContainer.rotation = (visual.rotation * Math.PI) / 180;
			}
		} else {
			// Use original position from data
			spaceContainer.position.set(visual.x, visual.y);
			spaceContainer.rotation = (visual.rotation * Math.PI) / 180;
		}
	}

	// Toggle the label-selection ring visibility based on current entityLabel selection.
	// Read inline from the store — the hook above subscribes to the drill-in
	// selection key so this re-runs whenever it changes.
	{
		const sel = useSelectionStore.getState().selection;
		const isLabelSelected =
			sel.type === "entityLabel" && sel.parentKind === "space" && sel.id === visual.spaceId;
		const labelContainer = spaceContainer.children.find(
			(child) => child.label === "labelContainer",
		) as PIXI.Container | undefined;
		if (labelContainer) {
			// Labels are only interactive in edit mode — keep eventMode in sync
			// here because containers are cached across the viewer/editor toggle.
			// In viewer mode the label must be inert so clicks fall through to
			// the space underneath.
			labelContainer.eventMode = isEditMode ? "static" : "none";
			// Drive rings/pill through the shared text-label handle so its
			// internal hover/selected state stays consistent with what's shown.
			const handle = getTextLabelHandle(labelContainer);
			if (handle) {
				handle.setSelected(isLabelSelected);
				// Background pill: toggle + recolor live so the checkbox/swatches
				// in LabelDetailsPanel update without recreating the container.
				handle.setBackground(visual.labelHasBackground ?? false, visual.labelBackgroundColor);
			}
		}
	}

	const visualContent = spaceContainer.children.find((child) => child.label === "visualContent") as
		| PIXI.Container
		| undefined;
	const selectionRing = visualContent?.children.find((child) => child.label === "selectionRing") as
		| (PIXI.Graphics & { _cachedColor?: number })
		| undefined;

	// Hide hover ring when selected so selection color takes priority
	const hoverRing = spaceContainer.children.find((child) => child.label === "hoverRing") as
		| (PIXI.Graphics & { _cachedHoverColor?: number })
		| undefined;
	if (hoverRing) {
		hoverRing.visible = isSelected ? false : hoverRing.visible;
	}

	// Update hover ring color to match availability when it changes
	const hoverRingColor = getSelectionRingColor(portraitData);
	if (hoverRing && hoverRing._cachedHoverColor !== hoverRingColor) {
		drawSpaceHoverRing(hoverRing, size, hoverRingColor);
		hoverRing._cachedHoverColor = hoverRingColor;
	}

	// Label drill-in: the space stays outlined but in AMBER — "still selected,
	// but the label is the primary selection" (isLabelSelected computed in the
	// label-sync block above via the selection store).
	const labelDrilled = (() => {
		const sel = useSelectionStore.getState().selection;
		return sel.type === "entityLabel" && sel.parentKind === "space" && sel.id === visual.spaceId;
	})();

	if (isSelected || labelDrilled) {
		const ringColor = labelDrilled ? 0xdaa14a : getSelectionRingColor(portraitData);

		if (selectionRing) {
			if (selectionRing._cachedColor !== ringColor) {
				drawSpaceSelectionRing(selectionRing, layout, ringColor);
				selectionRing._cachedColor = ringColor;
			}
			// Keep the selection ring visible the entire time the space is
			// selected — including during a drag — so the user always knows
			// which space is selected.
			selectionRing.visible = true;
		}
	} else if (selectionRing) {
		selectionRing.visible = false;
	}

	// Toggle handle group visibility based on selection + admin mode.
	// The handleGroup (from entity-handles) contains resize + rotation handles.
	const showHandles = isSelected && isEditMode;
	const handleGroup = spaceContainer.children.find((child) => child.label === "handleGroup");
	if (handleGroup) {
		handleGroup.visible = showHandles;
	}

	// Update group color if it changed (e.g., after group assignment via drag-drop)
	const cachedGroupColor = groupColorCache.get(visual.spaceId);
	if (groupColor !== cachedGroupColor) {
		if (visualContent) {
			const existingIndicator = visualContent.children.find(
				(child) => child.label === "groupIndicator",
			);
			if (existingIndicator) {
				visualContent.removeChild(existingIndicator);
				existingIndicator.destroy();
			}
			renderGroupIndicator(visualContent, layout, groupColor, visual.rotation, visual.spaceId);
			// Above the art, below the selection ring.
			const dot = visualContent.children.find((child) => child.label === "groupIndicator");
			const ringIndex = selectionRing ? visualContent.getChildIndex(selectionRing) : -1;
			if (dot && ringIndex >= 0) visualContent.setChildIndex(dot, ringIndex);
		}
		groupColorCache.set(visual.spaceId, groupColor);
	}

	// CRITICAL: Update eventMode and cursor based on CURRENT admin mode
	// This allows containers created in viewer mode to become interactive in admin mode
	// The node of a bookable object is edited through its object in the builder.
	spaceContainer.eventMode = isEditMode && visual.linkedObjectId ? "none" : "static";
	spaceContainer.cursor = isEditMode ? "grab" : "pointer";

	// Calculate current rotation early - needed for both portrait and label updates
	const currentRotation = override?.rotation ?? visual.rotation;
	const cachedRotation = labelRotationCache.get(visual.spaceId);
	const rotationChanged = cachedRotation !== currentRotation;

	// Check if portrait data has changed - if so, re-render the portrait
	// Also update portrait when rotation changes (avatar counter-rotation depends on it)
	const currentPortraitKey = getPortraitDataKey(portraitData);
	const cachedPortraitKey = portraitDataCache.get(visual.spaceId);

	if (currentPortraitKey !== cachedPortraitKey || rotationChanged || orientationChanged) {
		// Determine what specifically changed using split keys for delta updates
		const currentSplitKeys = getPortraitSplitKeys(portraitData);
		const cachedSplitKeys = portraitSplitKeyCache.get(visual.spaceId);

		const statusChanged = cachedSplitKeys?.statusKey !== currentSplitKeys.statusKey;
		const structureChanged = cachedSplitKeys?.structureKey !== currentSplitKeys.structureKey;
		const avatarChanged = cachedSplitKeys?.avatarKey !== currentSplitKeys.avatarKey;

		// Delta update: status-only change (no rotation, no structure, no avatar, no orientation change)
		// Just update the ring stroke color and default fill color in-place
		if (
			statusChanged &&
			!structureChanged &&
			!avatarChanged &&
			!rotationChanged &&
			!orientationChanged &&
			cachedSplitKeys
		) {
			updatePortraitStatusInPlace(spaceContainer, portraitData);
		} else {
			// Full rebuild needed: structure changed, avatar changed, rotation changed, or orientation changed
			fullPortraitRebuild(spaceContainer, portraitData, mapOrientation, currentRotation);
		}

		// Update caches
		portraitDataCache.set(visual.spaceId, currentPortraitKey);
		portraitSplitKeyCache.set(visual.spaceId, currentSplitKeys);
	}

	// Override portrait ring color when selected + available (green instead of white)
	overridePortraitRingForSelection(spaceContainer, portraitData, isSelected);

	const effectiveLines: string[] = visual.labelLines?.length
		? visual.labelLines
		: visual.label
			? [visual.label]
			: [];

	// Cache key for comparison (join lines with newline)
	const effectiveLabelKey = effectiveLines.join("\n");
	const cachedLabelText = labelTextCache.get(visual.spaceId) ?? "";
	const labelTextChanged = cachedLabelText !== effectiveLabelKey;

	// Effective label nudge: drag-preview override > stored visual.labelOffset > undefined.
	// When undefined, the renderer falls back to the rotation-aware slot default.
	const effectiveLabelOffset =
		labelOffsetPreviewOverrides.get(visual.spaceId) ?? visual.labelOffset;
	const labelOffsetKey = effectiveLabelOffset
		? `${effectiveLabelOffset.dx},${effectiveLabelOffset.dy}`
		: "";
	const cachedLabelOffsetKey = labelOffsetCache.get(visual.spaceId);
	const labelOffsetChanged = cachedLabelOffsetKey !== labelOffsetKey;

	if (rotationChanged || labelTextChanged || orientationChanged || labelOffsetChanged) {
		updateLabelInContainer(
			spaceContainer,
			visual,
			mapOrientation,
			currentRotation,
			effectiveLines,
			effectiveLabelOffset,
		);
		labelRotationCache.set(visual.spaceId, currentRotation);
		labelTextCache.set(visual.spaceId, effectiveLabelKey);
		labelOffsetCache.set(visual.spaceId, labelOffsetKey);
	}
}

/**
 * DELTA UPDATE: Update only the portrait ring stroke color and fill in-place.
 * This avoids destroying and rebuilding the entire portrait when only the availability
 * status changes (e.g., available -> booked -> unavailable).
 *
 * Uses the state-driven config from portrait-states.ts.
 */
function updatePortraitStatusInPlace(
	spaceContainer: SpaceContainer,
	portraitData: SpacePortraitData,
): void {
	// Portrait elements live in portraitContainer (sibling of visualContent)
	const portraitContainer = spaceContainer.children.find(
		(child) => child.label === "portraitContainer",
	) as PIXI.Container | undefined;

	if (!portraitContainer) return;

	const layout = spaceContainer._layout;
	if (!layout) return;

	// Portrait is centered at (0,0) within portraitContainer, at its fixed size.
	const cx = 0;
	const cy = 0;
	const radius = layout.portrait.rx;

	// Resolve state to get config
	const state = resolvePortraitState(portraitData);
	const config = DESK_PORTRAIT_STATES[state];

	// All portrait-related child labels
	const PORTRAIT_LABELS = [
		"portraitRing",
		"portraitFill",
		"portraitPlaceholder",
		"portraitAvatar",
		"avatarContainer",
		"groupIconBackground",
		"portraitGroupIcon",
		"portraitGlyph",
	];

	// When portrait should be hidden (e.g. unavailable), hide all children and return
	if (!config.visible) {
		for (const child of portraitContainer.children) {
			if (child.label && PORTRAIT_LABELS.includes(child.label)) {
				child.visible = false;
			}
		}
		return;
	}

	// Re-show portrait children that may have been hidden by a previous unavailable state
	for (const child of portraitContainer.children) {
		if (child.label && PORTRAIT_LABELS.includes(child.label)) {
			child.visible = true;
		}
	}

	/** Stroke width for portrait ring (must match portrait-renderer.ts) */
	const PORTRAIT_STROKE_WIDTH = 4;
	/** Inset for fills to prevent bleeding over stroke */
	const FILL_INSET = PORTRAIT_STROKE_WIDTH / 2;

	// Update ring stroke color by finding the labeled child
	const ring = portraitContainer.children.find((child) => child.label === "portraitRing") as
		| PIXI.Graphics
		| undefined;

	if (ring) {
		ring.clear();
		if (config.stroke.dashed) {
			// Redraw dashed circle
			const count = config.stroke.dashCount ?? 12;
			const dashAngle = (Math.PI * 2) / (count * 2);
			for (let i = 0; i < count; i++) {
				const start = i * dashAngle * 2;
				const end = start + dashAngle;
				ring.moveTo(cx + radius * Math.cos(start), cy + radius * Math.sin(start));
				ring.arc(cx, cy, radius, start, end);
				ring.stroke({
					color: config.stroke.color,
					width: config.stroke.width,
				});
			}
		} else {
			ring.circle(cx, cy, radius);
			ring.stroke({
				color: config.stroke.color,
				width: PORTRAIT_STROKE_WIDTH,
			});
		}
	}

	// Update solid fill if present (only exists when fill.type === "solid")
	const fill = portraitContainer.children.find((child) => child.label === "portraitFill") as
		| PIXI.Graphics
		| undefined;

	if (fill && config.fill.type === "solid") {
		const fillRadius = radius - FILL_INSET;
		fill.clear();
		fill.circle(cx, cy, fillRadius);
		fill.fill({
			color: config.fill.color ?? 0xffffff,
			alpha: config.fill.opacity ?? 1,
		});
	}

	// Glyph (the available-seat "+"): recreate/remove on status deltas so an
	// avail→booked→avail flip never strands or drops it.
	const existingGlyph = portraitContainer.children.find((child) => child.label === "portraitGlyph");
	if (existingGlyph) {
		portraitContainer.removeChild(existingGlyph);
		existingGlyph.destroy();
	}
	const glyph = resolvePortraitGlyph(portraitData, state);
	if (glyph) {
		renderPortraitGlyph(
			portraitContainer,
			cx,
			cy,
			radius,
			glyph,
			(portraitContainer as PortraitHost)._glyphRotation ?? 0,
		);
	}
}

/**
 * Override portrait ring color based on selection state.
 * When an available (empty) desk is selected, the dashed white ring turns green
 * to give visual feedback. Reverts to config color when deselected.
 */
function overridePortraitRingForSelection(
	spaceContainer: SpaceContainer,
	portraitData: SpacePortraitData,
	isSelected: boolean,
): void {
	const state = resolvePortraitState(portraitData);
	// Only override for the "available" state (dashed white ring on empty desks)
	if (state !== "available") return;

	const portraitContainer = spaceContainer.children.find(
		(child) => child.label === "portraitContainer",
	) as PIXI.Container | undefined;
	if (!portraitContainer) return;

	const layout = spaceContainer._layout;
	if (!layout) return;

	const ring = portraitContainer.children.find((child) => child.label === "portraitRing") as
		| PIXI.Graphics
		| undefined;
	if (!ring) return;

	const config = DESK_PORTRAIT_STATES.available;
	const targetColor = isSelected ? 0x5c9069 : config.stroke.color; // sage when selected, state green when not

	// Avoid unnecessary redraws — check cached override color
	const cachedOverride = (ring as PIXI.Graphics & { _selectionOverrideColor?: number })
		._selectionOverrideColor;
	if (cachedOverride === targetColor) return;

	// Portrait is centered at (0,0) within portraitContainer, at its fixed size.
	const cx = 0;
	const cy = 0;
	const radius = layout.portrait.rx;

	// Redraw matching the state's ring style (the available ring is SOLID now
	// — the old code re-emitted dashes here, which would paint dashes over
	// the solid "+"-seat ring).
	ring.clear();
	if (config.stroke.dashed) {
		const count = config.stroke.dashCount ?? 12;
		const dashAngle = (Math.PI * 2) / (count * 2);
		for (let i = 0; i < count; i++) {
			const start = i * dashAngle * 2;
			const end = start + dashAngle;
			ring.moveTo(cx + radius * Math.cos(start), cy + radius * Math.sin(start));
			ring.arc(cx, cy, radius, start, end);
			ring.stroke({ color: targetColor, width: config.stroke.width });
		}
	} else {
		ring.circle(cx, cy, radius);
		ring.stroke({ color: targetColor, width: config.stroke.width });
	}
	(ring as PIXI.Graphics & { _selectionOverrideColor?: number })._selectionOverrideColor =
		targetColor;
}

/**
 * FULL REBUILD: Remove all portrait elements and re-render from scratch.
 * Used when portrait structure changes (owner swap, reservation type change, rotation).
 * This is the original updatePortraitInContainer behavior.
 */
function fullPortraitRebuild(
	spaceContainer: SpaceContainer,
	portraitData: SpacePortraitData,
	mapOrientation: number,
	rotation: number,
): void {
	// Portrait elements live in portraitContainer (sibling of visualContent)
	const portraitContainer = spaceContainer.children.find(
		(child) => child.label === "portraitContainer",
	) as PIXI.Container | undefined;

	if (!portraitContainer) return;

	const layout = spaceContainer._layout;
	if (!layout) return;

	// Remove old portrait elements from portraitContainer
	const elementsToRemove: PIXI.Container[] = [];
	for (const child of portraitContainer.children) {
		if (
			child.label === "portraitRing" ||
			child.label === "portraitPlaceholder" ||
			child.label === "portraitFill" ||
			child.label === "portraitAvatar" ||
			child.label === "avatarContainer" ||
			child.label === "groupIconBackground" ||
			child.label === "portraitGroupIcon" ||
			child.label === "portraitGlyph"
		) {
			elementsToRemove.push(child as PIXI.Container);
		}
	}

	// Also check for mask elements that were added for avatars
	for (const child of portraitContainer.children) {
		if (child instanceof PIXI.Graphics && !child.label) {
			elementsToRemove.push(child);
		}
	}

	for (const el of elementsToRemove) {
		portraitContainer.removeChild(el);
		el.destroy({ children: true });
	}

	portraitContainer.position.set(layout.seat.x, layout.seat.y);

	// Counter-rotate avatar to keep it upright when desk is rotated (use passed rotation, not visual.rotation)
	const portraitCounterRotation = -(rotation + mapOrientation);

	const offsets = getPortraitCenteringOffsets(layout);
	renderPortrait(
		portraitContainer,
		layout,
		portraitData,
		offsets.offsetX,
		offsets.offsetY,
		portraitCounterRotation,
	);
}

/**
 * Update the label position in an existing container when rotation or text changes
 * Recalculates label position and counter-rotation based on new rotation
 * Also updates the label text if it has changed
 * @param rotation - The actual rotation to use (override or visual.rotation)
 * @param effectiveLines - The label lines to display (may be preview override)
 */
function updateLabelInContainer(
	spaceContainer: SpaceContainer,
	visual: SpaceVisualInstance,
	mapOrientation: number,
	rotation: number,
	effectiveLines?: string[],
	labelOffset?: { dx: number; dy: number },
): void {
	const layout = spaceContainer._layout;
	if (!layout) return;

	// Get the lines to render
	const labelLines = effectiveLines?.length
		? effectiveLines
		: visual.labelLines?.length
			? visual.labelLines
			: visual.label
				? [visual.label]
				: [];

	const existingLabelContainer = spaceContainer.children.find(
		(child) => child.label === "labelContainer",
	) as PIXI.Container | undefined;

	// If no lines to render, hide existing and return
	if (labelLines.length === 0) {
		if (existingLabelContainer) {
			existingLabelContainer.visible = false;
		}
		return;
	}

	// Recalculate label position for the new rotation (rotation-aware default slot).
	const labelPos = getLabelPositionForRotation(layout, rotation, mapOrientation, labelLines);

	const scaledFontSize = labelPos.fontSize;
	const LINE_HEIGHT = scaledFontSize * 1.2;

	const { x: labelX, y: labelY } = spaceLabelPosition(
		layout,
		labelPos,
		spaceContainer.rotation,
		labelOffset,
	);

	if (existingLabelContainer) {
		// Update existing label container
		existingLabelContainer.visible = labelPos.visible;
		existingLabelContainer.position.set(labelX, labelY);
		existingLabelContainer.rotation = (labelPos.counterRotation * Math.PI) / 180;

		// Wipe text-only children — preserve named Graphics (hover/selection rings)
		// so the parent rendering loop's visibility toggle survives this update.
		const textChildren = existingLabelContainer.children.filter((c) => c instanceof PIXI.Text);
		for (const child of textChildren) {
			existingLabelContainer.removeChild(child);
			child.destroy();
		}

		// Add new text lines using 4× oversampling for crisp rendering
		const totalHeight = labelLines.length * LINE_HEIGHT;
		const startY = -(totalHeight / 2) + LINE_HEIGHT / 2;

		for (let i = 0; i < labelLines.length; i++) {
			const lineText = new PIXI.Text({
				text: labelLines[i],
				style: {
					fontFamily: "Nunito, DM Sans, Inter, sans-serif",
					fontSize: scaledFontSize * 4,
					fill: 0x4a4843,
					fontWeight: "700",
					align: "center",
					letterSpacing: 0.5,
				},
			});
			lineText.resolution = 2;
			lineText.anchor.set(
				labelPos.textAnchor === "middle" ? 0.5 : labelPos.textAnchor === "end" ? 1 : 0,
				0.5,
			);
			lineText.scale.set(0.25);
			lineText.position.y = startY + i * LINE_HEIGHT;
			lineText.eventMode = "none";
			existingLabelContainer.addChild(lineText);
		}

		// Redraw the rings to match the new text bounds + anchor.
		const widestLineEstimate = Math.max(
			0,
			...labelLines.map((line) => line.length * scaledFontSize * 0.6),
		);
		const RING_PADDING_X = Math.max(scaledFontSize * 0.5, 3);
		const RING_PADDING_Y = Math.max(scaledFontSize * 0.3, 2);
		const anchorX = labelPos.textAnchor === "middle" ? 0.5 : labelPos.textAnchor === "end" ? 1 : 0;
		const ringX = -widestLineEstimate * anchorX - RING_PADDING_X;
		const ringY = -totalHeight / 2 - RING_PADDING_Y;
		const ringW = widestLineEstimate + RING_PADDING_X * 2;
		const ringH = totalHeight + RING_PADDING_Y * 2;
		const ringRadius = Math.max(2, ringH * 0.25);
		const hoverRing = existingLabelContainer.children.find((c) => c.label === "labelHoverRing") as
			| PIXI.Graphics
			| undefined;
		const selectionRing = existingLabelContainer.children.find(
			(c) => c.label === "labelSelectionRing",
		) as PIXI.Graphics | undefined;
		if (hoverRing) {
			hoverRing.clear();
			hoverRing.roundRect(ringX, ringY, ringW, ringH, ringRadius);
			hoverRing.stroke({ color: 0x5c9069, width: 1, alpha: 0.6 });
		}
		if (selectionRing) {
			selectionRing.clear();
			selectionRing.roundRect(ringX, ringY, ringW, ringH, ringRadius);
			selectionRing.stroke({ color: 0x5c9069, width: 2 });
		}
		// Re-fit the background pill to the new text bounds. The pill MUST
		// always flex with the label — when the user retypes the label longer
		// or shorter, the gray rounded-rect grows/shrinks with it.
		const labelBackground = existingLabelContainer.children.find(
			(c) => c.label === "labelBackground",
		) as PIXI.Graphics | undefined;
		if (labelBackground) {
			labelBackground.clear();
			labelBackground.roundRect(ringX, ringY, ringW, ringH, ringRadius);
			labelBackground.fill({ color: 0xe8e5dd });
		}
		// Keep hit area in sync with new text bounds.
		existingLabelContainer.hitArea = new PIXI.Rectangle(ringX, ringY, ringW, ringH);
	}
}
