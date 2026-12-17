/**
 * Wall geometry — the renderer-agnostic half of wall drawing.
 *
 * `buildWallPolylines` turns a FoundationNode (+ doors) into an ordered list
 * of stroke runs: each run is a color + width + a set of polylines. A renderer
 * only has to walk that list issuing moveTo / lineTo / closePath / stroke — no
 * graph walking, no door math, no miter reasoning.
 *
 * Chain construction, the interior-end fitting at exterior vertices (trim to
 * the inner face, or the flush offset for a collinear continuation), door-gap
 * splitting, the closed-loop wrap merge and the highlight overlays all live
 * here. Interior runs are emitted BEFORE exterior runs so exterior strokes
 * paint on top at shared geometry.
 */

import { WALL_GAP_SNAP_THRESHOLD } from "../constants";
import { DEFAULT_MAP_METRICS, type WallType } from "../metrics";
import { pointInPolygon } from "../sections/geometry";
import type { Point } from "../types";
import type { DoorInstance, FoundationNode, WindowInstance } from "./types";

// ─── Segment types ──────────────────────────────────────────────────────────

export interface WallSegment {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
}

/** Pre-computed vertex position lookup */
export type VertexMap = Map<string, { x: number; y: number }>;

/** Pre-computed edge endpoint lookup */
export type EdgeMap = Map<string, { from: { x: number; y: number }; to: { x: number; y: number } }>;

/** Pre-computed doors grouped by edge ID for O(1) lookup */
export type DoorsByEdgeMap = Map<string, DoorInstance[]>;

// ─── Door / window gap splitting ────────────────────────────────────────────

/**
 * Interpolate a sub-segment of a wall segment between t values.
 */
export function interpolateSegment(seg: WallSegment, t1: number, t2: number): WallSegment {
	return {
		x1: seg.x1 + (seg.x2 - seg.x1) * t1,
		y1: seg.y1 + (seg.y2 - seg.y1) * t1,
		x2: seg.x1 + (seg.x2 - seg.x1) * t2,
		y2: seg.y1 + (seg.y2 - seg.y1) * t2,
	};
}

/**
 * Collect the [t0, t1] parameter ranges a wall segment loses to doors. A
 * door's own `length` wins over `doorLengthPx`.
 */
export function collectDoorGaps(
	seg: WallSegment,
	doors: DoorInstance[],
	doorLengthPx: number,
): Array<[number, number]> {
	const dx = seg.x2 - seg.x1;
	const dy = seg.y2 - seg.y1;
	const edgeLen = Math.sqrt(dx * dx + dy * dy);
	if (edgeLen === 0) return [];

	const gaps: Array<[number, number]> = [];

	for (const door of doors) {
		const px = door.x - seg.x1;
		const py = door.y - seg.y1;
		const t = (px * dx + py * dy) / (edgeLen * edgeLen);

		if (t < -0.05 || t > 1.05) continue;

		const projX = seg.x1 + t * dx;
		const projY = seg.y1 + t * dy;
		const perpDist = Math.sqrt((door.x - projX) ** 2 + (door.y - projY) ** 2);
		if (perpDist > WALL_GAP_SNAP_THRESHOLD) continue;

		const halfT = (door.length ?? doorLengthPx) / 2 / edgeLen;
		const clampedT = Math.max(0, Math.min(1, t));
		gaps.push([Math.max(0, clampedT - halfT), Math.min(1, clampedT + halfT)]);
	}

	return gaps;
}

/**
 * Collect the [t0, t1] parameter ranges a wall segment loses to windows.
 */
export function collectWindowGaps(
	seg: WallSegment,
	windows: WindowInstance[],
): Array<[number, number]> {
	const dx = seg.x2 - seg.x1;
	const dy = seg.y2 - seg.y1;
	const edgeLenSq = dx * dx + dy * dy;
	if (edgeLenSq === 0) return [];

	const gaps: Array<[number, number]> = [];

	for (const w of windows) {
		// Project both window endpoints onto the segment. Window endpoints are
		// stored already-snapped to a wall, so for the wall the window lives
		// on the perpendicular distance is ~0; for any other wall it'll
		// exceed the snap threshold and we'll skip it.
		const t1 = ((w.x1 - seg.x1) * dx + (w.y1 - seg.y1) * dy) / edgeLenSq;
		const t2 = ((w.x2 - seg.x1) * dx + (w.y2 - seg.y1) * dy) / edgeLenSq;

		if (t1 < -0.05 && t2 < -0.05) continue;
		if (t1 > 1.05 && t2 > 1.05) continue;

		const proj1X = seg.x1 + t1 * dx;
		const proj1Y = seg.y1 + t1 * dy;
		const proj2X = seg.x1 + t2 * dx;
		const proj2Y = seg.y1 + t2 * dy;
		const perp1 = Math.sqrt((w.x1 - proj1X) ** 2 + (w.y1 - proj1Y) ** 2);
		const perp2 = Math.sqrt((w.x2 - proj2X) ** 2 + (w.y2 - proj2Y) ** 2);
		// Both endpoints must hug this wall — anything farther is a window
		// on a different wall that we shouldn't gap here.
		if (perp1 > WALL_GAP_SNAP_THRESHOLD || perp2 > WALL_GAP_SNAP_THRESHOLD) continue;

		const lo = Math.max(0, Math.min(1, Math.min(t1, t2)));
		const hi = Math.max(0, Math.min(1, Math.max(t1, t2)));
		if (hi > lo) gaps.push([lo, hi]);
	}

	return gaps;
}

