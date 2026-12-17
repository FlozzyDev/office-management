/**
 * Night Overlay Renderer
 *
 * Tints the building interior with a soft moonlit-blue veil when the office
 * is closed — live mode outside working hours, or the dev sun slider scrolled
 * to an off-hours minute. Conceptually the inverse of the dynamic-shadow
 * system: shadows render only while the sun is up (workday progress
 * ∈ [0, 1]); the night overlay renders only when the sun is "down" (progress
 * is null because we're outside open–close).
 *
 * The overlay is clipped to the floor polygon so the cream background stays
 * cream — only the building interior gets the moonlight treatment. The
 * intent is mood, not realism: a barely-there cool wash that reads as
 * "after hours" without making the canvas feel inert.
 */

import { clearContainer } from "../utils/clear-container";
import * as PIXI from "pixi.js";
import type { FloorPoint } from "./floor-polygon";

// ─── Tuning Knobs ───────────────────────────────────────────────────────────

/** Container alpha for the moonlit veil. Subtle — the sections, spaces, and
 *  icons should still be visible underneath. */
export const NIGHT_OVERLAY_ALPHA = 0.42;
/** Deep cool blue, warmth-shifted to stay on-brand with COZY1.0's palette.
 *  Maps to roughly the same hue family as the warm-blue info color (`blue-*`)
 *  but pulled darker so it functions as a tint rather than an accent. */
export const NIGHT_OVERLAY_COLOR = 0x1f2a44;
/** A second, slightly lighter blue dusted on as a vignette around the
 *  building edge. Just enough to suggest moonlight catching the walls. */
export const NIGHT_HIGHLIGHT_COLOR = 0x3a4a78;

// ─── Render ─────────────────────────────────────────────────────────────────

interface RenderNightOverlayOptions {
	floorPolygon: FloorPoint[] | null;
	/** Thickness of the exterior wall; the floor polygon runs along its centre. */
	exteriorWallThickness: number;
}

/**
 * Paint the moonlit veil into `container`. Handles teardown of the prior
 * frame internally — the caller does NOT need to pre-clear. When the floor
 * polygon is missing or degenerate the container is left empty (effectively
 * hidden).
 */
export function renderNightOverlay(
	container: PIXI.Container,
	options: RenderNightOverlayOptions,
): void {
	clearContainer(container);

	const polygon = options.floorPolygon;
	if (!polygon || polygon.length < 3) return;

	// Base wash: full-polygon dark-blue fill at moderate alpha. The outside
	// stroke carries it over the outer half of the exterior wall.
	const wash = new PIXI.Graphics();
	wash.label = "night_overlay_wash";
	wash.poly(polygon);
	wash.fill({ color: NIGHT_OVERLAY_COLOR, alpha: 0.85 });
	wash.stroke({
		color: NIGHT_OVERLAY_COLOR,
		alpha: 0.85,
		width: options.exteriorWallThickness / 2,
		alignment: 0,
	});

	// Subtle edge highlight: a slightly lighter blue inset, drawn as a stroke
	// rather than a fill. Gives the wash a faint "moonlight catching the
	// walls" rim that prevents the interior from reading as a flat block.
	const rim = new PIXI.Graphics();
	rim.label = "night_overlay_rim";
	rim.poly(polygon);
	rim.stroke({ color: NIGHT_HIGHLIGHT_COLOR, width: 8, alpha: 0.55 });

	container.addChild(wash);
	container.addChild(rim);
}

/**
 * One-time configuration for the night-overlay layer — disables pointer
 * events. The container alpha is driven per-frame by `useDynamicShadows` so
 * the overlay can crossfade in/out smoothly through twilight.
 */
export function configureNightOverlayLayer(container: PIXI.Container): void {
	container.eventMode = "none";
}
