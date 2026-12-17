/**
 * Dynamic Sun Shadows
 *
 * Renders cast-polygon shadows from a single moving light source. The light's
 * world position is driven by the place's workday progress and the map's
 * current orientation — at progress 0 it's at the rotated-screen-NW corner of
 * the foundation bounds, arcs overhead at progress 0.5, lands at the rotated-
 * screen-NE corner at progress 1. Each wall (split around doors and windows)
 * drops a 4-vertex fan polygon away from the light onto the floor.
 *
 * No-compounding model — geometric union:
 *
 *   Each wall fan is built as a polygon, and ALL fans are then unioned
 *   geometrically via `polygon-clipping` into one (possibly multi-) polygon
 *   before rendering. The renderer never draws overlapping fans, so source-
 *   over blending never has the chance to compound at junctions. This is
 *   the right physical model too: a wall is opaque, so the floor pixels in
 *   the "shadow zone" of two walls aren't double-shadowed — they're singly
 *   shadowed and the second wall is redundant. The union expresses exactly
 *   that.
 *
 * Other choices:
 *   - A `PIXI.BlurFilter` on an inner sub-container softens the union's
 *     edges. The outer floor mask stays sharp because it lives on the
 *     outer layer container, not the blurred inner.
 *   - Door / window gaps fall out automatically via
 *     `splitSegmentAroundDoorsAndWindows`, so light "streams through"
 *     doorways and windows with no extra logic.
 */

import { clearContainer } from "../utils/clear-container";
import type { DoorInstance, FoundationNode, WindowInstance } from "@app/map-core";
import * as PIXI from "pixi.js";
import polygonClipping, { type MultiPolygon, type Polygon, type Ring } from "polygon-clipping";
import { splitSegmentAroundDoorsAndWindows } from "./foundation";
import type { FloorPoint } from "./floor-polygon";

// ─── Ring winding helpers ───────────────────────────────────────────────────
// `polygon-clipping` is documented to accept rings in either winding order
// and canonicalize output to "CCW math" outers + "CW math" holes. In
// practice, mixed-winding input fans (which we generate naturally because
// the projection direction relative to each wall's traversal depends on the
// sun's position) sometimes produced inverted unions. Normalizing every
// input ring to CCW-math up front sidesteps that whole class of issue.

function ringSignedArea(ring: Ring): number {
	let area = 0;
	for (let i = 0, n = ring.length; i < n; i++) {
		const j = (i + 1) % n;
		area += ring[i][0] * ring[j][1] - ring[j][0] * ring[i][1];
	}
	return area / 2;
}

function ensureCCW(ring: Ring): Ring {
	return ringSignedArea(ring) < 0 ? ([...ring].reverse() as Ring) : ring;
}

// ─── Tuning Knobs ───────────────────────────────────────────────────────────

/**
 * Container alpha applied post-composite — overlap-safe (see file header).
 * Darker than the original "barely-there" 0.05 so the shadow reads as a real
 * shadow at the base of each wall. The short `SHADOW_FAR_DISTANCE_RATIO`
 * below keeps the geometry tight against the wall so this higher alpha
 * doesn't overrun the floor.
 *
 * The hook (`useDynamicShadows`) further multiplies this by `1 - nightFactor`
 * each frame, so the value here is the FULL-DAYTIME peak. Twilight smoothly
 * scales it down to 0.
 */
export const SHADOW_ALPHA = 0.22;
/** PIXI BlurFilter strength for soft edges. Set to 0 for hard edges. */
export const SHADOW_BLUR_STRENGTH = 4;
/**
 * How far OUTSIDE the foundation bounds the arc endpoints sit, expressed as
 * a fraction of the bounds dimensions. Same constant rationale as the
 * previous side-face renderer — keeps the light off the wall vertices at
 * sunrise / sunset so corner walls don't degenerate.
 */
export const SHADOW_LIGHT_OFFSET_RATIO = 0.3;
/**
 * Multiplier for the arc apex height. The base apex sits at R above the
 * start↔end midpoint (where R = half the distance between sunrise and
 * sunset). Multiplying lifts the sun higher overhead so the shadows at
 * midday read as short and "directly down" rather than long and dramatic.
 */
