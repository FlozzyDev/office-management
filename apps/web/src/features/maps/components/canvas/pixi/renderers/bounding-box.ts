/**
 * Bounding Box Renderer for Map Viewer
 * Renders the map bounding box as a dashed gray frame in admin mode.
 * Visual-only — no interaction handles.
 */

import { clearContainer } from "../utils/clear-container";
import type { TraceBounds } from "@/lib/api";
import * as PIXI from "pixi.js";
import { drawDashedLine } from "../utils/dashed-line";

/** Border width in pixels (at 1x scale) */
const BORDER_WIDTH = 2;

/** Dash pattern */
const DASH_LENGTH = 10;
const GAP_LENGTH = 5;

/** Color — warm gray */
const BORDER_COLOR = 0x8a8680;

/**
 * Draw a dashed rectangle on a PIXI.Graphics object.
 * Adds moveTo/lineTo commands — caller must call `.stroke()` afterwards.
 */
function drawDashedRect(
	graphics: PIXI.Graphics,
	x: number,
	y: number,
	width: number,
	height: number,
	dashLength: number,
	gapLength: number,
): void {
	// Top edge
	drawDashedLine(graphics, x, y, x + width, y, dashLength, gapLength);
	// Right edge
	drawDashedLine(graphics, x + width, y, x + width, y + height, dashLength, gapLength);
	// Bottom edge
	drawDashedLine(graphics, x + width, y + height, x, y + height, dashLength, gapLength);
	// Left edge
	drawDashedLine(graphics, x, y + height, x, y, dashLength, gapLength);
}

/**
 * Render the bounding box as a dashed border on the given container.
 * Scale-compensated so the border appears the same thickness regardless of zoom.
 */
export function renderBoundingBox(
	container: PIXI.Container,
	bounds: TraceBounds | null,
	scale: number,
): void {
	clearContainer(container);

	if (!bounds) return;

	const graphics = new PIXI.Graphics();

	// Scale-compensated values so border looks consistent at any zoom
	const dashLength = DASH_LENGTH / scale;
	const gapLength = GAP_LENGTH / scale;
	const strokeWidth = BORDER_WIDTH / scale;

	drawDashedRect(graphics, bounds.x, bounds.y, bounds.width, bounds.height, dashLength, gapLength);
	graphics.stroke({ width: strokeWidth, color: BORDER_COLOR });

	container.addChild(graphics);
}
