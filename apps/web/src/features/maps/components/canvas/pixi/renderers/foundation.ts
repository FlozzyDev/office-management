/**
 * The ONE wall renderer for PixiJS — viewer, admin and foundation edit mode.
 *
 * The GEOMETRY (chain building, interior-end fitting, door-gap splitting,
 * closed-loop wrap merge, highlight overlays) lives in `@app/map-core` —
 * `buildWallPolylines` returns an ordered list of stroke runs and this file
 * only issues PIXI moveTo / lineTo / closePath / stroke calls. Edit mode adds
 * vertex handles on a separate layer (`foundation-edit.ts`) and never draws
 * wall bodies of its own, so walls look the same in every mode.
 */

import { clearContainer } from "../utils/clear-container";
import { buildWallPolylines, hexToNumber, resolveDoorLength } from "@app/map-core";
import type { DoorInstance, FoundationNode, MapMetrics } from "@app/map-core";

import * as PIXI from "pixi.js";
import { hashString } from "./floor-polygon";

/** Blue highlight for the active wall drawing type in foundation edit mode —
 * painted as an overlay run on top of the base walls, so the user can see
 * which type the pen is on without the bodies changing shape. */
const ACTIVE_TYPE_COLOR = "#3b82f6";

// ─── Re-exported wall geometry (lives in @app/map-core) ─────────────────

export {
	splitSegmentAroundDoors,
	splitSegmentAroundDoorsAndWindows,
	buildVertexMap,
	buildEdgeMap,
} from "@app/map-core";
export type { WallSegment, VertexMap, EdgeMap, DoorsByEdgeMap } from "@app/map-core";

// ─── Wall Graphics Cache ────────────────────────────────────────────────────

let cachedWallsGraphics: PIXI.Graphics | null = null;
let cachedWallsHash: string | null = null;

export function clearWallsCache(): void {
	if (cachedWallsGraphics) {
		cachedWallsGraphics.destroy();
		cachedWallsGraphics = null;
	}
	cachedWallsHash = null;
}

// ─── Unified Wall Rendering (Viewer + Admin) ────────────────────────────────

/**
 * Compute a cache hash from foundation data + doors.
 */
function computeWallsHash(
	node: FoundationNode,
	doors: DoorInstance[],
	floorIdentity: string,
	floorPolygon: Array<{ x: number; y: number }> | null | undefined,
	metrics: MapMetrics,
): string {
	// Floor identity prevents cross-floor hash collisions (two floors with
	// identical wall geometry would otherwise share a cache key and the second
	// floor would render the first floor's cached Graphics).
	const parts: string[] = [`floor:${floorIdentity}`];
	for (const v of node.vertices ?? []) {
		parts.push(`${v.x},${v.y}`);
	}
	for (const e of node.edges ?? []) {
		parts.push(`${e.from}-${e.to}-${e.type}`);
	}
	parts.push(node.strokeColor);
	parts.push(`w${metrics.wallThickness.exterior}:${metrics.wallThickness.interior}`);
	for (const d of doors) {
		parts.push(`d${d.x.toFixed(1)}:${d.y.toFixed(1)}:${resolveDoorLength(metrics, d)}`);
	}
	// The floor polygon decides which side is "inside" for the flush interior
	// offset — a different outline can move an interior wall by 16px.
	for (const p of floorPolygon ?? []) {
		parts.push(`f${p.x},${p.y}`);
	}
	return hashString(parts.join("|"));
}

interface RenderWallsOptions {
	doors: DoorInstance[];
	metrics: MapMetrics;
	/** Stable identity for the current floor — prevents cross-floor hash collisions. */
	floorIdentity: string;
	/** The floor's interior outline — "inside" for the flush interior offset. */
	floorPolygon?: Array<{ x: number; y: number }> | null;
	/** Foundation edit mode: edges of this type get the blue highlight overlay. */
	wallDrawingMode?: "exterior" | "interior" | null;
}

/**
 * Render walls from the foundation graph — unified for viewer and admin modes.
 * Always uses rounded/polished style. Supports door gaps. Dynamic shadows
 * (live mode only) are drawn on a separate `dynamicShadows` layer below this
 * one — see `renderers/dynamic-shadows.ts`.
 */
export function renderWalls(
	container: PIXI.Container,
	node: FoundationNode,
	options: RenderWallsOptions,
): void {
	clearContainer(container);

	if (!node.edges?.length || !node.vertices?.length) {
		// Foundation transitioned to empty — destroy the module-level cache so
		// the next non-empty render rebuilds from scratch and a stale Graphics
		// object can't survive into a different floor's render.
		if (cachedWallsGraphics) {
			cachedWallsGraphics.destroy();
			cachedWallsGraphics = null;
		}
		cachedWallsHash = null;
		return;
	}

	const { doors, metrics } = options;

	const drawingMode = options.wallDrawingMode ?? null;

	// ── Check cache (skip when any highlight is active) ──
	const wallHash = computeWallsHash(
		node,
		doors,
		options.floorIdentity,
		options.floorPolygon,
		metrics,
	);
	const hasPerEdgeRendering = drawingMode != null;
	if (!hasPerEdgeRendering && cachedWallsHash === wallHash && cachedWallsGraphics) {
		const cloned = cachedWallsGraphics.clone();
		container.addChild(cloned);
		return;
	}

	const graphics = new PIXI.Graphics();
	graphics.label = "walls_vector";

	// Highlights (the active drawing type) are overlay
	// runs map-core paints on top of each chain's continuous base run, so the
	// miter under a highlighted edge survives.
	const runs = buildWallPolylines(node, doors, metrics.doorLength.default, {
		wallThickness: metrics.wallThickness,
		edgeColor: (_edgeId, edgeType) => {
			if (drawingMode != null && edgeType === drawingMode) return ACTIVE_TYPE_COLOR;
			return node.strokeColor;
		},
		floorPolygon: options.floorPolygon,
	});

	for (const run of runs) {
		const color = hexToNumber(run.color);
		if (run.polylines.length > 0) {
			for (const polyline of run.polylines) {
				const [first, ...rest] = polyline.points;
				if (!first) continue;
				graphics.moveTo(first.x, first.y);
				for (const point of rest) {
					graphics.lineTo(point.x, point.y);
				}
				// Closed-loop join at the wrap-around vertex needs an explicit
				// closePath (caps would otherwise meet at the corner instead of a join).
				if (polyline.closed) graphics.closePath();
			}
			// Round joins everywhere; the cap comes from map-core (round bodies,
			// butt highlight overlays) — see `WallStrokeRun.lineCap`.
			graphics.stroke({ width: run.widthPx, color, cap: run.lineCap, join: "round" });
		}
		// Junction caps: the join polygon where 3+ same-type walls meet.
		for (const polygon of run.fills ?? []) {
			graphics.poly(
				polygon.flatMap((p) => [p.x, p.y]),
				true,
			);
			graphics.fill({ color });
		}
	}

	// ── Cache the Graphics (only when no per-edge rendering) ──
	if (!hasPerEdgeRendering) {
		if (cachedWallsGraphics) {
			cachedWallsGraphics.destroy();
		}
		cachedWallsGraphics = graphics.clone();
		cachedWallsHash = wallHash;
	}

	container.addChild(graphics);
}
