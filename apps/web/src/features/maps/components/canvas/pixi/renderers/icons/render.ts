/**
 * Main rendering orchestration for icons
 * renderIcons entry point and updateIconContainer
 */

import { useAdminCanvasStore } from "@/features/maps/store/admin-canvas-store";
import { useSelectionStore } from "@/features/maps/store/selection-store";
import type { IconTemplate } from "@/lib/api";
import type * as PIXI from "pixi.js";
import type { IconInstance, MapOrientation } from "../../../../../types";
import { isDragInProgress, isEntityDragging } from "../../drag-manager";
import { animateHoverScale, popIn } from "../../utils/entity-animations";
import { spawnPoof } from "../../utils/poof";
import { getTextLabelHandle } from "../../utils/text-label";
import { entitySize, isResizing } from "../../entity-size";
import { type ResizableContainer, entityBuildKey } from "../../utils/entity-resize";
import {
	createIconVisual,
	drawIconRing,
	iconLabelStyle,
	iconLabelStyleKey,
	iconCounterRotation,
	positionIconLabel,
} from "./create";
import { containerCache, iconLabelOffsetPreviewOverrides, positionOverrides } from "./state";

/**
 * Render all icons as PixiJS containers with sprites
 * Uses caching to reuse existing containers for smooth updates
 */
export function renderIcons(
	container: PIXI.Container,
	icons: IconInstance[],
	templates: Map<string, IconTemplate>,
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
	mapOrientation: MapOrientation = 0,
): void {
	const currentIds = new Set(icons.map((i) => i.id));
	const existingIds = new Set(containerCache.keys());

	// Remove containers for icons that no longer exist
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

	// Pop-in is for user placements, not bulk loads — see the twin comment in
	// ../objects/render.ts for the gating rationale.
	const allowPop =
		containerCache.size > 0 || useAdminCanvasStore.getState().pendingTemplate !== null;

	// Update or create containers for each icon
	for (const icon of icons) {
		const template = templates.get(icon.templateId);
		if (!template) continue;

		// Check both single-select (backwards compat) and multi-select arrays
		const isSelected = selectedVisualIds.includes(icon.id) || icon.id === selectedVisualId;
		const isHovered = icon.id === hoveredVisualId;
		let existingContainer = containerCache.get(icon.id);
		let isRebuild = false;

		// Template, tint and size are built into the container, so a change
		// to any of them recreates it. A handle drag previews its size in
		// place and is rebuilt once it ends.
		const size = entitySize(icon.id, icon, template);
		const buildKey = entityBuildKey([icon.templateId, icon.color, size.width, size.height]);
		if (
			existingContainer &&
			!isResizing(icon.id) &&
			!isEntityDragging(icon.id) &&
			(existingContainer as PIXI.Container & { _buildKey?: string })._buildKey !== buildKey
		) {
			container.removeChild(existingContainer);
			existingContainer.destroy({ children: true });
			containerCache.delete(icon.id);
			existingContainer = undefined;
			isRebuild = true;
		}

		if (existingContainer) {
			// REUSE existing container - just update position and selection state
			updateIconContainer(
				existingContainer,
				icon,
				isSelected,
				isHovered,
				isEditMode,
				mapOrientation,
			);
		} else {
			// Create new container only for new icons
			const iconContainer = createIconVisual(
				icon,
				template,
				isSelected,
				isHovered,
				onSelect,
				onHover,
				isEditMode,
				onPositionChange,
				mapOrientation,
			);
			iconContainer.label = `icon_${icon.id}`;
			container.addChild(iconContainer);
			containerCache.set(icon.id, iconContainer);
			(iconContainer as PIXI.Container & { _lastHovered?: boolean })._lastHovered = isHovered;
			(iconContainer as PIXI.Container & { _buildKey?: string })._buildKey = buildKey;

			// Placement pop for newly placed icons (overshoot scale-in + dust)
			// — but not for rebuilds, which happen in place.
			if (allowPop && !isRebuild) {
				popIn(iconContainer);
				spawnPoof(
					iconContainer.position.x,
					iconContainer.position.y,
					Math.max(size.width, size.height),
				);
			}
		}
	}
}

/**
 * Update an existing icon container without recreating it
 */
