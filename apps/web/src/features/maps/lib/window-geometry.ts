/**
 * Window geometry — the pure math behind moving and resizing a window along
 * its wall. A window is two endpoints on a wall segment; everything here is
 * expressed as a distance in pixels along that segment, so clamping to the
 * wall, whole-pixel rounding and the minimum length are one-dimensional
 * problems.
 *
 * Pure TS (no Pixi, no store) so it is unit-tested in
 * `__tests__/window-geometry.test.ts`.
 */

export interface Point {
	x: number;
	y: number;
}

export interface Segment {
	from: Point;
	to: Point;
}

export interface WindowEndpoints {
	x1: number;
	y1: number;
	x2: number;
	y2: number;
}

export type WindowEnd = "start" | "end";

/**
 * Shortest window the editor will create or resize to, in pixels. The
 * placement drag's own threshold (`MIN_WINDOW_LENGTH` in
 * `useWindowInteraction`) stays lower so a short press still reads as a click.
 */
export const MIN_WINDOW_LENGTH_PX = 16;

/** Screen-space radius of a window's end handle for hit-testing (divide by zoom). */
export const WINDOW_END_HANDLE_HIT_PX = 8;

export function windowLength(w: WindowEndpoints): number {
	return Math.hypot(w.x2 - w.x1, w.y2 - w.y1);
}

/**
 * Which end of `w` (if any) lies within `radius` of `pos`. Callers test this
 * BEFORE the body hit-test — the body's padding covers both ends.
 */
export function hitTestWindowEnd(pos: Point, w: WindowEndpoints, radius: number): WindowEnd | null {
	const dStart = Math.hypot(pos.x - w.x1, pos.y - w.y1);
	const dEnd = Math.hypot(pos.x - w.x2, pos.y - w.y2);
	if (dStart > radius && dEnd > radius) return null;
	return dStart <= dEnd ? "start" : "end";
}

function segmentLength(seg: Segment): number {
	return Math.hypot(seg.to.x - seg.from.x, seg.to.y - seg.from.y);
}

/** Unclamped distance along `seg` of `p` projected onto its line. */
function projectAlong(seg: Segment, p: Point): number {
	const len = segmentLength(seg);
	if (len === 0) return 0;
	return (
		((p.x - seg.from.x) * (seg.to.x - seg.from.x) + (p.y - seg.from.y) * (seg.to.y - seg.from.y)) /
		len
	);
}

function pointAlong(seg: Segment, along: number): Point {
	const len = segmentLength(seg);
	if (len === 0) return { x: seg.from.x, y: seg.from.y };
	return {
		x: seg.from.x + (along / len) * (seg.to.x - seg.from.x),
		y: seg.from.y + (along / len) * (seg.to.y - seg.from.y),
	};
}

function clamp(value: number, min: number, max: number): number {
	return Math.max(min, Math.min(max, value));
}

/**
 * Where `pointer` projects onto `seg`: a whole number of pixels from the
 * wall's start, kept between its ends.
 */
export function snapPointToSegment(seg: Segment, pointer: Point): Point {
	const len = segmentLength(seg);
	return pointAlong(seg, clamp(Math.round(projectAlong(seg, pointer)), 0, len));
}

/**
 * Move one end of a window to where `pointer` projects onto `seg`, keeping
 * the other end fixed. The moving end lands on a whole pixel along the wall,
 * is clamped to the wall segment, kept on its own side of the fixed end and
 * at least `minLength` away from it. Returns null when no valid length
 * exists (the fixed end is too close to the wall's end for even the minimum
 * window).
 */
export function resizeWindowEnd(
	w: WindowEndpoints,
	movingEnd: WindowEnd,
	pointer: Point,
	seg: Segment,
	minLength = MIN_WINDOW_LENGTH_PX,
): WindowEndpoints | null {
	const segLen = segmentLength(seg);
	if (segLen <= 0) return null;

	const fixed = movingEnd === "end" ? { x: w.x1, y: w.y1 } : { x: w.x2, y: w.y2 };
	const moving = movingEnd === "end" ? { x: w.x2, y: w.y2 } : { x: w.x1, y: w.y1 };
	const fixedAlong = clamp(projectAlong(seg, fixed), 0, segLen);
	// The side of the fixed end the moving end lives on (never crosses over).
	const dir = projectAlong(seg, moving) >= fixedAlong ? 1 : -1;

	const pinned = fixedAlong + dir * minLength;
	if (pinned < 0 || pinned > segLen) return null;
	const wanted = clamp(Math.round(projectAlong(seg, pointer)), 0, segLen);
	const along = dir > 0 ? Math.max(wanted, pinned) : Math.min(wanted, pinned);

	const p = pointAlong(seg, along);
	return movingEnd === "end"
		? { x1: w.x1, y1: w.y1, x2: p.x, y2: p.y }
		: { x1: p.x, y1: p.y, x2: w.x2, y2: w.y2 };
}

/**
 * Place a window of `length` on `seg` centred as close to `pointer` as the
 * wall allows. The window is kept inside the wall, its start lands on a
 * whole pixel along the wall, and it centres on the wall's midpoint when
 * the pointer is within `midpointTolerance` of it. Returns null when the
 * wall is shorter than the window.
 */
export function moveWindowOnSegment(
	seg: Segment,
	pointer: Point,
	length: number,
	midpointTolerance = 0,
): WindowEndpoints | null {
	const segLen = segmentLength(seg);
	if (segLen <= 0 || segLen < length) return null;

	const center = clamp(projectAlong(seg, pointer), length / 2, segLen - length / 2);
	const start =
		Math.abs(center - segLen / 2) <= midpointTolerance
			? Math.round((segLen - length) / 2)
			: clamp(Math.round(center - length / 2), 0, segLen - length);

	const p1 = pointAlong(seg, start);
	const p2 = pointAlong(seg, start + length);
	return { x1: p1.x, y1: p1.y, x2: p2.x, y2: p2.y };
}

/**
 * Give a window a new length about its centre. The length is a whole number
 * of pixels between `minLength` and the wall's own length, and the window
 * shifts along the wall when it would pass an end. Returns null when the
 * wall is shorter than the minimum.
 */
export function setWindowLength(
	w: WindowEndpoints,
	seg: Segment,
	length: number,
	minLength = MIN_WINDOW_LENGTH_PX,
): WindowEndpoints | null {
	const segLen = segmentLength(seg);
	if (segLen < minLength) return null;
	const next = clamp(Math.round(length), minLength, Math.floor(segLen));
	const center = { x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 };
	const forward =
		projectAlong(seg, { x: w.x2, y: w.y2 }) >= projectAlong(seg, { x: w.x1, y: w.y1 });
	const placed = moveWindowOnSegment(seg, center, next);
	if (!placed || forward) return placed;
	return { x1: placed.x2, y1: placed.y2, x2: placed.x1, y2: placed.y1 };
}
