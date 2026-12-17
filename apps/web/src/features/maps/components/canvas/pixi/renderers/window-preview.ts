/**
 * Window Preview Renderer (PixiJS)
 *
 * Two modes share this layer, mutually exclusive at any moment:
 *
 *   - "hover" — the window tool is active and the cursor is near a wall but
 *     not pressed. Draws a small anchor dot on the wall plus a thin segment
 *     highlight along the wall's centerline, telegraphing where the next
 *     pointerdown will start the window.
 *   - "drag"  — the user is press-dragging to size a new window. Draws the
 *     translucent rounded-rectangle footprint that the committed window will
 *     occupy on pointerup.
 *
 * Mirrors `door-preview.ts` for the drag part; the hover part is window-only
 * because door placement is click-to-place (no drag) and doors already render
 * their own hover footprint via `door-preview`.
 */

import { getFloorMetrics } from "../floor-metrics";
import * as PIXI from "pixi.js";
import { clearContainer } from "../utils/clear-container";
import { WINDOW_BORDER_COLOR, WINDOW_COLOR, WINDOW_THICKNESS_RATIO } from "./windows";

const PREVIEW_FILL_ALPHA = 0.45;
const PREVIEW_STROKE_ALPHA = 0.85;
const CORNER_RADIUS = 2;

// ─── Hover preview tuning ───────────────────────────────────────────────────
/** Length of the wall-highlight strip drawn on either side of the cursor's
 *  snapped anchor. Kept short — this is a "hint", not a planned span. */
const HOVER_HIGHLIGHT_HALF_LENGTH = 24;
/** Radius of the anchor dot drawn on the wall at the snapped point. */
const HOVER_DOT_RADIUS = 4;
/** Inner highlight color (matches the window's glass tone). */
const HOVER_HIGHLIGHT_COLOR = WINDOW_COLOR;
/** Outer ring + dot stroke color (matches the window's border tone). */
const HOVER_ACCENT_COLOR = WINDOW_BORDER_COLOR;

export type WindowPreviewState =
	| {
			kind: "hover";
			/** Snapped anchor on the wall centerline */
			x: number;
			y: number;
			/** Wall angle in radians — used to orient the highlight strip */
			wallAngle: number;
			wallType: "exterior" | "interior";
	  }
	| {
			kind: "drag";
			/** Anchor endpoint */
			x1: number;
			y1: number;
			/** Far endpoint (snapped to wall) */
			x2: number;
			y2: number;
			/** Wall type — drives perpendicular thickness */
			wallType: "exterior" | "interior";
	  };

let currentPreview: WindowPreviewState | null = null;

export function setWindowPreviewState(state: WindowPreviewState | null): void {
	currentPreview = state;
}

export function renderWindowPreview(container: PIXI.Container): void {
	clearContainer(container);
	if (!currentPreview) return;

	if (currentPreview.kind === "hover") {
		renderHoverPreview(container, currentPreview);
		return;
	}
	renderDragPreview(container, currentPreview);
}

function renderHoverPreview(
	container: PIXI.Container,
	state: Extract<WindowPreviewState, { kind: "hover" }>,
): void {
	const { x, y, wallAngle, wallType } = state;
	const wallThickness = getFloorMetrics().wallThickness[wallType];
	const windowThickness = wallThickness * WINDOW_THICKNESS_RATIO;
	const halfWidth = windowThickness / 2;

	const g = new PIXI.Graphics();
	g.label = "window-preview-hover";

	// Wall-centerline highlight strip — telegraphs the wall under the cursor.
	g.roundRect(
		-HOVER_HIGHLIGHT_HALF_LENGTH,
		-halfWidth,
		HOVER_HIGHLIGHT_HALF_LENGTH * 2,
		windowThickness,
		CORNER_RADIUS,
	);
	g.fill({ color: HOVER_HIGHLIGHT_COLOR, alpha: 0.35 });
	g.stroke({ color: HOVER_ACCENT_COLOR, width: 1, alpha: 0.6 });

	// Anchor dot at the snapped point — bullseye style so it reads at any scale.
	g.circle(0, 0, HOVER_DOT_RADIUS);
	g.fill({ color: HOVER_ACCENT_COLOR, alpha: 0.95 });
	g.circle(0, 0, HOVER_DOT_RADIUS * 0.45);
	g.fill({ color: 0xffffff, alpha: 0.95 });

	g.position.set(x, y);
	g.rotation = wallAngle;
	container.addChild(g);
}

function renderDragPreview(
	container: PIXI.Container,
	state: Extract<WindowPreviewState, { kind: "drag" }>,
): void {
	const { x1, y1, x2, y2, wallType } = state;
	const dx = x2 - x1;
	const dy = y2 - y1;
	const len = Math.sqrt(dx * dx + dy * dy);
	if (len < 0.5) return;

	const cx = (x1 + x2) / 2;
	const cy = (y1 + y2) / 2;
	const angle = Math.atan2(dy, dx);
	const wallThickness = getFloorMetrics().wallThickness[wallType];
	const windowThickness = wallThickness * WINDOW_THICKNESS_RATIO;
	const halfLength = len / 2;
	const halfWidth = windowThickness / 2;

	const g = new PIXI.Graphics();
	g.label = "window-preview-footprint";
	g.roundRect(-halfLength, -halfWidth, len, windowThickness, CORNER_RADIUS);
	g.fill({ color: WINDOW_COLOR, alpha: PREVIEW_FILL_ALPHA });
	g.stroke({ color: WINDOW_BORDER_COLOR, width: 1.5, alpha: PREVIEW_STROKE_ALPHA });
	g.position.set(cx, cy);
	g.rotation = angle;
	container.addChild(g);
}