function updateIconContainer(
	iconContainer: ResizableContainer,
	icon: IconInstance,
	isSelected: boolean,
	isHovered: boolean,
	isEditMode: boolean,
	mapOrientation: MapOrientation,
): void {
	// Check for position override (dragged but not yet saved). Skip entirely
	// while this icon is part of an in-flight drag — no override exists until
	// pointerup, and a mid-drag re-render would snap it back (see spaces).
	if (!isEntityDragging(icon.id)) {
		const override = positionOverrides.get(icon.id);
		if (override) {
			iconContainer.position.set(override.x, override.y);
		} else {
			iconContainer.position.set(icon.x, icon.y);
		}
	}
	iconContainer.rotation = iconCounterRotation(mapOrientation);

	// Find and update selection highlight
	const highlightRing = iconContainer.children.find((child) => child.label === "highlightRing") as
		| PIXI.Graphics
		| undefined;

	const shouldShowHighlight = isSelected || isHovered;

	const size = iconContainer._size ?? { width: 0, height: 0 };

	// Hover lift: gentle scale tween on hover change. Skip while dragging —
	// the drag lift owns container.scale (see the twin logic in
	// ../objects/render.ts).
	const hoverState = iconContainer as PIXI.Container & {
		_lastHovered?: boolean;
		_dragLift?: boolean;
		_labelDrag?: boolean;
	};
	if (isHovered !== (hoverState._lastHovered ?? false)) {
		hoverState._lastHovered = isHovered;
		if (!hoverState._dragLift && !hoverState._labelDrag && !isDragInProgress()) {
			animateHoverScale(iconContainer, isHovered);
		}
	}

	// Label drill-in: keep the icon outlined but in AMBER — "still selected,
	// but the label is the primary selection".
	const iconLabelDrilled = (() => {
		const sel = useSelectionStore.getState().selection;
		return sel.type === "entityLabel" && sel.parentKind === "icon" && sel.id === icon.id;
	})();

	if (shouldShowHighlight || iconLabelDrilled) {
		if (highlightRing) {
			drawIconRing(highlightRing, size, iconLabelDrilled ? 0xdaa14a : 0x5c9069);
			highlightRing.alpha = isHovered && !isSelected && !iconLabelDrilled ? 0.7 : 1;
			highlightRing.visible = true;
		}
	} else if (highlightRing) {
		highlightRing.visible = false;
	}

	if (iconContainer._resizeHandle) {
		iconContainer._resizeHandle.handle.visible = isSelected && isEditMode;
	}

	// ── Name label sync (visibility, text, position, ring, inertness) ──
	const labelContainer = iconContainer.children.find((c) => c.label === "labelContainer") as
		| PIXI.Container
		| undefined;
	if (labelContainer) {
		const handle = getTextLabelHandle(labelContainer);
		labelContainer.visible = icon.showLabel !== false;

		// Rename / restyle (panel or inline editor) → re-lay text + rings.
		const nameState = iconContainer as PIXI.Container & { _lastLabelStyleKey?: string };
		const styleKey = iconLabelStyleKey(icon, size.height);
		if (handle && nameState._lastLabelStyleKey !== styleKey) {
			nameState._lastLabelStyleKey = styleKey;
			handle.setText(iconLabelStyle(icon, size.height));
		}
		if (handle) {
			// Background pill toggles live (persisted per-layout).
			handle.setBackground(icon.labelHasBackground ?? false);
		}

		// Position: drag preview ?? persisted layout offset ?? default slot.
		positionIconLabel(
			labelContainer,
			size.height,
			iconLabelOffsetPreviewOverrides.get(icon.id) ?? icon.labelOffset,
		);

		// Drill-in selection ring.
		const sel = useSelectionStore.getState().selection;
		handle?.setSelected(
			sel.type === "entityLabel" && sel.parentKind === "icon" && sel.id === icon.id,
		);

		// Viewer-mode inertness — containers are cached across the
		// viewer/editor toggle, so eventMode must be re-synced every render.
		labelContainer.eventMode = isEditMode ? "static" : "none";
	}

	iconContainer.eventMode = "static";
	iconContainer.cursor = isEditMode ? "grab" : "pointer";
}
