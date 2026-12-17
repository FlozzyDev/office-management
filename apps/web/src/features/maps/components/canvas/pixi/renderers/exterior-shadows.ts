/**
 * Exterior Building Drop-Shadow (cream-side)
 *
 * Companion to `dynamic-shadows.ts`. Renders ONE silhouette drop shadow of
 * the building on the cream background. The shadow shape is the building's
 * outer wall outline swept by a uniform offset away from the sun. Single
 * Graphics, single fill, single shape — overlapping wall casts are
 * eliminated by construction.
 *
 * Why a silhouette and not per-wall fans:
 *   Per-wall fan polygons (each wall projecting independently from the
 *   light) produce a fanned starburst where adjacent walls' shadows splay
 *   apart at the corners. Even with a single Graphics fill, the user can
 *   see visible slant variation that reads as "overlapping shadows" and the
 *   blur can carry parts of NW-side wall fans back into the interior
 *   through the wall body. A swept silhouette gives one uniform polygon
 *   that's a clean parallel-translated copy of the building outline.
 *
 * The shadow geometry is built so it never crosses the building interior in
 * the first place: only edges whose outward normal faces the offset direction
 * (the "trailing" silhouette edges) contribute quads to the shadow. Leading
 * edges — and the wall area they'd sweep across when translated — are
 * omitted. Previously we drew every edge's quad and tried to erase the
 * interior with `blendMode = "erase"` on a render group; that combo is
 * unreliable in PIXI v8 and let the shadow bleed across the entire building.
 */

import { clearContainer } from "../utils/clear-container";
import type { FoundationNode } from "@app/map-core";
import * as PIXI from "pixi.js";
import { SHADOW_BLUR_STRENGTH } from "./dynamic-shadows";
import { type FloorPoint, inflatePolygon } from "./floor-polygon";

// ─── Tuning Knobs ───────────────────────────────────────────────────────────

/**
 * Container alpha for the exterior shadow. With windows coming online as
 * the primary light visual, this layer reads as a faint building outline
 * rather than a strong cast.
 */
export const EXTERIOR_SHADOW_ALPHA = 0.12;
/**
 * Drop-shadow offset magnitude as a multiple of the bounds diagonal. Short
 * by design — the cream-side cast hugs the building like a roof shadow at
 * midday, not a long late-afternoon stretch.
 */
export const EXTERIOR_SHADOW_FAR_DISTANCE_RATIO = 0.25;
// ─── Shadow Rendering ───────────────────────────────────────────────────────

interface RenderExteriorShadowsOptions {
	light: { x: number; y: number };
	floorPolygon: FloorPoint[] | null;
	/** Exterior wall thickness. The floor polygon runs along the wall
	 *  centreline, so the building's outer edge is half of it further out. */
	exteriorWallThickness: number;
}

/**
 * Build the silhouette drop shadow shape into a render group under
 * `container`. Handles teardown of the previous frame internally.
 */
