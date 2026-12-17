/**
 * Drawing Preview Renderer for PixiJS
 * Renders the pen tool preview path while drawing a new section.
 *
 * Pen tool drawing preview (dashed line to cursor)
 * Adapted for [number, number][] tuple format used by section edit store.
 */

import * as PIXI from "pixi.js";
import { snapSectionPenPoint } from "../../../../lib/draw-snap";
import { clearContainer } from "../utils/clear-container";
import { drawDashedLine } from "../utils/dashed-line";
import { addDrawGuides } from "./draw-guides";

/** Path styling */
const PATH_STROKE_COLOR = 0x5c9069; // sage green
const PATH_STROKE_WIDTH = 2;
const VERTEX_FILL_COLOR = 0x5c9069;
const VERTEX_RADIUS = 6;
const CLOSE_TARGET_RADIUS = VERTEX_RADIUS + 2;
const PREVIEW_LINE_COLOR = 0xff0000; // bright red
const PREVIEW_DASH_LENGTH = 6;
const PREVIEW_GAP_LENGTH = 4;

// ── Module-level state for RAF-driven updates ────────────────────────────────

let currentDrawingPoints: [number, number][] = [];
let currentCursorPos: { x: number; y: number } | null = null;
let currentIsDrawing = false;
let currentFreeAngle = false;

/**
 * Update the drawing preview state (called from PixiMapCanvas on pointermove / store change)
 */
export function setDrawingPreviewState(
	points: [number, number][],
	cursor: { x: number; y: number } | null,
	isDrawing: boolean,
	freeAngle = false,
): void {
	currentDrawingPoints = points;
	currentCursorPos = cursor;
	currentIsDrawing = isDrawing;
	currentFreeAngle = freeAngle;
}

/**
 * Render the drawing preview into the overlay container.
 * Reads from module-level state set via setDrawingPreviewState().
 */
export function renderDrawingPreview(container: PIXI.Container): void {
	clearContainer(container);

	if (!currentIsDrawing || currentDrawingPoints.length === 0) return;

	const points = currentDrawingPoints;

	// Draw connected path through placed vertices
	if (points.length >= 2) {
		const pathGraphics = new PIXI.Graphics();
		pathGraphics.label = "drawing_path_lines";

		pathGraphics.moveTo(points[0][0], points[0][1]);
		for (let i = 1; i < points.length; i++) {
			pathGraphics.lineTo(points[i][0], points[i][1]);
		}

		pathGraphics.stroke({
			width: PATH_STROKE_WIDTH,
			color: PATH_STROKE_COLOR,
		});

		container.addChild(pathGraphics);
	}

	// Draw vertex dots
	for (let i = 0; i < points.length; i++) {
		const [px, py] = points[i];
		const dot = new PIXI.Graphics();
		dot.circle(px, py, VERTEX_RADIUS);
		dot.fill({ color: VERTEX_FILL_COLOR });

		// First vertex has close-target ring when 3+ points exist
		if (i === 0 && points.length > 2) {
			dot.circle(px, py, CLOSE_TARGET_RADIUS);
			dot.stroke({ width: 1, color: VERTEX_FILL_COLOR });
		}

		container.addChild(dot);
	}

	// Draw dashed preview line from last vertex to cursor
	if (currentCursorPos && points.length > 0) {
		const last = points[points.length - 1];
		const previewGraphics = new PIXI.Graphics();
		previewGraphics.label = "drawing_path_preview";

		// The point a click would add (the overlay is a direct viewport child,
		// so its parent's scale is the zoom).
		const scale = container.parent?.scale.x ?? 1;
		const target = snapSectionPenPoint(currentCursorPos, points, scale, currentFreeAngle);
		const cursorX = target.x;
		const cursorY = target.y;
		addDrawGuides(container, target.guides, target, scale);

		drawDashedLine(
			previewGraphics,
			last[0],
			last[1],
			cursorX,
			cursorY,
			PREVIEW_DASH_LENGTH,
			PREVIEW_GAP_LENGTH,
		);

		previewGraphics.stroke({
			width: PATH_STROKE_WIDTH,
			color: PREVIEW_LINE_COLOR,
		});

		container.addChild(previewGraphics);
	}
}
