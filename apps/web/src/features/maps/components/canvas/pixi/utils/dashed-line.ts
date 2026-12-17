/**
 * Dashed line drawing utility for PixiJS Graphics.
 * Dashed line drawing utility for PixiJS overlays.
 */

import type * as PIXI from "pixi.js";

/**
 * Draw a dashed line segment on a PIXI.Graphics object.
 *
 * Only adds moveTo/lineTo commands — caller is responsible for
 * calling `.stroke()` afterwards with desired width/color.
 */
export function drawDashedLine(
	graphics: PIXI.Graphics,
	x1: number,
	y1: number,
	x2: number,
	y2: number,
	dashLength: number,
	gapLength: number,
): void {
	const dx = x2 - x1;
	const dy = y2 - y1;
	const length = Math.sqrt(dx * dx + dy * dy);

	if (length === 0) return;

	const unitX = dx / length;
	const unitY = dy / length;

	let currentPos = 0;
	let drawing = true;

	while (currentPos < length) {
		const segmentLength = drawing
			? Math.min(dashLength, length - currentPos)
			: Math.min(gapLength, length - currentPos);

		if (drawing) {
			graphics.moveTo(x1 + unitX * currentPos, y1 + unitY * currentPos);
			graphics.lineTo(
				x1 + unitX * (currentPos + segmentLength),
				y1 + unitY * (currentPos + segmentLength),
			);
		}

		currentPos += segmentLength;
		drawing = !drawing;
	}
}
