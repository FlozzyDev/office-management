/**
 * Door Preview Renderer for PixiJS
 *
 * Renders a translucent pill-shaped footprint at the snapped wall position
 * when the door tool is active and the cursor is hovering a valid wall.
 *
 * Mirrors the pattern used by placement-preview.ts: module-level state set
 * via setDoorPreviewState() and rendered via renderDoorPreview() into the
 * dedicated doorPreview layer container.
 *
 * The preview is suppressed (state is null) when the cursor is hovering an
 * existing door — the doors renderer shows the delete X icon in that case.
 */

import * as PIXI from "pixi.js";
import { clearContainer } from "../utils/clear-container";

// Sage green to match the placement preview (consistent footprint styling)
const FILL_COLOR = 0x5c9069;
const FILL_ALPHA = 0.35;
const STROKE_COLOR = 0x5c9069;
const STROKE_WIDTH = 1.5;
const STROKE_ALPHA = 0.9;
const CORNER_RADIUS = 2;

export interface DoorPreviewState {
	/** Snapped center X in world coordinates */
	centerX: number;
	/** Snapped center Y in world coordinates */
	centerY: number;
	/** Wall angle in radians (door orientation) */
	wallAngle: number;
	/** Door length in pixels (along the wall) */
	doorLengthPx: number;
	/** Door width in pixels (perpendicular to the wall, matches wall stroke) */
	doorWidth: number;
}

let currentPreview: DoorPreviewState | null = null;

/**
 * Update the door preview state. Pass null to clear.
 * Caller is responsible for invoking renderDoorPreview() afterwards.
 */
export function setDoorPreviewState(state: DoorPreviewState | null): void {
	currentPreview = state;
}

/**
 * Render (or clear) the door preview into the given container.
 * Reads from module-level state set via setDoorPreviewState().
 */
export function renderDoorPreview(container: PIXI.Container): void {
	clearContainer(container);
	if (!currentPreview) return;

	const { centerX, centerY, wallAngle, doorLengthPx, doorWidth } = currentPreview;

	const halfLength = doorLengthPx / 2;
	const halfWidth = doorWidth / 2;

	const g = new PIXI.Graphics();
	g.label = "door-preview-footprint";

	// Draw centered at origin, then position/rotate to match the door pose
	g.roundRect(-halfLength, -halfWidth, doorLengthPx, doorWidth, CORNER_RADIUS);
	g.fill({ color: FILL_COLOR, alpha: FILL_ALPHA });
	g.stroke({ width: STROKE_WIDTH, color: STROKE_COLOR, alpha: STROKE_ALPHA });

	g.position.set(centerX, centerY);
	g.rotation = wallAngle;

	container.addChild(g);
}
