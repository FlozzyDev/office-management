/**
 * createIconVisual + createIconGhost
 * Icon container creation with interaction handlers
 */

import { useAdminCanvasStore } from "@/features/maps/store/admin-canvas-store";
import { useSelectionStore } from "@/features/maps/store/selection-store";
import type { IconTemplate } from "@/lib/api";
import { getSvgNativeSize } from "@/lib/svg-utils";
import {
	applyIconTint,
	iconLabelFontSize,
	iconLabelGap,
	iconLabelHalo,
	resolveFootprint,
} from "@app/map-core";
import * as PIXI from "pixi.js";
import type { DuplicateEntityData, IconInstance, MapOrientation } from "../../../../../types";
import { isDragInProgress, startDrag } from "../../drag-manager";
import { entitySize } from "../../entity-size";
import {
	type ResizableContainer,
	createEntityResizeHandle,
	fitArtToSize,
} from "../../utils/entity-resize";
import { cancelScaleAnimation } from "../../utils/entity-animations";
import { type CloneEntry, startMultiClone } from "../../utils/multi-clone";
import { buildTextLabel, getTextLabelHandle } from "../../utils/text-label";
import { scheduleEntityShadowUpdate } from "../entity-shadows";
import {
	adminState,
	containerCache,
	fireIconLabelOffsetChange,
	iconLabelOffsetPreviewOverrides,
	positionOverrides,
	setIconLabelOffsetPreview,
} from "./state";
import { createPlaceholder, getCachedTexture, loadTextureAsync } from "./textures";

type Size = { width: number; height: number };

/** Selection / hover ring around an icon drawn at `size`. */
export function drawIconRing(ring: PIXI.Graphics, size: Size, color = 0x5c9069): void {
	ring.clear();
	ring.roundRect(-size.width / 2 - 4, -size.height / 2 - 4, size.width + 8, size.height + 8, 4);
	ring.stroke({ color, width: 2 });
}

/** Live resize preview: art, ring and the label's default slot follow `size`. */
function applyIconSize(container: ResizableContainer, size: Size): void {
	fitArtToSize(
		container.children.find((c) => c.label === "visualContent") as PIXI.Container | undefined,
		size,
	);
	const ring = container.children.find((c) => c.label === "highlightRing") as
		| PIXI.Graphics
		| undefined;
	if (ring) drawIconRing(ring, size);
	const icon = (container as ResizableContainer & { _icon?: IconInstance })._icon;
	const label = container.children.find((c) => c.label === "labelContainer") as
		| PIXI.Container
		| undefined;
	if (icon && label && !(iconLabelOffsetPreviewOverrides.get(icon.id) ?? icon.labelOffset)) {
		label.position.set(0, defaultIconLabelY(label, size.height));
	}
}

function defaultIconLabelY(labelContainer: PIXI.Container, iconH: number): number {
	const labelH = getTextLabelHandle(labelContainer)?.bounds.height ?? 0;
	return iconH / 2 + labelH / 2 + iconLabelGap(iconH);
}

/** Shared style mapping: IconInstance → text-label util style. Multi-line
 *  via "\n" in the name (Shift+Enter in the inline editor / panel textarea);
 *  wrap, size, and pill settings come from the icon's layout position. */
export function iconLabelStyle(
	icon: IconInstance,
	iconSize: number,
): import("../../utils/text-label").TextLabelStyle {
	const fontSize = icon.labelFontSize ?? iconLabelFontSize(iconSize);
	return {
		lines: icon.name.split("\n"),
		fontSize,
		halo: iconLabelHalo(fontSize),
		hasBackground: icon.labelHasBackground ?? false,
		backgroundColor: icon.labelBackgroundColor,
		wrapWidth: icon.labelMaxWidth,
		boundsMode: "measure",
	};
}

/** Change-detection key for the icon label's rendered style. */
export function iconLabelStyleKey(icon: IconInstance, iconSize: number): string {
	return [
		icon.name,
		icon.labelFontSize ?? iconLabelFontSize(iconSize),
		icon.labelHasBackground ?? "",
		icon.labelBackgroundColor ?? "",
		icon.labelMaxWidth ?? "",
	].join("|");
}

/**
 * An icon is a sign, not furniture: the whole container (art and name label)
 * turns against the map orientation, so it reads upright on screen and its
 * label stays under it.
 */
export function iconCounterRotation(mapOrientation: MapOrientation): number {
	return -((mapOrientation * Math.PI) / 180);
}