export function renderExteriorShadows(
	container: PIXI.Container,
	_node: FoundationNode,
	options: RenderExteriorShadowsOptions,
): void {
	clearContainer(container);

	if (!options.floorPolygon || options.floorPolygon.length < 3) return;

	// Outer wall outline — the building's visible outer edge.
	const outerOutline = inflatePolygon(options.floorPolygon, options.exteriorWallThickness / 2);
	if (outerOutline.length < 3) return;

	// Compute centroid + bounds + winding sign. The signed area tells us the
	// polygon orientation so we can derive outward (vs. inward) edge normals
	// consistently regardless of CW/CCW vertex order.
	const n = outerOutline.length;
	let cx = 0;
	let cy = 0;
	let xmin = Number.POSITIVE_INFINITY;
	let ymin = Number.POSITIVE_INFINITY;
	let xmax = Number.NEGATIVE_INFINITY;
	let ymax = Number.NEGATIVE_INFINITY;
	let signedArea = 0;
	for (let i = 0; i < n; i++) {
		const v = outerOutline[i];
		const w = outerOutline[(i + 1) % n];
		cx += v.x;
		cy += v.y;
		if (v.x < xmin) xmin = v.x;
		if (v.y < ymin) ymin = v.y;
		if (v.x > xmax) xmax = v.x;
		if (v.y > ymax) ymax = v.y;
		signedArea += v.x * w.y - w.x * v.y;
	}
	cx /= n;
	cy /= n;
	const diag = Math.sqrt((xmax - xmin) ** 2 + (ymax - ymin) ** 2);
	if (diag < 0.001) return;
	// Screen coords are y-down, so a CW polygon has negative signed area.
	// `normalSign` rotates the edge tangent into the OUTWARD normal.
	const normalSign = signedArea >= 0 ? -1 : 1;

	// Uniform offset: from light through the centroid, outward. All vertices
	// get translated by THE SAME vector — that's what produces a single
	// parallel-translated silhouette rather than a fanning starburst.
	const dx = cx - options.light.x;
	const dy = cy - options.light.y;
	const dlen = Math.sqrt(dx * dx + dy * dy);
	if (dlen < 0.001) return;
	const mag = diag * EXTERIOR_SHADOW_FAR_DISTANCE_RATIO;
	const offset = { x: (dx / dlen) * mag, y: (dy / dlen) * mag };
	const offNx = offset.x / mag;
	const offNy = offset.y / mag;

	// ── Build the trailing-silhouette shadow shape ──
	// For each edge, compute its outward normal. If that normal points in the
	// offset direction (dot product > 0), the edge faces AWAY from the light
	// — it's a trailing silhouette edge whose projection extends OUTSIDE the
	// building. Leading edges (facing the light) are skipped, so the
	// resulting geometry never crosses the building interior.
	const shadows = new PIXI.Graphics();
	shadows.label = "exterior_shadow_silhouette";

	for (let i = 0; i < n; i++) {
		const v1 = outerOutline[i];
		const v2 = outerOutline[(i + 1) % n];
		const ex = v2.x - v1.x;
		const ey = v2.y - v1.y;
		const elen = Math.sqrt(ex * ex + ey * ey);
		if (elen < 0.001) continue;
		// Outward normal: rotate edge tangent 90°, sign-corrected for winding.
		const nx = normalSign * (-ey / elen);
		const ny = normalSign * (ex / elen);
		if (nx * offNx + ny * offNy <= 0) continue; // leading edge → skip

		const v1p = { x: v1.x + offset.x, y: v1.y + offset.y };
		const v2p = { x: v2.x + offset.x, y: v2.y + offset.y };
		shadows.poly([v1, v2, v2p, v1p]);
	}
	// Single solid fill — overlap shading is overlap-safe because the
	// trailing-quads only overlap at shared corners (no interior coverage).
	shadows.fill({ color: 0x000000, alpha: 1 });

	// Blur for soft edges. Applied via a sub-container filter so the blur is
	// computed once over the whole silhouette in a single render-to-texture
	// pass (rather than per-shape). No mask needed — the trailing-edges-only
	// geometry above doesn't enter the building interior to begin with.
	if (SHADOW_BLUR_STRENGTH > 0) {
		const inner = new PIXI.Container();
		inner.label = "exterior_shadows_inner";
		const resolution = Math.min(globalThis.devicePixelRatio ?? 1, 2);
		inner.filters = [
			new PIXI.BlurFilter({
				strength: SHADOW_BLUR_STRENGTH,
				quality: 4,
				resolution,
			}),
		];
		inner.addChild(shadows);
		container.addChild(inner);
	} else {
		container.addChild(shadows);
	}
}

/**
 * One-time configuration for the exterior-shadows layer — disables pointer
 * events. The container alpha is driven per-frame by `useDynamicShadows` so
 * twilight can crossfade the layer in and out smoothly.
 */
export function configureExteriorShadowsLayer(container: PIXI.Container): void {
	container.eventMode = "none";
}