/**
 * Subtract gap ranges from a segment, returning the surviving sub-segments.
 */
export function applyGapsToSegment(seg: WallSegment, gaps: Array<[number, number]>): WallSegment[] {
	if (gaps.length === 0) return [seg];

	gaps.sort((a, b) => a[0] - b[0]);

	const result: WallSegment[] = [];
	let cursor = 0;
	for (const [gapStart, gapEnd] of gaps) {
		if (cursor < gapStart) {
			result.push(interpolateSegment(seg, cursor, gapStart));
		}
		cursor = gapEnd;
	}
	if (cursor < 1) {
		result.push(interpolateSegment(seg, cursor, 1));
	}
	return result;
}

/**
 * Split a wall segment around any doors that sit on it.
 * Returns sub-segments that exclude door gap regions.
 */
export function splitSegmentAroundDoors(
	seg: WallSegment,
	doors: DoorInstance[],
	doorLengthPx = DEFAULT_MAP_METRICS.doorLength.default,
): WallSegment[] {
	const gaps = collectDoorGaps(seg, doors, doorLengthPx);
	return applyGapsToSegment(seg, gaps);
}

/**
 * Split a wall segment around BOTH door and window gaps. Used by the dynamic
 * shadow renderer so light streams through windows the same way it does
 * through doors — visually, glass casts no shadow. Walls themselves still use
 * the door-only splitter (`splitSegmentAroundDoors`) because windows are
 * drawn as glass on top of the wall stroke, not as gaps in it.
 */
export function splitSegmentAroundDoorsAndWindows(
	seg: WallSegment,
	doors: DoorInstance[],
	windows: WindowInstance[],
	doorLengthPx = DEFAULT_MAP_METRICS.doorLength.default,
): WallSegment[] {
	const gaps = [...collectDoorGaps(seg, doors, doorLengthPx), ...collectWindowGaps(seg, windows)];
	return applyGapsToSegment(seg, gaps);
}

// ─── Lookups ────────────────────────────────────────────────────────────────

/**
 * Build vertex position lookup from foundation vertices.
 * Call once per frame and pass to all renderers.
 */
export function buildVertexMap(node: FoundationNode): VertexMap {
	const map: VertexMap = new Map();
	if (node.vertices) {
		for (const vertex of node.vertices) {
			map.set(vertex.id, { x: vertex.x, y: vertex.y });
		}
	}
	return map;
}

/**
 * Build edge endpoint lookup from foundation edges + vertex map.
 * Call once per frame and pass to all renderers.
 */
export function buildEdgeMap(node: FoundationNode, vertexMap: VertexMap): EdgeMap {
	const map: EdgeMap = new Map();
	if (node.edges) {
		for (const edge of node.edges) {
			const from = vertexMap.get(edge.from);
			const to = vertexMap.get(edge.to);
			if (from && to) {
				map.set(edge.id, { from, to });
			}
		}
	}
	return map;
}

// ─── Edge chain construction ────────────────────────────────────────────────

export interface WallChain {
	/** Ordered vertex IDs along the chain. For closed chains, last === first. */
	vertexIds: string[];
	/** Ordered edge IDs, length === vertexIds.length - 1. */
	edgeIds: string[];
	/** True when the chain forms a closed loop (first vertex === last vertex). */
	closed: boolean;
}

/**
 * Build maximal same-type chains from the foundation edge graph.
 *
 * A chain walks through vertices whose **same-type** degree is exactly 2 — those
 * are pass-through joints where two segments form one continuous wall. Chains
 * terminate at leaves (degree 1), junctions (degree ≥ 3), or close back to
 * their starting vertex.
 */