export const SUN_HEIGHT_MULTIPLIER = 2.5;
/**
 * Shadow polygon far-edge length, as a multiple of the bounds diagonal.
 * Very short on purpose — interior shadows tuck right at the base of each
 * wall, like a contact shadow, instead of streaking across the floor. The
 * darker `SHADOW_ALPHA` above relies on this small footprint to stay
 * grounded.
 */
export const SHADOW_FAR_DISTANCE_RATIO = 0.025;

// ─── Light Position ─────────────────────────────────────────────────────────

interface FoundationBoundsExtents {
	xmin: number;
	ymin: number;
	xmax: number;
	ymax: number;
}

function foundationBounds(node: FoundationNode): FoundationBoundsExtents | null {
	if (!node.vertices?.length) return null;
	let xmin = Number.POSITIVE_INFINITY;
	let ymin = Number.POSITIVE_INFINITY;
	let xmax = Number.NEGATIVE_INFINITY;
	let ymax = Number.NEGATIVE_INFINITY;
	for (const v of node.vertices) {
		if (v.x < xmin) xmin = v.x;
		if (v.y < ymin) ymin = v.y;
		if (v.x > xmax) xmax = v.x;
		if (v.y > ymax) ymax = v.y;
	}
	return { xmin, ymin, xmax, ymax };
}

/**
 * For a given orientation, return the world-space corner that becomes the
 * rotated map's screen-NW (`start`, where the sun appears at workday open)
 * and screen-NE (`end`, where it appears at workday close). Each corner is
 * pushed outward by `SHADOW_LIGHT_OFFSET_RATIO` so the light doesn't sit on
 * a wall vertex at sunrise/sunset.
 */
function arcEndpoints(
	b: FoundationBoundsExtents,
	orientation: 0 | 90 | 180 | 270,
): { start: { x: number; y: number }; end: { x: number; y: number } } {
	const dx = (b.xmax - b.xmin) * SHADOW_LIGHT_OFFSET_RATIO;
	const dy = (b.ymax - b.ymin) * SHADOW_LIGHT_OFFSET_RATIO;
	switch (orientation) {
		case 90:
			return {
				start: { x: b.xmin - dx, y: b.ymax + dy },
				end: { x: b.xmin - dx, y: b.ymin - dy },
			};
		case 180:
			return {
				start: { x: b.xmax + dx, y: b.ymax + dy },
				end: { x: b.xmin - dx, y: b.ymax + dy },
			};
		case 270:
			return {
				start: { x: b.xmax + dx, y: b.ymin - dy },
				end: { x: b.xmax + dx, y: b.ymax + dy },
			};
		default:
			return {
				start: { x: b.xmin - dx, y: b.ymin - dy },
				end: { x: b.xmax + dx, y: b.ymin - dy },
			};
	}
}

/**
 * Compute the sun's world position at `progress` ∈ [0, 1] of the workday.
 * Traces a half-circle arc from `start` (progress 0) through the apex above
 * the start↔end midpoint (progress 0.5) to `end` (progress 1).
 *
 * Returns null when the foundation has no vertices.
 */
export function computeArcLightPos(
	node: FoundationNode,
	orientation: 0 | 90 | 180 | 270,
	progress: number,
): { x: number; y: number } | null {
	const bounds = foundationBounds(node);
	if (!bounds) return null;
	const { start, end } = arcEndpoints(bounds, orientation);
	const cx = (start.x + end.x) / 2;
	const cy = (start.y + end.y) / 2;
	const sx = end.x - start.x;
	const sy = end.y - start.y;
	const len = Math.sqrt(sx * sx + sy * sy);
	if (len < 0.001) return { x: cx, y: cy };
	const ux = sx / len;
	const uy = sy / len;
	// Outward perpendicular: rotate `u` 90° CCW so it points "above" the
	// start→end line in the rotated map's frame. For orientation=0 this is
	// (0, -1) — straight up in y-down world coords, i.e., away from the
	// building's top edge.
	const px = uy;
	const py = -ux;
	const r = len / 2;
	const clamped = Math.max(0, Math.min(1, progress));
	const theta = Math.PI * (1 - clamped); // π at progress=0 → 0 at progress=1
	const cos = Math.cos(theta);
	const sin = Math.sin(theta);
	// Apex height scaled by SUN_HEIGHT_MULTIPLIER. The cos term (along the
	// start→end axis) is unscaled so the sun still slides from start to end
	// at the same horizontal pace; only the perpendicular "rise" component
	// is lifted, which is what shortens midday shadows.
	const rise = r * SUN_HEIGHT_MULTIPLIER * sin;
	return {
		x: cx + r * cos * ux + rise * px,
		y: cy + r * cos * uy + rise * py,
	};
}