/**
 * Position an icon's name label: explicit per-layout offset when present,
 * else the default slot centered under the icon.
 */
export function positionIconLabel(
	labelContainer: PIXI.Container,
	iconH: number,
	offset: { dx: number; dy: number } | undefined,
): void {
	if (offset) {
		labelContainer.position.set(offset.dx, offset.dy);
	} else {
		labelContainer.position.set(0, defaultIconLabelY(labelContainer, iconH));
	}
}

/**
 * Position override written on drop: the pixel center the drag manager
 * resolved (already guide-snapped when snap is on).
 */
function makeIconDropOverride(position: { x: number; y: number }): { x: number; y: number } {
	return { x: position.x, y: position.y };
}

/**
 * Create a semi-transparent ghost for duplicate dragging
 * The ghost represents the entity being duplicated while dragging
 */
export function createIconGhost(
	icon: IconInstance,
	size: Size,
	parent: PIXI.Container,
): PIXI.Container {
	const ghost = new PIXI.Container();
	ghost.position.set(icon.x, icon.y);
	ghost.alpha = 0.6;
	ghost.label = `ghost_icon_${icon.id}`;

	const { width: w, height: h } = size;

	// Add placeholder rect to represent the icon
	const rect = new PIXI.Graphics();
	rect.roundRect(-w / 2, -h / 2, w, h, 4);
	rect.fill({ color: 0x8b5cf6, alpha: 0.3 });
	rect.stroke({ color: 0x8b5cf6, width: 2 });
	ghost.addChild(rect);

	parent.addChild(ghost);
	return ghost;
}

/**
 * Create a single icon visual container
 */
