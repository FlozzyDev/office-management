/**
 * Snapping for hand-drawn vertices (walls, zones, fillers).
 *
 * A new point is held to a 45° ray from the previous vertex and pulled
 * into line with other vertices that share its x or y. Results are whole
 * pixels.
 */

import type { Point } from "./types";

/** A line showing that the snapped point shares `axis` with the vertex `from`. */
export interface DrawGuide {
	axis: "x" | "y";
	value: number;
	from: Point;
}

export interface DrawSnapResult {
	x: number;
	y: number;
	guides: DrawGuide[];
}

export interface DrawSnapOptions {
	/** Previous vertex of the path being drawn. */
	anchor?: Point | null;
	/** Vertices the point may line up with. */
	vertices?: ReadonlyArray<Point>;
	/** Alignment reach in map pixels. */
	tolerance?: number;
	/** Hold the segment from `anchor` to a multiple of 45°. */
	constrainAngle?: boolean;
}

const DIRECTIONS: ReadonlyArray<readonly [number, number]> = [
	[1, 0],
	[1, 1],
	[0, 1],
	[-1, 1],
	[-1, 0],
	[-1, -1],
	[0, -1],
	[1, -1],
];

function directionOf(from: Point, to: Point): readonly [number, number] {
	const step = Math.round(Math.atan2(to.y - from.y, to.x - from.x) / (Math.PI / 4));
	return DIRECTIONS[((step % 8) + 8) % 8];
}

/** The point `t` whole pixels per axis along a 45° ray from `from`. */
function pointOnRay(from: Point, dir: readonly [number, number], t: number): Point {
	const steps = Math.max(0, Math.round(t));
	return { x: from.x + dir[0] * steps, y: from.y + dir[1] * steps };
}

/**
 * Project `to` onto the nearest 45° ray from `from`. The moving coordinates
 * land a whole number of pixels from `from`, so the angle is exact.
 */
export function constrainSegmentAngle(from: Point, to: Point): Point {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	if (dx === 0 && dy === 0) return { x: from.x, y: from.y };
	const dir = directionOf(from, to);
	const diagonal = dir[0] !== 0 && dir[1] !== 0;
	const t = diagonal ? (dx * dir[0] + dy * dir[1]) / 2 : dx * dir[0] + dy * dir[1];
	return pointOnRay(from, dir, t);
}

/**
 * Pull `point` onto the x and the y of the nearest vertices within
 * `tolerance`, each axis on its own.
 */
export function alignToVertices(
	point: Point,
	vertices: ReadonlyArray<Point>,
	tolerance: number,
): DrawSnapResult {
	let bestX: Point | null = null;
	let bestY: Point | null = null;
	for (const v of vertices) {
		const dx = Math.abs(v.x - point.x);
		const dy = Math.abs(v.y - point.y);
		if (dx <= tolerance && (!bestX || dx < Math.abs(bestX.x - point.x))) bestX = v;
		if (dy <= tolerance && (!bestY || dy < Math.abs(bestY.y - point.y))) bestY = v;
	}
	const guides: DrawGuide[] = [];
	if (bestX) guides.push({ axis: "x", value: bestX.x, from: bestX });
	if (bestY) guides.push({ axis: "y", value: bestY.y, from: bestY });
	return {
		x: bestX ? bestX.x : Math.round(point.x),
		y: bestY ? bestY.y : Math.round(point.y),
		guides,
	};
}

/**
 * Where a new vertex lands for a raw pointer position.
 *
 * With an anchor and `constrainAngle`, the point stays on the 45° ray from
 * the anchor and slides along it to meet the x or y of a nearby vertex.
 * Otherwise both axes align freely.
 */
export function snapDrawPoint(point: Point, options: DrawSnapOptions = {}): DrawSnapResult {
	const { anchor, vertices = [], tolerance = 0, constrainAngle = true } = options;
	if (!anchor || !constrainAngle) return alignToVertices(point, vertices, tolerance);

	const onRay = constrainSegmentAngle(anchor, point);
	if (onRay.x === anchor.x && onRay.y === anchor.y) return { ...onRay, guides: [] };
	const dir = directionOf(anchor, onRay);

	let best: { point: Point; guide: DrawGuide; shift: number } | null = null;
	for (const v of vertices) {
		for (const axis of ["x", "y"] as const) {
			const component = axis === "x" ? 0 : 1;
			if (dir[component] === 0) continue;
			const shift = Math.abs(v[axis] - onRay[axis]);
			if (shift > tolerance || (best && shift >= best.shift)) continue;
			const t = (v[axis] - anchor[axis]) * dir[component];
			if (t <= 0) continue;
			const candidate = { x: anchor.x + dir[0] * t, y: anchor.y + dir[1] * t };
			best = { point: candidate, guide: { axis, value: v[axis], from: v }, shift };
		}
	}
	if (!best) return { ...onRay, guides: [] };
	return { ...best.point, guides: [best.guide] };
}
