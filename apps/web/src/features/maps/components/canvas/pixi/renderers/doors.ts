/**
 * Door Renderer for Map Viewer (PixiJS)
 * Renders doors as pill-shaped graphics on the map
 *
 * Uses PIXI.Graphics which renders crisply at any zoom level (vector-based).
 * In admin mode, doors are interactive with hover and click support.
 */

import { clearContainer } from "../utils/clear-container";
import type { FoundationNode } from "@app/map-core";
import { useAdminCanvasStore } from "@/features/maps/store/admin-canvas-store";
import { snapToNearestWall } from "@app/map-core";
import { type MapMetrics, resolveDoorLength } from "@app/map-core";

import * as PIXI from "pixi.js";
import type { DoorInstance } from "../../../../types";
import { drawDeleteIcon } from "../utils/delete-icon";

/** Red used for the delete-affordance body tint. */
const DELETE_TINT_COLOR = 0xdc2626;

/**
 * Render doors on the map
 *
 * Doors are rendered as pill-shaped rounded rectangles positioned at absolute
 * coordinates. Rotation is computed from the nearest wall angle for alignment.
 * Door thickness is the floor's wall thickness for the door's stored
 * `wallType`; door length is the door's own stored length, else the default.
 *
 * @param container - PIXI container for door graphics
 * @param doors - Array of door instances to render
 * @param doorColor - Hex color string for doors (e.g., "#f59e0b")
 * @param wallStrokeColor - Wall stroke color for door outline
 * @param foundation - Foundation node for computing wall angles
 * @param selectedDoorId - Optional ID of the currently selected door for highlight
 * @param isDoorEditMode - Whether door edit mode is active (doors are only interactive in this mode)
 * @param onDoorHover - Callback for door hover state changes
 * @param onDoorSelect - Callback for door click/selection
 * @param isDoorToolActive - Whether the door tool is currently selected (shows X on hover)
 */
export function renderDoors(
	container: PIXI.Container,
	doors: DoorInstance[],
	doorColor: string,
	metrics: MapMetrics,
	wallStrokeColor: string,
	foundation: FoundationNode | null,
	selectedDoorId?: string | null,
	isDoorEditMode = false,
	onDoorHover?: (doorId: string | null) => void,
	onDoorSelect?: (doorId: string) => void,
	isDoorToolActive = false,
): void {
	clearContainer(container);

	if (doors.length === 0) return;

	// Parse colors
	const fillColor = Number.parseInt(doorColor.replace("#", "0x"), 16);
	const strokeColor = Number.parseInt(wallStrokeColor.replace("#", "0x"), 16);
	const cornerRadius = 2; // Squared door style with slight rounding

	for (const door of doors) {
		const graphics = new PIXI.Graphics();
		graphics.label = `door_${door.id}`;

		// Door position is absolute
		const doorX = door.x;
		const doorY = door.y;

		// Compute wall angle for rotation alignment. Door thickness comes
		// from the door's stored wallType — single source of truth so a
		// saved exterior door always renders at exterior thickness.
		let wallAngle = 0;
		if (foundation) {
			const snap = snapToNearestWall({ x: doorX, y: doorY }, foundation, 30);
			if (snap) {
				wallAngle = snap.wallAngle;
			}
		}
		const doorWidth = metrics.wallThickness[door.wallType];
		const doorLength = resolveDoorLength(metrics, door);

		// Draw door as a rounded rectangle (pill shape with rounded end caps)
		// Draw centered at origin, then position/rotate
		const halfLength = doorLength / 2;
		const halfWidth = doorWidth / 2;

		graphics.roundRect(-halfLength, -halfWidth, doorLength, doorWidth, cornerRadius);

		// An opening has no leaf: the box is kept invisible so it can still be
		// hovered and picked. Its edit-mode outline comes from the shapes layer.
		if (door.kind === "opening") {
			graphics.fill({ color: fillColor, alpha: 0 });
		} else {
			graphics.fill({ color: fillColor });
			graphics.stroke({ color: strokeColor, width: 1 });
		}

		// Position and rotate
		graphics.position.set(doorX, doorY);
		graphics.rotation = wallAngle;

		container.addChild(graphics);

		// Hover highlight (hidden by default, toggled by pointerover/pointerout)
		const hoverGraphics = new PIXI.Graphics();
		hoverGraphics.label = `door_hover_${door.id}`;
		const hoverPadding = 3;
		hoverGraphics.roundRect(
			-halfLength - hoverPadding,
			-halfWidth - hoverPadding,
			doorLength + hoverPadding * 2,
			doorWidth + hoverPadding * 2,
			cornerRadius + hoverPadding,
		);
		hoverGraphics.stroke({ color: 0xffffff, width: 2, alpha: 0.8 });
		hoverGraphics.position.set(doorX, doorY);
		hoverGraphics.rotation = wallAngle;
		hoverGraphics.visible = false;
		hoverGraphics.eventMode = "none";
		container.addChild(hoverGraphics);

		// Red tint overlay (shown on hover when door tool is active)
		const redTint = new PIXI.Graphics();
		redTint.label = `door_red_tint_${door.id}`;
		redTint.roundRect(-halfLength, -halfWidth, doorLength, doorWidth, cornerRadius);
		redTint.fill({ color: DELETE_TINT_COLOR, alpha: 0.5 });
		redTint.position.set(doorX, doorY);
		redTint.rotation = wallAngle;
		redTint.visible = false;
		redTint.eventMode = "none";
		container.addChild(redTint);

		// Delete icon (shown on hover when door tool is active)
		const deleteIcon = new PIXI.Graphics();
		deleteIcon.label = `door_delete_${door.id}`;
		drawDeleteIcon(deleteIcon, 12);
		deleteIcon.position.set(doorX, doorY);
		deleteIcon.visible = false;
		deleteIcon.eventMode = "none";
		container.addChild(deleteIcon);

		// Selection highlight
		if (selectedDoorId && door.id === selectedDoorId) {
			const selectionGraphics = new PIXI.Graphics();
			selectionGraphics.label = `door_selection_${door.id}`;

			// Draw a slightly larger outline for selection
			const selPadding = 3;
			selectionGraphics.roundRect(
				-halfLength - selPadding,
				-halfWidth - selPadding,
				doorLength + selPadding * 2,
				doorWidth + selPadding * 2,
				cornerRadius + selPadding,
			);
			selectionGraphics.stroke({ color: 0x3b82f6, width: 2 }); // Blue selection ring

			selectionGraphics.position.set(doorX, doorY);
			selectionGraphics.rotation = wallAngle;

			container.addChild(selectionGraphics);
		}

		// Make doors interactive only in door edit mode when the doors layer is unlocked
		if (isDoorEditMode && !useAdminCanvasStore.getState().layerLocked.doors) {
			graphics.eventMode = "static";
			graphics.cursor = isDoorToolActive ? "pointer" : "pointer";

			graphics.on("pointerover", () => {
				if (isDoorToolActive) {
					// Door tool: red body tint + delete X icon
					redTint.visible = true;
					deleteIcon.visible = true;
					hoverGraphics.visible = false;
				} else {
					// Select mode: standard white hover outline
					hoverGraphics.visible = true;
				}
				onDoorHover?.(door.id);
			});

			graphics.on("pointerout", () => {
				hoverGraphics.visible = false;
				redTint.visible = false;
				deleteIcon.visible = false;
				onDoorHover?.(null);
			});

			graphics.on("pointerdown", () => {
				onDoorSelect?.(door.id);
			});
		}
	}
}