export function createIconVisual(
	icon: IconInstance,
	template: IconTemplate,
	isSelected: boolean,
	isHovered: boolean,
	onSelect: (poiId: string, addToSelection?: boolean) => void,
	onHover: (poiId: string | null) => void,
	isEditMode = false,
	_onPositionChange?: (
		resourceId: string,
		position: { x: number; y: number; rotation?: number },
	) => void,
	_mapOrientation: MapOrientation = 0,
): PIXI.Container {
	const iconContainer: ResizableContainer = new PIXI.Container();
	iconContainer.position.set(icon.x, icon.y);
	iconContainer.rotation = iconCounterRotation(_mapOrientation);
	// Stash visual + template for multi-select alt-drag sibling lookup.
	(iconContainer as PIXI.Container & { _icon?: IconInstance })._icon = icon;
	(iconContainer as PIXI.Container & { _template?: IconTemplate })._template = template;

	// Drag handler - uses centralized drag manager for smooth window-level tracking
	// This allows continuous dragging even when cursor leaves the object's hit area
	iconContainer.on("pointerdown", (e: PIXI.FederatedPointerEvent) => {
		if (adminState.isEditMode && useAdminCanvasStore.getState().layerLocked.icons) return;
		const isCtrlHeld = e.ctrlKey || e.metaKey;
		const isAltHeld = e.altKey;

		if (adminState.isEditMode) {
			// In admin mode: initiate drag via centralized manager
			e.stopPropagation();

			// ALT+DRAG: Duplicate the entity (single or multi-select group).
			if (isAltHeld && adminState.onDuplicate) {
				const parent = iconContainer.parent;
				if (!parent) return;

				// Live source data for an icon container: an unsaved resize
				// clones at the resized dimensions.
				const buildIconSource = (
					iconInst: IconInstance,
					container: ResizableContainer,
				): { sourceData: DuplicateEntityData; size: Size } => {
					const liveSize = container._size ?? size;
					return {
						sourceData: {
							templateId: iconInst.templateId,
							width: liveSize.width,
							height: liveSize.height,
							color: iconInst.color,
						},
						size: liveSize,
					};
				};

				const anchorBuilt = buildIconSource(icon, iconContainer);

				// Multi-select group clone — only when current selection is
				// >1 entities of type "icon" and includes this icon.
				const sel = useSelectionStore.getState().selection;
				const onDupBatch = adminState.onDuplicateBatch;
				const isGroupClone =
					onDupBatch &&
					sel.type === "entities" &&
					sel.itemType === "icon" &&
					sel.ids.length > 1 &&
					sel.ids.includes(icon.id);

				if (isGroupClone && onDupBatch) {
					const entries: CloneEntry[] = [];
					// Anchor — ghost positioned at (0, 0) in the group.
					entries.push({
						ghost: createIconGhost({ ...icon, x: 0, y: 0 }, anchorBuilt.size, parent),
						sourceData: anchorBuilt.sourceData,
						offsetX: 0,
						offsetY: 0,
						rotation: iconContainer.rotation,
						footprintW: anchorBuilt.size.width,
						footprintH: anchorBuilt.size.height,
					});
					// Siblings.
					for (const sibId of sel.ids) {
						if (sibId === icon.id) continue;
						const sibContainer = containerCache.get(sibId) as ResizableContainer | undefined;
						if (!sibContainer) continue;
						const sibIcon = (sibContainer as PIXI.Container & { _icon?: IconInstance })._icon;
						if (!sibIcon) continue;
						const built = buildIconSource(sibIcon, sibContainer);
						entries.push({
							ghost: createIconGhost({ ...sibIcon, x: 0, y: 0 }, built.size, parent),
							sourceData: built.sourceData,
							offsetX: sibContainer.position.x - iconContainer.position.x,
							offsetY: sibContainer.position.y - iconContainer.position.y,
							rotation: sibContainer.rotation,
							footprintW: built.size.width,
							footprintH: built.size.height,
						});
					}

					startMultiClone({
						type: "icon",
						anchorId: icon.id,
						anchorWorldX: iconContainer.position.x,
						anchorWorldY: iconContainer.position.y,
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
				const ghostIcon = {
					...icon,
					x: iconContainer.position.x,
					y: iconContainer.position.y,
				};
				const ghost = createIconGhost(ghostIcon, anchorBuilt.size, parent);
				ghost.rotation = iconContainer.rotation;

				startDrag({
					id: `duplicate_${icon.id}_${Date.now()}`,
					type: "icon",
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
						await adminState.onDuplicate?.("icon", anchorBuilt.sourceData, position);
					},
				});
				return;
			}

			// Check if this item is part of multi-selection
			const isInMultiSelect =
				adminState.selectedIconIds.length > 1 && adminState.selectedIconIds.includes(icon.id);

			if (isInMultiSelect && !isCtrlHeld) {
				// Dragging an item that's part of multi-selection: group drag
				// Collect all selected container positions for group drag
				const groupItems: Array<{
					id: string;
					container: PIXI.Container;
					startX: number;
					startY: number;
				}> = [];

				for (const selectedId of adminState.selectedIconIds) {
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

				const { width: iGW, height: iGH } = iconContainer._size ?? size;
				startDrag({
					id: icon.id,
					type: "icon",
					container: iconContainer,
					mouseX: e.globalX,
					mouseY: e.globalY,
					onSelectCallback: () => {}, // Don't change selection during group drag
					onDragComplete: (position) => {
						// Store override for the dragged item
						positionOverrides.set(icon.id, makeIconDropOverride(position));
					},
					// Pass group items for group drag
					groupItems,
					onGroupDragComplete: (positions) => {
						// Store overrides for all group items
						for (const pos of positions) {
							positionOverrides.set(pos.id, makeIconDropOverride(pos));
						}
						// Notify parent of group position change
						adminState.onGroupPositionChange?.(positions);
					},
					liftEffect: { footprintW: iGW, footprintH: iGH },
				});
			} else {
				// Single item drag or Ctrl+click to add/remove from selection
				const { width: iconW, height: iconH } = iconContainer._size ?? size;
				startDrag({
					id: icon.id,
					type: "icon",
					container: iconContainer,
					mouseX: e.globalX,
					mouseY: e.globalY,
					onSelectCallback: () => {
						onSelect(icon.id, isCtrlHeld);
					},
					onDragComplete: (position) => {
						// Store override so render loop doesn't snap it back
						positionOverrides.set(icon.id, makeIconDropOverride(position));
					},
					liftEffect: { footprintW: iconW, footprintH: iconH },
				});
			}
		} else {
			onSelect(icon.id);
		}
	});

	// Drawn size: an unsaved resize, else the stored size, else the template's.
	const size = entitySize(icon.id, icon, template);
	const { width: w, height: h } = size;
	iconContainer._size = size;
	iconContainer._templateSize = resolveFootprint(undefined, template);

	const nativeSize = template.svg_data ? getSvgNativeSize(template.svg_data) : null;

	// Create a container for the visual content
	const visualContent = new PIXI.Container();
	visualContent.label = "visualContent";
	iconContainer.addChild(visualContent);

	// Cache key: per template AND per tint — differently-colored instances
	// of the same icon template need separate textures.
	const cacheKey = `icon_${template._id}_${icon.color ?? "base"}`;
	const cachedTexture = getCachedTexture(cacheKey);

	if (cachedTexture) {
		// Use cached texture immediately
		const sprite = new PIXI.Sprite(cachedTexture);
		sprite.anchor.set(0.5);
		visualContent.addChild(sprite);
		fitArtToSize(visualContent, size);
	} else if (template.svg_data) {
		// Create placeholder while loading
		const placeholder = createPlaceholder(w, h, 0x8b5cf6); // purple
		visualContent.addChild(placeholder);

		// Load texture asynchronously (tint injected into the SVG string —
		// no-op when the icon has no color, i.e. the authored grey base)
		loadTextureAsync(applyIconTint(template.svg_data, icon.color), cacheKey, nativeSize)
			.then((texture) => {
				if (iconContainer.parent) {
					visualContent.removeChildren();
					const sprite = new PIXI.Sprite(texture);
					sprite.anchor.set(0.5);
					visualContent.addChild(sprite);
					// The live size: a resize drag may be running while the art loads.
					fitArtToSize(visualContent, iconContainer._size ?? size);
					// Art just arrived — bake/attach its silhouette shadow.
					scheduleEntityShadowUpdate();
				}
			})
			.catch(() => {
				// Keep placeholder on error
			});
	}
	// If no svg_data, skip visual entirely

	// Selection/hover highlight - always create but show/hide based on state
	const highlightRing = new PIXI.Graphics();
	highlightRing.label = "highlightRing";
	drawIconRing(highlightRing, size);
	highlightRing.alpha = isHovered && !isSelected ? 0.7 : 1;
	highlightRing.eventMode = "none";
	highlightRing.visible = isSelected || isHovered;
	iconContainer.addChild(highlightRing);

	// ── Name label (shared text-label visual) ───────────────────────────
	// Rendered under the icon; interaction mirrors space desk labels:
	// parent-selected → click promotes to entityLabel drill-in → drag moves a
	// per-layout offset. Persistence: offset drains into Layout.positions on
	// edit-mode save; visibility comes from FloorIcon.show_label.
	if (icon.name) {
		const labelHandle = buildTextLabel(iconLabelStyle(icon, h));
		const labelContainer = labelHandle.container;
		positionIconLabel(
			labelContainer,
			h,
			iconLabelOffsetPreviewOverrides.get(icon.id) ?? icon.labelOffset,
		);
		labelContainer.visible = icon.showLabel !== false;
		iconContainer.addChild(labelContainer);

		// Interactivity is EDIT-MODE ONLY, checked at runtime (containers are
		// cached across the viewer/editor toggle — eventMode is re-synced per
		// render by updateIconContainer so labels stay inert in viewer mode).
		labelContainer.eventMode = adminState.isEditMode ? "static" : "none";

		const labelInteractionAllowed = (): boolean =>
			adminState.isEditMode && !useAdminCanvasStore.getState().layerLocked.icons;

		const isParentIconSelected = (): boolean => {
			const sel = useSelectionStore.getState().selection;
			if (sel.type === "entityLabel") return sel.parentKind === "icon" && sel.id === icon.id;
			return sel.type === "entities" && sel.itemType === "icon" && sel.ids.includes(icon.id);
		};
		const isIconLabelSelected = (): boolean => {
			const sel = useSelectionStore.getState().selection;
			return sel.type === "entityLabel" && sel.parentKind === "icon" && sel.id === icon.id;
		};

		labelContainer.on("pointerover", () => {
			if (!labelInteractionAllowed()) return;
			if (!isParentIconSelected() || isIconLabelSelected()) return;
			labelHandle.setHover(true);
			labelContainer.cursor = "pointer";
		});
		labelContainer.on("pointerout", () => {
			labelHandle.setHover(false);
			labelContainer.cursor = "default";
		});

		labelContainer.on("pointerdown", (event) => {
			if (!labelInteractionAllowed()) return;

			// Parent icon not selected → bubble so the icon gets selected first.
			if (!isParentIconSelected()) return;

			// Parent icon selected but label isn't → claim the click, drill in.
			if (!isIconLabelSelected()) {
				event.stopPropagation();
				labelHandle.setHover(false);
				useSelectionStore.getState().selectEntityLabel("icon", icon.id);
				return;
			}

			// Label already selected → drag the offset. stopPropagation is
			// CRITICAL so the icon's own startDrag never sees this gesture.
			event.stopPropagation();
			if (isDragInProgress()) return;

			const nativeTarget = event.nativeEvent?.target as HTMLElement | null;
			const canvasEl = nativeTarget?.closest("canvas") ?? document.querySelector("canvas");
			if (!canvasEl) return;
			const canvasRect = canvasEl.getBoundingClientRect();
			const parent = iconContainer.parent;
			if (!parent) return;

			const startPointerWorld = parent.toLocal(event.global);
			// Start from where the label is drawn now (the offset is the label's
			// position in the icon's frame); `icon` is the creation-time record.
			// The hover lift scales the icon with its label; it is held at 1 for the drag.
			const startOffset = {
				dx: labelContainer.position.x * iconContainer.scale.x,
				dy: labelContainer.position.y * iconContainer.scale.y,
			};
			const held = iconContainer as PIXI.Container & { _labelDrag?: boolean };
			held._labelDrag = true;
			cancelScaleAnimation(iconContainer);
			iconContainer.scale.set(1);
			labelContainer.position.set(startOffset.dx, startOffset.dy);
			let liveOffset = startOffset;
			let didChangeOffset = false;

			const onMove = (moveEvent: PointerEvent) => {
				// Canvas can unmount mid-drag (floor switch) — bail and unhook.
				if (labelContainer.destroyed || iconContainer.destroyed) {
					window.removeEventListener("pointermove", onMove);
					window.removeEventListener("pointerup", onUp);
					return;
				}
				const canvasX = moveEvent.clientX - canvasRect.left;
				const canvasY = moveEvent.clientY - canvasRect.top;
				const pointerWorld = parent.toLocal(new PIXI.Point(canvasX, canvasY));
				// The offset is in the icon's own frame, which is turned
				// against the map orientation.
				const worldDx = pointerWorld.x - startPointerWorld.x;
				const worldDy = pointerWorld.y - startPointerWorld.y;
				const cos = Math.cos(iconContainer.rotation);
				const sin = Math.sin(iconContainer.rotation);
				if (worldDx !== 0 || worldDy !== 0) didChangeOffset = true;
				// Follows the pointer exactly; rounded to whole pixels at release.
				liveOffset = {
					dx: startOffset.dx + worldDx * cos + worldDy * sin,
					dy: startOffset.dy - worldDx * sin + worldDy * cos,
				};
				setIconLabelOffsetPreview(icon.id, liveOffset);
				labelContainer.position.set(liveOffset.dx, liveOffset.dy);
			};

			const onUp = () => {
				window.removeEventListener("pointermove", onMove);
				window.removeEventListener("pointerup", onUp);
				held._labelDrag = false;
				if (!didChangeOffset) return;
				const stored = { dx: Math.round(liveOffset.dx), dy: Math.round(liveOffset.dy) };
				setIconLabelOffsetPreview(icon.id, stored);
				if (!labelContainer.destroyed) labelContainer.position.set(stored.dx, stored.dy);
				fireIconLabelOffsetChange(icon.id);
			};

			window.addEventListener("pointermove", onMove);
			window.addEventListener("pointerup", onUp);
		});
	}

	// Resize handle (SE corner): pixels, proportional, clamped to the limits.
	const resizeResult = createEntityResizeHandle({
		kind: "icon",
		id: icon.id,
		container: iconContainer,
		getSelectedIds: () => adminState.selectedIconIds,
		getContainer: (memberId) => containerCache.get(memberId),
		applySize: applyIconSize,
	});

	resizeResult.handle.visible = isSelected && isEditMode;
	iconContainer.addChild(resizeResult.handle);
	iconContainer.addChild(resizeResult.sizeOverlay);

	// Interaction - check adminState.isEditMode at runtime for cursor
	// Handlers are already attached above and check mode at runtime
	iconContainer.eventMode = "static";
	iconContainer.cursor = adminState.isEditMode ? "grab" : "pointer";

	// ALWAYS attach hover handlers - they check adminState.isEditMode at runtime
	// This allows containers created in viewer mode to support hover when admin mode is enabled
	iconContainer.on("pointerover", () => {
		if (adminState.isEditMode && useAdminCanvasStore.getState().layerLocked.icons) return;
		// Skip hover effects while dragging anything
		if (isDragInProgress()) return;
		onHover(icon.id);
	});

	iconContainer.on("pointerout", () => {
		if (adminState.isEditMode && useAdminCanvasStore.getState().layerLocked.icons) return;
		// Skip hover effects while dragging anything
		if (isDragInProgress()) return;
		onHover(null);
	});

	return iconContainer;
}