export function buildChainsByType(node: FoundationNode): {
	exterior: WallChain[];
	interior: WallChain[];
} {
	const result = { exterior: [] as WallChain[], interior: [] as WallChain[] };
	if (!node.edges?.length || !node.vertices?.length) return result;

	for (const type of ["exterior", "interior"] as const) {
		type AdjEntry = { edgeId: string; otherV: string };
		const adj = new Map<string, AdjEntry[]>();
		for (const edge of node.edges) {
			if (edge.type !== type) continue;
			const fromList = adj.get(edge.from) ?? [];
			fromList.push({ edgeId: edge.id, otherV: edge.to });
			adj.set(edge.from, fromList);
			const toList = adj.get(edge.to) ?? [];
			toList.push({ edgeId: edge.id, otherV: edge.from });
			adj.set(edge.to, toList);
		}

		const visited = new Set<string>();
		const chains: WallChain[] = [];

		const walkFrom = (startV: string, startEdgeId: string, startOtherV: string): WallChain => {
			const vertexIds = [startV];
			const edgeIds: string[] = [];
			let curEdgeId: string | null = startEdgeId;
			let curV: string | null = startOtherV;
			while (curEdgeId && !visited.has(curEdgeId)) {
				visited.add(curEdgeId);
				edgeIds.push(curEdgeId);
				vertexIds.push(curV as string);
				if (curV === startV) {
					return { vertexIds, edgeIds, closed: true };
				}
				const nextAdj: AdjEntry[] = adj.get(curV as string) ?? [];
				if (nextAdj.length !== 2) break;
				const continuation: AdjEntry | undefined = nextAdj.find(
					(a: AdjEntry) => a.edgeId !== curEdgeId && !visited.has(a.edgeId),
				);
				if (!continuation) break;
				curEdgeId = continuation.edgeId;
				curV = continuation.otherV;
			}
			return { vertexIds, edgeIds, closed: false };
		};

		// First pass: start from every non-degree-2 vertex (leaves + junctions).
		// Each unvisited edge at that vertex spawns one chain.
		for (const [v, adjList] of adj) {
			if (adjList.length === 2) continue;
			for (const { edgeId, otherV } of adjList) {
				if (visited.has(edgeId)) continue;
				chains.push(walkFrom(v, edgeId, otherV));
			}
		}

		// Second pass: any unvisited edges left belong to closed loops where every
		// vertex is degree-2. Pick any starting vertex on each remaining loop.
		for (const [v, adjList] of adj) {
			if (adjList.length !== 2) continue;
			const unvisited = adjList.find((a) => !visited.has(a.edgeId));
			if (!unvisited) continue;
			chains.push(walkFrom(v, unvisited.edgeId, unvisited.otherV));
		}

		result[type] = chains;
	}

	return result;
}

/**
 * Collect the ids of every vertex touched by at least one exterior edge.
 * Interior chain endpoints landing on one of these are trimmed inward by
 * half the exterior wall thickness (see `buildWallPolylines`).
 */
export function collectExteriorVertices(node: FoundationNode): Set<string> {
	const exteriorVertices = new Set<string>();
	for (const edge of node.edges ?? []) {
		if (edge.type === "exterior") {
			exteriorVertices.add(edge.from);
			exteriorVertices.add(edge.to);
		}
	}
	return exteriorVertices;
}

// ─── Polyline description ───────────────────────────────────────────────────

/** One continuous subpath. `closed` asks the renderer for a closePath(). */
export interface WallPolyline {
	points: Point[];
	closed: boolean;
}

/**
 * One stroke call's worth of geometry: every polyline here shares a color and
 * a width. Runs are emitted in paint order (interior chains first).
 */
export interface WallStrokeRun {
	type: "exterior" | "interior";
	/** Stroke width in world px: the floor's thickness for this wall type. */
	widthPx: number;
	/** Lowercased hex color string, e.g. "#cfc2ab". */
	color: string;
	polylines: WallPolyline[];
	/**
	 * Stroke line cap. Joins are ALWAYS round (every corner inside a polyline
	 * is rounded with radius widthPx / 2, on both renderers). Base wall bodies
	 * get `round` caps so free ends are rounded too; highlight OVERLAYS get
	 * `butt` caps so a selected or active-type edge ends flat at its vertex
	 * instead of spilling a half-width semicircle onto the neighbouring edge.
	 */
	lineCap: "round" | "butt";
	/**
	 * Polygons to FILL in `color` after the polylines are stroked — the
	 * junction caps where three or more same-type walls meet. With round caps
	 * the pie-shaped notch between two chain ends is already covered by their
	 * end discs, so these are belt-and-braces; a renderer still fills each
	 * polygon with the run's color and nothing else.
	 */
	fills?: Point[][];
}

export interface BuildWallPolylinesOptions {
	/**
	 * Per-edge highlight color (selection). An edge whose color differs from
	 * the foundation's `strokeColor` is painted as an EXTRA run on top of its
	 * chain's continuous base run — the base polyline is never split, so the
	 * miter under a highlighted edge survives. Defaults to the base color.
	 */
	edgeColor?: (edgeId: string, edgeType: "exterior" | "interior") => string;
	/**
	 * The floor's interior outline in world px. Decides which side of an
	 * exterior wall is "inside" when an interior wall continues collinearly
	 * from an exterior vertex (that interior segment is offset to sit flush
	 * with the exterior INNER face). Without it the closed exterior loop is
	 * used, and failing that the centroid of the exterior vertices.
	 */
	floorPolygon?: Point[] | null;
	/** Wall thickness by type in world px. Absent = the default metrics. */
	wallThickness?: Record<WallType, number>;
}

