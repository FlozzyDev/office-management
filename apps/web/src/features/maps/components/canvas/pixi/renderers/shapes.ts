/**
 * The one renderer for plain shape lists from map-core (stairs, counters,
 * door details, edit handles). One Graphics per layer plus a Text per text
 * shape; nothing here is interactive and no rule lives here.
 */

import {
	LABEL_FONT_FAMILY,
	type Shape,
	type ShapeFill,
	type ShapeStroke,
	hexToNumber,
	shapesKey,
} from "@app/map-core";
import * as PIXI from "pixi.js";
import { clearContainer } from "../utils/clear-container";

const TEXT_OVERSAMPLE = 4;

const drawnKeys = new WeakMap<PIXI.Container, string>();

function fillStyle(fill: ShapeFill) {
	return { color: hexToNumber(fill.color), alpha: fill.alpha ?? 1 };
}

function strokeStyle(stroke: ShapeStroke) {
	return {
		color: hexToNumber(stroke.color),
		width: stroke.width,
		alpha: stroke.alpha ?? 1,
		cap: stroke.cap ?? "butt",
		join: stroke.join ?? "miter",
	};
}

/** Draw a shape list into a layer, in order. Skips the work when the list is unchanged. */
export function renderShapes(container: PIXI.Container, shapes: Shape[]): void {
	const key = shapesKey(shapes);
	if (drawnKeys.get(container) === key && container.children.length > 0) return;
	drawnKeys.set(container, key);
	clearContainer(container);
	if (shapes.length === 0) return;

	const graphics = new PIXI.Graphics();
	graphics.eventMode = "none";
	container.addChild(graphics);

	for (const shape of shapes) {
		switch (shape.kind) {
			case "polygon": {
				if (shape.points.length < 3) break;
				graphics.poly(
					shape.points.flatMap((p) => [p.x, p.y]),
					true,
				);
				if (shape.fill) graphics.fill(fillStyle(shape.fill));
				if (shape.stroke) graphics.stroke(strokeStyle(shape.stroke));
				break;
			}
			case "polyline": {
				const [first, ...rest] = shape.points;
				if (!first) break;
				graphics.moveTo(first.x, first.y);
				for (const point of rest) graphics.lineTo(point.x, point.y);
				graphics.stroke(strokeStyle(shape.stroke));
				break;
			}
			case "circle": {
				graphics.circle(shape.x, shape.y, shape.radius);
				if (shape.fill) graphics.fill(fillStyle(shape.fill));
				if (shape.stroke) graphics.stroke(strokeStyle(shape.stroke));
				break;
			}
			case "text": {
				const text = new PIXI.Text({
					text: shape.text,
					style: {
						fontFamily: LABEL_FONT_FAMILY,
						fontWeight: (shape.weight ?? "700") as PIXI.TextStyleFontWeight,
						fontSize: shape.size * TEXT_OVERSAMPLE,
						fill: hexToNumber(shape.color),
					},
				});
				text.anchor.set(0.5);
				text.scale.set(1 / TEXT_OVERSAMPLE);
				text.position.set(shape.x, shape.y);
				text.eventMode = "none";
				container.addChild(text);
				break;
			}
		}
	}
}
