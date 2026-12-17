/**
 * Label Preview Renderer for PixiJS
 *
 * Renders a translucent "label slot" footprint at the cursor while the Label
 * tool is active, so the user can see exactly where a click will drop a label.
 *
 * Mirrors door-preview.ts / placement-preview.ts: module-level state set via
 * setLabelPreviewState() and rendered via renderLabelPreview() into a dedicated
 * viewport-space layer (so positions are plain world coordinates).
 */

import * as PIXI from "pixi.js";
import { clearContainer } from "../utils/clear-container";

const FILL_COLOR = 0x5c9069; // sage — matches the other tool footprints
const FILL_ALPHA = 0.18;
const STROKE_COLOR = 0x5c9069;
const STROKE_WIDTH = 1.5;
const STROKE_ALPHA = 0.9;

// Footprint size in world px — a friendly label-sized slot centered on the cursor.
const SLOT_WIDTH = 88;
const SLOT_HEIGHT = 30;
const CORNER_RADIUS = 6;

export interface LabelPreviewState {
	/** Cursor center in world coordinates. */
	x: number;
	y: number;
}

let currentPreview: LabelPreviewState | null = null;

/** Update the label preview state. Pass null to clear. */
export function setLabelPreviewState(state: LabelPreviewState | null): void {
	currentPreview = state;
}

/** Render (or clear) the label preview into the given (viewport-space) container. */
export function renderLabelPreview(container: PIXI.Container): void {
	clearContainer(container);
	if (!currentPreview) return;

	const { x, y } = currentPreview;
	const g = new PIXI.Graphics();
	g.label = "label-preview-footprint";

	g.roundRect(-SLOT_WIDTH / 2, -SLOT_HEIGHT / 2, SLOT_WIDTH, SLOT_HEIGHT, CORNER_RADIUS);
	g.fill({ color: FILL_COLOR, alpha: FILL_ALPHA });
	g.stroke({ width: STROKE_WIDTH, color: STROKE_COLOR, alpha: STROKE_ALPHA });

	// A small "A" glyph so the footprint clearly reads as "text label".
	const glyph = new PIXI.Text({
		text: "A",
		style: {
			fontFamily: "Nunito, DM Sans, Inter, sans-serif",
			fontSize: 18,
			fill: STROKE_COLOR,
			fontWeight: "700",
		},
	});
	glyph.anchor.set(0.5);
	glyph.alpha = 0.9;

	g.position.set(x, y);
	glyph.position.set(x, y);

	container.addChild(g);
	container.addChild(glyph);
}
