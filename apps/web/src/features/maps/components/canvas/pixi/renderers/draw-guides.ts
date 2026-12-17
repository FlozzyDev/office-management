/**
 * Guide lines for a vertex being drawn: one dashed line from each vertex the
 * new point lines up with.
 */

import type { DrawGuide } from "@app/map-core";
import * as PIXI from "pixi.js";
import { drawDashedLine } from "../utils/dashed-line";

const GUIDE_COLOR = 0x00bcd4;

export function addDrawGuides(
	container: PIXI.Container,
	guides: ReadonlyArray<DrawGuide>,
	target: { x: number; y: number },
	scale: number,
): void {
	if (guides.length === 0) return;
	const zoom = Math.max(scale, 0.01);
	const graphics = new PIXI.Graphics();
	graphics.label = "draw_guides";
	graphics.eventMode = "none";
	for (const guide of guides) {
		drawDashedLine(graphics, guide.from.x, guide.from.y, target.x, target.y, 8 / zoom, 4 / zoom);
	}
	graphics.stroke({ width: 1.5 / zoom, color: GUIDE_COLOR, alpha: 0.8 });
	container.addChild(graphics);
}