/** cos(5°) — two directions closer than this count as the same line. */
const COLLINEAR_DOT = 0.996;

/**
 * Turn a foundation graph into renderer-agnostic wall geometry.
 *
 * Applies, in order: chain building per wall type, interior-end fitting at
 * exterior vertices, door-gap splitting, the closed-loop wrap merge, and the
 * highlight overlays. Interior runs come first so exterior strokes paint over
 * them.
 */
export function buildWallPolylines(
	node: FoundationNode,
	doors: DoorInstance[],
	doorLengthPx: number,
	options: BuildWallPolylinesOptions = {},
): WallStrokeRun[] {
	if (!node.edges?.length || !node.vertices?.length) return [];

	const { exterior: extWidth, interior: intWidth } =
		options.wallThickness ?? DEFAULT_MAP_METRICS.wallThickness;
	const vertexMap = buildVertexMap(node);
	const chains = buildChainsByType(node);
	const exteriorDirsAt = collectExteriorDirections(node, vertexMap);
	const isInside = buildInsideTest(vertexMap, chains.exterior, options.floorPolygon);
	const centroid = exteriorCentroid(node, vertexMap);
	const interiorShift = computeInteriorShifts(node, vertexMap, exteriorDirsAt, {
		isInside,
		centroid,
		extWidth,
		intWidth,
	});

	const baseColor = node.strokeColor.toLowerCase();
	const edgeTypes = new Map<string, "exterior" | "interior">();
	for (const edge of node.edges) {
		edgeTypes.set(edge.id, edge.type);
	}
	const colorOf = (edgeId: string): string => {
		const type = edgeTypes.get(edgeId) ?? "exterior";
		return (options.edgeColor?.(edgeId, type) ?? node.strokeColor).toLowerCase();
	};

	const shared = {
		vertexMap,
		exteriorDirsAt,
		interiorShift,
		colorOf,
		baseColor,
		extWidth,
		doors,
		doorLengthPx,
	};

	const runs: WallStrokeRun[] = [];

	// Interior chains render first, exterior on top, so exterior strokes win
	// at any shared geometry. Each type's junction caps follow its chains.
	for (const chain of chains.interior) {
		runs.push(...buildChainRuns(chain, "interior", { ...shared, widthPx: intWidth }));
	}
	const interiorCaps = computeJunctionCaps(node, vertexMap, "interior", intWidth, interiorShift);
	if (interiorCaps.length > 0) {
		runs.push({
			type: "interior",
			widthPx: intWidth,
			color: baseColor,
			lineCap: "round",
			polylines: [],
			fills: interiorCaps,
		});
	}
	for (const chain of chains.exterior) {
		runs.push(...buildChainRuns(chain, "exterior", { ...shared, widthPx: extWidth }));
	}
	const exteriorCaps = computeJunctionCaps(node, vertexMap, "exterior", extWidth, null);
	if (exteriorCaps.length > 0) {
		runs.push({
			type: "exterior",
			widthPx: extWidth,
			color: baseColor,
			lineCap: "round",
			polylines: [],
			fills: exteriorCaps,
		});
	}

	return runs;
}

/** Miter spikes longer than this × half-width are beveled instead. */
const CAP_MITER_LIMIT = 4;

/**
 * Junction caps: the join polygon at every vertex where THREE OR MORE
 * same-type walls meet.
 *
 * Chains end at such a vertex with butt caps, and between two of those caps
 * there is a pie-shaped notch (owner screenshot: a Y of three walls with a
 * wedge missing below the node). This is the join every CAD / floor-plan tool
 * computes: walk the edges around the node in angular order and, for each
 * adjacent pair, intersect the two wall faces that bound the gap between
 * them — the miter point, at `h / sin(φ/2)` along the gap's bisector. A gap of
 * 180° or more has no miter (the faces are parallel or diverge away from the
 * node), so the polygon just passes through the two face points AT the node;
 * a very sharp gap would spike, so past `CAP_MITER_LIMIT` it is beveled the
 * same way. The resulting polygon is the union's own outline around the
 * node, filled in the wall color after that type's strokes. Degree-2 vertices
 * never need this: they are interior to a chain and mitered by the stroke.
 */