// ─── Shadow Rendering ───────────────────────────────────────────────────────

interface RenderDynamicShadowsOptions {
	doors: DoorInstance[];
	doorLengthPx: number;
	/** Windows on the wall graph. Treated as light-permitting gaps just like
	 *  doors — the wall segment under each window is excluded from shadow
	 *  casting, so beams of light stream through the glass. */
	windows: WindowInstance[];
	light: { x: number; y: number };
	/**
	 * Optional floor polygon. When provided, the shadow layer is clipped to
	 * the interior — exterior walls whose shadows would project past the
	 * building footprint are silently clipped, which is what stops the
	 * "shadows clashing on the cream background" effect.
	 */
	floorPolygon?: FloorPoint[] | null;
}

/**
 * Build the cast-shadow geometry for the foundation graph into `container`.
 *
 * Structure (bottom-to-top inside `container`):
 *
 *   container (alpha = SHADOW_ALPHA × dayWeight, set by the hook)
 *     ├── inner (BlurFilter for soft edges)
 *     │     └── shadowGeom: ONE Graphics drawing the geometric UNION of
 *     │                     every wall fan (computed via `polygon-clipping`)
 *     └── mask: floor polygon (sharp clip to the building interior)
 *
 * The union approach is the right model for "walls block other walls'
 * shadows": a floor pixel behind two opaque walls is in one wall's shadow,
 * not two, so the rendered geometry should contain no overlap. The union
 * produces exactly that — a single (multi-)polygon with no self-overlap —
 * so source-over blending physically cannot compound at junctions.
 *
 * Caller does NOT pre-clear the container — we handle teardown of the
 * previous frame's children and the previous floor mask here.
 */