function computeJunctionCaps(
	node: FoundationNode,
	vertexMap: VertexMap,
	type: "exterior" | "interior",
	widthPx: number,
	shift: Map<string, Point> | null,
): Point[][] {
	const dirsAt = new Map<string, Point[]>();
	for (const edge of node.edges ?? []) {
		if (edge.type !== type) continue;
		const a = vertexMap.get(edge.from);
		const b = vertexMap.get(edge.to);
		if (!a || !b) continue;
		const len = Math.hypot(b.x - a.x, b.y - a.y);
		if (len < 0.001) continue;
		const ux = (b.x - a.x) / len;
		const uy = (b.y - a.y) / len;
		(dirsAt.get(edge.from) ?? dirsAt.set(edge.from, []).get(edge.from))?.push({ x: ux, y: uy });
		(dirsAt.get(edge.to) ?? dirsAt.set(edge.to, []).get(edge.to))?.push({ x: -ux, y: -uy });
	}

	const h = widthPx / 2;
	const caps: Point[][] = [];
	for (const [vid, dirs] of dirsAt) {
		if (dirs.length < 3) continue;
		const base = vertexMap.get(vid);
		if (!base) continue;
		const s = shift?.get(vid);
		const n = s ? { x: base.x + s.x, y: base.y + s.y } : base;

		const sorted = [...dirs].sort((p, q) => Math.atan2(p.y, p.x) - Math.atan2(q.y, q.x));
		const poly: Point[] = [];
		const push = (p: Point) => {
			const last = poly[poly.length - 1];
			if (!last || Math.abs(last.x - p.x) > 0.01 || Math.abs(last.y - p.y) > 0.01) poly.push(p);
		};
		for (let i = 0; i < sorted.length; i++) {
			const di = sorted[i];
			const dj = sorted[(i + 1) % sorted.length];
			// Gap angle from di to dj in the +angle direction, in (0, 2π].
			let phi = Math.atan2(dj.y, dj.x) - Math.atan2(di.y, di.x);
			if (phi <= 1e-9) phi += Math.PI * 2;
			// Faces bounding the gap: di's +90° side, dj's −90° side.
			const faceI = { x: n.x - di.y * h, y: n.y + di.x * h };
			const faceJ = { x: n.x + dj.y * h, y: n.y - dj.x * h };
			const halfSin = Math.sin(phi / 2);
			if (phi < Math.PI - 1e-6 && halfSin > 1e-6 && 1 / halfSin <= CAP_MITER_LIMIT) {
				const bx = di.x + dj.x;
				const by = di.y + dj.y;
				const bl = Math.hypot(bx, by);
				const reach = h / halfSin;
				push({ x: n.x + (bx / bl) * reach, y: n.y + (by / bl) * reach });
			} else {
				push(faceI);
				push(faceJ);
			}
		}
		if (poly.length >= 3) caps.push(poly);
	}
	return caps;
}

/** An exterior edge as seen from one of its vertices. */
interface ExteriorEdgeAtVertex {
	/** Unit direction leaving the vertex along the edge. */
	x: number;
	y: number;
	/** The edge's midpoint — where "which side is inside?" is unambiguous. */
	mid: Point;
}

/** Every exterior edge leaving each vertex. */
function collectExteriorDirections(
	node: FoundationNode,
	vertexMap: VertexMap,
): Map<string, ExteriorEdgeAtVertex[]> {
	const dirs = new Map<string, ExteriorEdgeAtVertex[]>();
	for (const edge of node.edges ?? []) {
		if (edge.type !== "exterior") continue;
		const a = vertexMap.get(edge.from);
		const b = vertexMap.get(edge.to);
		if (!a || !b) continue;
		const dx = b.x - a.x;
		const dy = b.y - a.y;
		const len = Math.sqrt(dx * dx + dy * dy);
		if (len < 0.001) continue;
		const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
		const fromList = dirs.get(edge.from) ?? [];
		fromList.push({ x: dx / len, y: dy / len, mid });
		dirs.set(edge.from, fromList);
		const toList = dirs.get(edge.to) ?? [];
		toList.push({ x: -dx / len, y: -dy / len, mid });
		dirs.set(edge.to, toList);
	}
	return dirs;
}

/**
 * "Is this point inside the building?" — the floor polygon when the caller
 * has one, else the closed exterior loops. `null` when neither exists (an
 * open outline with no floor polygon); callers fall back to the centroid.
 */
function buildInsideTest(
	vertexMap: VertexMap,
	exteriorChains: WallChain[],
	floorPolygon: Point[] | null | undefined,
): ((p: Point) => boolean) | null {
	if (floorPolygon && floorPolygon.length >= 3) {
		return (p) => pointInPolygon(p, floorPolygon);
	}
	const loops: Point[][] = [];
	for (const chain of exteriorChains) {
		if (!chain.closed) continue;
		const ring: Point[] = [];
		// Closed chains repeat the start vertex at the end — drop it.
		for (const vid of chain.vertexIds.slice(0, -1)) {
			const p = vertexMap.get(vid);
			if (p) ring.push(p);
		}
		if (ring.length >= 3) loops.push(ring);
	}
	if (loops.length === 0) return null;
	return (p) => loops.some((ring) => pointInPolygon(p, ring));
}