export function renderDynamicShadows(
	container: PIXI.Container,
	node: FoundationNode,
	options: RenderDynamicShadowsOptions,
): void {
	// Detach + destroy any previous mask before we wipe children (PIXI keeps
	// a separate reference on `container.mask`; clearing children alone
	// leaves a dangling pointer that breaks subsequent composites).
	if (container.mask) {
		const prev = container.mask as PIXI.Container;
		container.mask = null;
		if (!prev.destroyed) prev.destroy({ children: true });
	}
	clearContainer(container);

	if (!node.edges?.length || !node.vertices?.length) return;

	const bounds = foundationBounds(node);
	if (!bounds) return;
	const diag = Math.sqrt((bounds.xmax - bounds.xmin) ** 2 + (bounds.ymax - bounds.ymin) ** 2);
	const farDist = diag * SHADOW_FAR_DISTANCE_RATIO;

	const vertexMap = new Map<string, { x: number; y: number }>();
	for (const v of node.vertices) {
		vertexMap.set(v.id, { x: v.x, y: v.y });
	}

	const light = options.light;
	const projectFromLight = (x: number, y: number): { x: number; y: number } => {
		const dx = x - light.x;
		const dy = y - light.y;
		const len = Math.sqrt(dx * dx + dy * dy);
		if (len < 0.001) return { x, y };
		return {
			x: x + (dx / len) * farDist,
			y: y + (dy / len) * farDist,
		};
	};

	// ── Build wall-fan polygons (one per wall sub-segment) ───────────────
	// Each fan is a closed CCW quad (light projects the wall AWAY from the
	// sun, so [a, b, bFar, aFar] goes counter-clockwise when the world is
	// y-down and we're projecting into the building interior). Closed rings
	// — first point repeated — is the canonical form `polygon-clipping`
	// expects.
	const fans: Polygon[] = [];
	for (const edge of node.edges) {
		const from = vertexMap.get(edge.from);
		const to = vertexMap.get(edge.to);
		if (!from || !to) continue;

		const subSegs = splitSegmentAroundDoorsAndWindows(
			{ x1: from.x, y1: from.y, x2: to.x, y2: to.y },
			options.doors,
			options.windows,
			options.doorLengthPx,
		);

		for (const sub of subSegs) {
			const ax = sub.x1;
			const ay = sub.y1;
			const bx = sub.x2;
			const by = sub.y2;
			if (Math.hypot(bx - ax, by - ay) < 0.5) continue; // skip degenerate
			const aFar = projectFromLight(ax, ay);
			const bFar = projectFromLight(bx, by);
			// Normalize each fan to CCW-math before the union so the
			// clipping library never sees a mix of windings — that was the
			// cause of the inverted-fill bug.
			const ring = ensureCCW([
				[ax, ay],
				[bx, by],
				[bFar.x, bFar.y],
				[aFar.x, aFar.y],
				[ax, ay],
			]);
			fans.push([ring]);
		}
	}
	if (fans.length === 0) return;

	// ── Union the fans into one (multi-)polygon ──────────────────────────
	// This is the structural no-compounding fix: the rendered geometry
	// physically contains no overlapping regions, so source-over blending
	// can't darken at junctions. Also matches the right physical model —
	// walls are opaque, so the floor behind a wall is already in shadow
	// and a second wall projecting "through" it is redundant; the union
	// expresses exactly that without needing to clip individual fans
	// against each other.
	let merged: MultiPolygon;
	try {
		merged = polygonClipping.union(fans[0], ...fans.slice(1));
	} catch {
		// Library is robust but can throw on extremely degenerate input.
		// Fall back to drawing each fan separately — visible compounding at
		// overlaps is a far smaller failure mode than invisible shadows.
		merged = fans;
	}
	if (merged.length === 0) return;

	// ── Draw the union with hole-aware fills ─────────────────────────────
	// PIXI v8's public Graphics API does NOT treat extra `.poly()` calls as
	// holes — they're independent shapes that ALL get filled by a single
	// `.fill()`. To carve holes out of a fill, the API is:
	//
	//   graphics.poly(outerPoints).fill(...)
	//   graphics.poly(holePoints).cut()   // ← subtracts from the prior fill
	//
	// (The SVG parser in PIXI uses the same pattern for paths with even-odd
	// fill rule, see `SVGParser.js`.) That's why the earlier version
	// rendered the entire union solid — every "hole" was being filled too.
	const shadowGeom = new PIXI.Graphics();
	shadowGeom.label = "dynamic_shadows_geometry";

	const ringToPoints = (ring: Ring): { x: number; y: number }[] => {
		// Drop the duplicated closing vertex — PIXI's `poly` closes implicitly.
		const out: { x: number; y: number }[] = [];
		for (let i = 0; i < ring.length - 1; i++) {
			out.push({ x: ring[i][0], y: ring[i][1] });
		}
		return out;
	};

	for (const polygon of merged) {
		if (polygon.length === 0) continue;

		const outer = polygon[0];
		if (outer.length < 4) continue;
		shadowGeom.poly(ringToPoints(outer));
		shadowGeom.fill({ color: 0x000000, alpha: 1 });

		for (let i = 1; i < polygon.length; i++) {
			const hole = polygon[i];
			if (hole.length < 4) continue;
			shadowGeom.poly(ringToPoints(hole));
			shadowGeom.cut();
		}
	}

	// Inner container hosts the BlurFilter so the floor mask on the outer
	// container can clip the BLURRED shadow output. PIXI v8 is finicky
	// about mask + filter on the SAME container; nesting is the safe call.
	const inner = new PIXI.Container();
	inner.label = "dynamic_shadows_inner";
	if (SHADOW_BLUR_STRENGTH > 0) {
		const resolution = Math.min(globalThis.devicePixelRatio ?? 1, 2);
		inner.filters = [
			new PIXI.BlurFilter({
				strength: SHADOW_BLUR_STRENGTH,
				quality: 4,
				resolution,
			}),
		];
	}
	inner.addChild(shadowGeom);
	container.addChild(inner);

	// Sharp floor clip — keeps the shadow inside the building outline.
	if (options.floorPolygon && options.floorPolygon.length >= 3) {
		const floorMask = new PIXI.Graphics();
		floorMask.label = "dynamic_shadows_floor_mask";
		floorMask.poly(options.floorPolygon);
		floorMask.fill({ color: 0xffffff });
		container.addChild(floorMask);
		container.mask = floorMask;
	}
}

/**
 * One-time configuration for the dynamic-shadows layer. Disables pointer
 * events; the container alpha is driven per-frame by `useDynamicShadows` so
 * twilight can crossfade the layer in and out smoothly.
 */
export function configureDynamicShadowsLayer(container: PIXI.Container): void {
	container.eventMode = "none";
}