function exteriorCentroid(node: FoundationNode, vertexMap: VertexMap): Point | null {
	let sx = 0;
	let sy = 0;
	let n = 0;
	for (const vid of collectExteriorVertices(node)) {
		const p = vertexMap.get(vid);
		if (!p) continue;
		sx += p.x;
		sy += p.y;
		n += 1;
	}
	return n > 0 ? { x: sx / n, y: sy / n } : null;
}

/**
 * The flush offset for interior walls that continue an exterior wall's line.
 *
 * An interior wall is half as thick as an exterior one, so centred on the
 * same line it steps 8px on BOTH sides. Owner decision 2026-10-01: it sits
 * flush with the exterior INNER face instead (step on the outside only). The
 * offset is a property of the whole straight LINE, not of one chain: a
 * straight interior wall is cut into separate chains at every T-junction, and
 * shifting only the piece that touches the exterior vertex left an 8px jog at
 * each junction (owner screenshot). So this walks the line from the exterior
 * vertex through every vertex that continues it, whatever its degree, and
 * records one displacement per vertex. Interior chains resolve their points
 * through this map — including the perpendicular walls that T into the line,
 * which then meet it at the shifted position (their end moves 8px along
 * their own direction, inside the body either way). Exterior chains never
 * read it; the exterior vertex itself only moves for interior chains.
 */
function computeInteriorShifts(
	node: FoundationNode,
	vertexMap: VertexMap,
	exteriorDirsAt: Map<string, ExteriorEdgeAtVertex[]>,
	opts: {
		isInside: ((p: Point) => boolean) | null;
		centroid: Point | null;
		extWidth: number;
		intWidth: number;
	},
): Map<string, Point> {
	const shifts = new Map<string, Point>();
	const offset = (opts.extWidth - opts.intWidth) / 2;
	if (offset <= 0) return shifts;

	// Interior adjacency with unit directions leaving each vertex.
	type Leg = { edgeId: string; otherV: string; x: number; y: number };
	const legsAt = new Map<string, Leg[]>();
	for (const edge of node.edges ?? []) {
		if (edge.type !== "interior") continue;
		const a = vertexMap.get(edge.from);
		const b = vertexMap.get(edge.to);
		if (!a || !b) continue;
		const len = Math.hypot(b.x - a.x, b.y - a.y);
		if (len < 0.001) continue;
		const ux = (b.x - a.x) / len;
		const uy = (b.y - a.y) / len;
		(legsAt.get(edge.from) ?? legsAt.set(edge.from, []).get(edge.from))?.push({
			edgeId: edge.id,
			otherV: edge.to,
			x: ux,
			y: uy,
		});
		(legsAt.get(edge.to) ?? legsAt.set(edge.to, []).get(edge.to))?.push({
			edgeId: edge.id,
			otherV: edge.from,
			x: -ux,
			y: -uy,
		});
	}

	const walked = new Set<string>();
	for (const [vid, extDirs] of exteriorDirsAt) {
		for (const leg of legsAt.get(vid) ?? []) {
			if (walked.has(leg.edgeId)) continue;
			// Overlapping an exterior edge: hidden under it, no offset.
			if (extDirs.some((e) => e.x * leg.x + e.y * leg.y > COLLINEAR_DOT)) continue;
			const continued = extDirs.find((e) => e.x * leg.x + e.y * leg.y < -COLLINEAR_DOT);
			if (!continued) continue;

			const normal = { x: -leg.y, y: leg.x };
			// Probe beside the exterior edge's MIDPOINT, not the shared vertex: at
			// a junction both sides of the vertex can be inside the building, but
			// mid-wall exactly one side of an exterior wall is.
			const sign = insideSign(continued.mid, normal, opts);
			const shift = { x: normal.x * sign * offset, y: normal.y * sign * offset };

			// Walk the line: this vertex, then every vertex reached by an interior
			// edge that keeps the same direction. A vertex already shifted by an
			// earlier walk (the same line reached from its other end) stops it.
			let cur = vid;
			let next: Leg | undefined = leg;
			while (next) {
				if (shifts.has(cur)) break;
				shifts.set(cur, shift);
				walked.add(next.edgeId);
				cur = next.otherV;
				next = (legsAt.get(cur) ?? []).find(
					(l) => !walked.has(l.edgeId) && l.x * leg.x + l.y * leg.y > COLLINEAR_DOT,
				);
			}
			if (!shifts.has(cur)) shifts.set(cur, shift);
		}
	}

	return shifts;
}

interface ChainRunContext {
	vertexMap: VertexMap;
	/** The exterior edges leaving each vertex. */
	exteriorDirsAt: Map<string, ExteriorEdgeAtVertex[]>;
	/** Flush-offset displacement per vertex, applied to interior chains only. */
	interiorShift: Map<string, Point>;
	colorOf: (edgeId: string) => string;
	baseColor: string;
	/** Stroke width for this chain's wall type. */
	widthPx: number;
	/** Exterior wall thickness — needed for the interior end fitting. */
	extWidth: number;
	doors: DoorInstance[];
	doorLengthPx: number;
}

/**
 * Turn a single chain into stroke runs.
 *
 * - The whole chain is ONE base run in the base color, continuous through
 *   every corner so each gets a miter. Highlighted edges (a color other than
 *   the base) are emitted as extra runs painted on top.
 * - Door cuts break the current polyline; a new polyline starts after the gap.
 * - A closed chain is marked `closed` when nothing cut it (closePath gives the
 *   wrap-around vertex its miter); when a door did cut it, the last and first
 *   polylines are joined across the wrap-around vertex so that corner is
 *   interior to a polyline anyway — otherwise the loop's arbitrary start
 *   vertex ends up as two butt caps and an empty square at the outer corner.
 * - Interior chains resolve their points through `interiorShift` (the flush
 *   offset for lines that continue an exterior wall — see
 *   `computeInteriorShifts`), and an open interior chain whose end lands on
 *   an exterior vertex at an angle is trimmed so its butt end lies inside the
 *   exterior body, ending at the inner face.
 */
function buildChainRuns(
	chain: WallChain,
	type: "exterior" | "interior",
	ctx: ChainRunContext,
): WallStrokeRun[] {
	if (chain.edgeIds.length === 0) return [];

	const points: Point[] = [];
	for (const vid of chain.vertexIds) {
		const p = ctx.vertexMap.get(vid);
		if (!p) return [];
		const shift = type === "interior" ? ctx.interiorShift.get(vid) : undefined;
		points.push(shift ? { x: p.x + shift.x, y: p.y + shift.y } : { x: p.x, y: p.y });
	}
	if (points.length < 2) return [];

	if (type === "interior" && !chain.closed) {
		trimInteriorEnd(points, chain.vertexIds, "start", ctx);
		trimInteriorEnd(points, chain.vertexIds, "end", ctx);
	}

	const segCount = chain.edgeIds.length;
	const out: WallStrokeRun[] = [];

	// Base run: the whole chain, one color, continuous through every corner.
	const base = buildPolylines(points, 0, segCount - 1, ctx);
	if (chain.closed) closeLoop(base);
	out.push({
		type,
		widthPx: ctx.widthPx,
		color: ctx.baseColor,
		lineCap: "round",
		polylines: base.polylines,
	});

	// Highlight overlays: maximal stretches of consecutive edges sharing one
	// non-base color, painted after the base so they sit on top of it.
	let runStart = -1;
	let runColor = "";
	const flush = (end: number) => {
		if (runStart < 0) return;
		const overlay = buildPolylines(points, runStart, end, ctx);
		if (overlay.polylines.length > 0) {
			out.push({
				type,
				widthPx: ctx.widthPx,
				color: runColor,
				lineCap: "butt",
				polylines: overlay.polylines,
			});
		}
		runStart = -1;
	};
	for (let i = 0; i < segCount; i++) {
		const color = ctx.colorOf(chain.edgeIds[i]);
		if (color === ctx.baseColor) {
			flush(i - 1);
			continue;
		}
		if (runStart >= 0 && color !== runColor) flush(i - 1);
		if (runStart < 0) {
			runStart = i;
			runColor = color;
		}
	}
	flush(segCount - 1);

	return out;
}

interface PolylineBuild {
	polylines: WallPolyline[];
	/** True when a door cut removed geometry somewhere in the range. */
	breaks: boolean;
}

/** Door-split the segments `startSeg..endSeg` of `points` into polylines. */
function buildPolylines(
	points: Point[],
	startSeg: number,
	endSeg: number,
	ctx: ChainRunContext,
): PolylineBuild {
	const polylines: WallPolyline[] = [];
	let current: Point[] | null = null;
	let lastX = 0;
	let lastY = 0;
	let breaks = false;

	for (let i = startSeg; i <= endSeg; i++) {
		const p1 = points[i];
		const p2 = points[i + 1];
		const seg: WallSegment = { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
		const subSegs = splitSegmentAroundDoors(seg, ctx.doors, ctx.doorLengthPx);
		if (subSegs.length === 0) {
			// Whole segment swallowed by a door cut — break the polyline here.
			current = null;
			breaks = true;
			continue;
		}
		const hasCuts =
			subSegs.length > 1 ||
			Math.abs(subSegs[0].x1 - p1.x) > 0.01 ||
			Math.abs(subSegs[0].y1 - p1.y) > 0.01 ||
			Math.abs(subSegs[subSegs.length - 1].x2 - p2.x) > 0.01 ||
			Math.abs(subSegs[subSegs.length - 1].y2 - p2.y) > 0.01;
		if (hasCuts) breaks = true;

		for (const sub of subSegs) {
			const continuous =
				current !== null && Math.abs(sub.x1 - lastX) < 0.01 && Math.abs(sub.y1 - lastY) < 0.01;
			if (continuous && current) {
				current.push({ x: sub.x2, y: sub.y2 });
			} else {
				current = [
					{ x: sub.x1, y: sub.y1 },
					{ x: sub.x2, y: sub.y2 },
				];
				polylines.push({ points: current, closed: false });
			}
			lastX = sub.x2;
			lastY = sub.y2;
		}
	}

	return { polylines, breaks };
}

/**
 * Give a closed chain its wrap-around miter: an uncut loop closes with
 * closePath; a loop a door cut open is re-joined across the wrap vertex
 * (last polyline + first polyline) so that vertex is never a pair of caps.
 */
function closeLoop(build: PolylineBuild): void {
	const { polylines } = build;
	if (polylines.length === 1 && !build.breaks) {
		polylines[0].closed = true;
		return;
	}
	if (polylines.length < 2) return;
	const first = polylines[0];
	const last = polylines[polylines.length - 1];
	const head = first.points[0];
	const tail = last.points[last.points.length - 1];
	if (Math.abs(head.x - tail.x) < 0.01 && Math.abs(head.y - tail.y) < 0.01) {
		polylines[0] = { points: [...last.points, ...first.points.slice(1)], closed: false };
		polylines.pop();
	}
}

/**
 * Trim one end of an open interior chain that lands on an exterior vertex at
 * an angle, so its butt end sits inside the exterior body and the wall shows
 * from the inner face out.
 *
 * Measured from the vertex's ORIGINAL position (the flush offset may have
 * displaced it for this chain — a perpendicular wall into a displaced vertex
 * must still end at the exterior inner face, not 8px short of or past it).
 * `d` is the interior direction leaving the vertex. Against each exterior
 * edge direction `e` there:
 * - `d ≈ e`: the interior overlaps the exterior edge — exterior paints over
 *   it, nothing to do.
 * - `d ≈ -e`: the interior CONTINUES the exterior line — handled by the flush
 *   offset (`computeInteriorShifts`), nothing to do here.
 * - otherwise: reach along `d` is `(ext/2 − (w/2)·|cos θ|) / sin θ` — the far
 *   corner of the butt end exactly touches that edge's inner face. The
 *   smallest reach over the edges keeps the whole butt inside every body; the
 *   exterior stroke (painted later) hides the overlap.
 */
function trimInteriorEnd(
	points: Point[],
	vertexIds: string[],
	which: "start" | "end",
	ctx: ChainRunContext,
): void {
	const endIdx = which === "start" ? 0 : points.length - 1;
	const step = which === "start" ? 1 : -1;
	const extDirs = ctx.exteriorDirsAt.get(vertexIds[endIdx]);
	if (!extDirs?.length) return;

	const v = ctx.vertexMap.get(vertexIds[endIdx]);
	const n = ctx.vertexMap.get(vertexIds[endIdx + step]);
	if (!v || !n) return;
	const len = Math.hypot(n.x - v.x, n.y - v.y);
	if (len < 0.001) return;
	const d = { x: (n.x - v.x) / len, y: (n.y - v.y) / len };

	if (extDirs.some((e) => Math.abs(e.x * d.x + e.y * d.y) > COLLINEAR_DOT)) return;

	let reach = Number.POSITIVE_INFINITY;
	for (const e of extDirs) {
		const cos = Math.abs(e.x * d.x + e.y * d.y);
		const sin = Math.sqrt(Math.max(0, 1 - cos * cos));
		if (sin < 0.05) continue;
		reach = Math.min(reach, (ctx.extWidth / 2 - (ctx.widthPx / 2) * cos) / sin);
	}
	if (!Number.isFinite(reach) || reach <= 0) return;
	reach = Math.min(reach, Math.max(0, len - 1));
	points[endIdx] = { x: v.x + d.x * reach, y: v.y + d.y * reach };
}

/** +1 when `normal` points into the building from `at` (an exterior edge
 * midpoint), else -1. Probes one wall thickness out — past the wall's own
 * body on either side. */
function insideSign(
	at: Point,
	normal: Point,
	opts: { isInside: ((p: Point) => boolean) | null; centroid: Point | null; extWidth: number },
): 1 | -1 {
	const probe = opts.extWidth;
	if (opts.isInside) {
		const plus = opts.isInside({ x: at.x + normal.x * probe, y: at.y + normal.y * probe });
		const minus = opts.isInside({ x: at.x - normal.x * probe, y: at.y - normal.y * probe });
		if (plus !== minus) return plus ? 1 : -1;
	}
	if (opts.centroid) {
		const toCentroid = (opts.centroid.x - at.x) * normal.x + (opts.centroid.y - at.y) * normal.y;
		return toCentroid >= 0 ? 1 : -1;
	}
	return 1;
}
