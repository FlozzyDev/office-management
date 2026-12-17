/**
 * Stairs: the shapes each kind is drawn with, and the maths the builder
 * edits them by. A box stair (switchback, straight) is a centre and a
 * world-axis width and height; a round stair (curved, spiral) is a centre,
 * an inner and outer radius and a start and end angle in degrees.
 */

import { type MapMetrics, clampToRange } from "./metrics";
import { type Shape, type ShapeStroke, arcPoints, pointOnCircle, roundedBoxPoints } from "./shapes";
import type { Point } from "./types";

export type StairKind = "switchback" | "straight" | "curved" | "spiral";
export type StairUp = "n" | "e" | "s" | "w" | "cw" | "ccw";

export interface StairInstance {
	stair_id: string;
	kind: StairKind;
	up: StairUp;
	x?: number;
	y?: number;
	width?: number;
	height?: number;
	start?: "left" | "right";
	centre?: [number, number];
	r?: [number, number];
	angles?: [number, number];
}

export const STAIR_COLORS = {
	body: "#EFEBE2",
	tread: "#B3AC9E",
	rail: "#D8D2C7",
	arrow: "#6F6A5E",
};

const TREAD_DEPTH = 14;
const UP_TEXT_SIZE = 13;
const TREAD_STROKE: ShapeStroke = { color: STAIR_COLORS.tread, width: 2 };
const ARROW_STROKE: ShapeStroke = {
	color: STAIR_COLORS.arrow,
	width: 3,
	cap: "round",
	join: "round",
};
const TURN: Record<string, number> = { n: 0, e: 90, s: 180, w: 270 };

export function isRoundStair(stair: Pick<StairInstance, "kind">): boolean {
	return stair.kind === "curved" || stair.kind === "spiral";
}

interface BoxFrame {
	centre: Point;
	turn: number;
	across: number;
	along: number;
}

/** A box stair in its own frame: the climb runs toward local -y. */
function boxFrame(stair: StairInstance): BoxFrame {
	const turn = TURN[stair.up] ?? 0;
	const width = stair.width ?? 0;
	const height = stair.height ?? 0;
	const upright = turn % 180 === 0;
	return {
		centre: { x: stair.x ?? 0, y: stair.y ?? 0 },
		turn,
		across: upright ? width : height,
		along: upright ? height : width,
	};
}

function roundParts(stair: StairInstance) {
	const [cx, cy] = stair.centre ?? [0, 0];
	const [inner, outer] = stair.r ?? [0, 0];
	const [from, to] = stair.angles ?? [0, 0];
	return { centre: { x: cx, y: cy }, inner, outer, from, to };
}

function arrowHead(tip: Point, dx: number, dy: number, size = 9): Shape {
	const n = Math.hypot(dx, dy) || 1;
	const ux = (dx / n) * size;
	const uy = (dy / n) * size;
	return {
		kind: "polyline",
		points: [
			{ x: tip.x - ux - uy * 0.6, y: tip.y - uy + ux * 0.6 },
			tip,
			{ x: tip.x - ux + uy * 0.6, y: tip.y - uy - ux * 0.6 },
		],
		stroke: ARROW_STROKE,
	};
}

function upText(at: Point): Shape {
	return {
		kind: "text",
		x: at.x,
		y: at.y,
		text: "UP",
		size: UP_TEXT_SIZE,
		color: STAIR_COLORS.arrow,
		weight: "800",
	};
}

function boxStairShapes(stair: StairInstance): Shape[] {
	const { centre, turn, across, along } = boxFrame(stair);
	const a = (turn * Math.PI) / 180;
	const cos = Math.cos(a);
	const sin = Math.sin(a);
	const place = (x: number, y: number): Point => ({
		x: centre.x + x * cos - y * sin,
		y: centre.y + x * sin + y * cos,
	});
	const halfAcross = across / 2;
	const halfAlong = along / 2;

	const shapes: Shape[] = [
		{
			kind: "polygon",
			points: [
				place(-halfAcross, -halfAlong),
				place(halfAcross, -halfAlong),
				place(halfAcross, halfAlong),
				place(-halfAcross, halfAlong),
			],
			fill: { color: STAIR_COLORS.body },
		},
	];

	const treads = Math.max(2, Math.round(along / TREAD_DEPTH));
	for (let k = 0; k <= treads; k++) {
		const y = -halfAlong + (along * k) / treads;
		shapes.push({
			kind: "polyline",
			points: [place(-halfAcross, y), place(halfAcross, y)],
			stroke: TREAD_STROKE,
		});
	}

	if (stair.kind === "straight") {
		const tip = place(0, -halfAlong + 8);
		const tail = place(0, halfAlong - 6);
		shapes.push({ kind: "polyline", points: [tail, tip], stroke: ARROW_STROKE });
		shapes.push(arrowHead(tip, tip.x - tail.x, tip.y - tail.y));
		shapes.push(upText(place(0, halfAlong + 12)));
		return shapes;
	}

	const lane = (across / 4) * ((stair.start ?? "right") === "right" ? 1 : -1);
	shapes.push({
		kind: "polygon",
		points: roundedBoxPoints(centre, turn, -7, -halfAlong - 5, 14, along + 10, 4),
		fill: { color: STAIR_COLORS.rail },
		stroke: TREAD_STROKE,
	});
	const path = [
		place(lane, halfAlong - 6),
		place(lane, -halfAlong - 14),
		place(-lane, -halfAlong - 14),
		place(-lane, halfAlong - 10),
	];
	shapes.push({ kind: "polyline", points: path, stroke: ARROW_STROKE });
	shapes.push(arrowHead(path[3], path[3].x - path[2].x, path[3].y - path[2].y));
	shapes.push(upText(place(lane, halfAlong + 12)));
	return shapes;
}

function roundStairShapes(stair: StairInstance): Shape[] {
	const { centre, inner, outer, from, to } = roundParts(stair);
	const mid = (inner + outer) / 2;

	const shapes: Shape[] = [
		{
			kind: "polygon",
			points: [...arcPoints(centre, outer, from, to), ...arcPoints(centre, inner, to, from)],
			fill: { color: STAIR_COLORS.body },
		},
	];

	const sweep = (Math.abs(to - from) * Math.PI) / 180;
	const treads = Math.max(2, Math.round((sweep * mid) / TREAD_DEPTH));
	for (let k = 0; k <= treads; k++) {
		const angle = from + ((to - from) * k) / treads;
		shapes.push({
			kind: "polyline",
			points: [pointOnCircle(centre, inner, angle), pointOnCircle(centre, outer, angle)],
			stroke: TREAD_STROKE,
		});
	}

	const rail = arcPoints(centre, inner, from, to);
	shapes.push({
		kind: "polyline",
		points: rail,
		stroke: { color: STAIR_COLORS.tread, width: 9, cap: "round", join: "round" },
	});
	shapes.push({
		kind: "polyline",
		points: rail,
		stroke: { color: STAIR_COLORS.rail, width: 6, cap: "round", join: "round" },
	});

	const [low, high] = stair.up === "ccw" ? [to, from] : [from, to];
	const pad = high > low ? 8 : -8;
	const tip = pointOnCircle(centre, mid, high - pad);
	const before = pointOnCircle(centre, mid, high - pad * 1.4);
	shapes.push({
		kind: "polyline",
		points: arcPoints(centre, mid, low + pad, high - pad),
		stroke: ARROW_STROKE,
	});
	shapes.push(arrowHead(tip, tip.x - before.x, tip.y - before.y));

	if (stair.kind === "spiral") {
		shapes.push({
			kind: "circle",
			x: centre.x,
			y: centre.y,
			radius: inner,
			fill: { color: STAIR_COLORS.rail },
			stroke: TREAD_STROKE,
		});
		shapes.push(upText(pointOnCircle(centre, outer + 20, low)));
	} else {
		shapes.push(upText(pointOnCircle(centre, inner - 18, low)));
	}
	return shapes;
}

/** Everything one stair is drawn with: body, treads, rail, the climb arrow and the UP label. */
export function buildStairShapes(stair: StairInstance): Shape[] {
	return isRoundStair(stair) ? roundStairShapes(stair) : boxStairShapes(stair);
}

export function buildStairsShapes(stairs: StairInstance[]): Shape[] {
	return stairs.flatMap(buildStairShapes);
}

// ── Picking and editing ───────────────────────────────────────────────

/** Centre of a stair of either form. */
export function stairCentre(stair: StairInstance): Point {
	if (isRoundStair(stair)) return roundParts(stair).centre;
	return { x: stair.x ?? 0, y: stair.y ?? 0 };
}

/** The world-axis box around a stair's body. */
export function stairBounds(stair: StairInstance): {
	x: number;
	y: number;
	width: number;
	height: number;
} {
	if (isRoundStair(stair)) {
		const { centre, outer } = roundParts(stair);
		return { x: centre.x - outer, y: centre.y - outer, width: outer * 2, height: outer * 2 };
	}
	const width = stair.width ?? 0;
	const height = stair.height ?? 0;
	return { x: (stair.x ?? 0) - width / 2, y: (stair.y ?? 0) - height / 2, width, height };
}

function angleInSweep(angle: number, from: number, to: number): boolean {
	const low = Math.min(from, to);
	const span = Math.abs(to - from);
	if (span >= 360) return true;
	const offset = (((angle - low) % 360) + 360) % 360;
	return offset <= span;
}

export function hitTestStair(point: Point, stair: StairInstance, padding = 0): boolean {
	if (isRoundStair(stair)) {
		const { centre, inner, outer, from, to } = roundParts(stair);
		const distance = Math.hypot(point.x - centre.x, point.y - centre.y);
		if (distance > outer + padding) return false;
		if (stair.kind === "spiral") return true;
		if (distance < inner - padding) return false;
		const angle = (Math.atan2(point.y - centre.y, point.x - centre.x) * 180) / Math.PI;
		return angleInSweep(angle, from, to);
	}
	const bounds = stairBounds(stair);
	return (
		point.x >= bounds.x - padding &&
		point.x <= bounds.x + bounds.width + padding &&
		point.y >= bounds.y - padding &&
		point.y <= bounds.y + bounds.height + padding
	);
}

/** The topmost stair under a point (the last drawn wins). */
export function hitTestStairs(point: Point, stairs: StairInstance[], padding = 0): string | null {
	for (let i = stairs.length - 1; i >= 0; i--) {
		if (hitTestStair(point, stairs[i], padding)) return stairs[i].stair_id;
	}
	return null;
}

export function moveStair(stair: StairInstance, dx: number, dy: number): StairInstance {
	if (isRoundStair(stair)) {
		const [cx, cy] = stair.centre ?? [0, 0];
		return { ...stair, centre: [cx + dx, cy + dy] };
	}
	return { ...stair, x: (stair.x ?? 0) + dx, y: (stair.y ?? 0) + dy };
}

export type StairHandleId = "nw" | "ne" | "se" | "sw" | "inner" | "outer" | "from" | "to";

export interface StairHandle {
	id: StairHandleId;
	x: number;
	y: number;
}

/** Where a selected stair's handles sit: four corners, or two radii and two angles. */
export function stairHandles(stair: StairInstance): StairHandle[] {
	if (isRoundStair(stair)) {
		const { centre, inner, outer, from, to } = roundParts(stair);
		const middle = (from + to) / 2;
		const mid = (inner + outer) / 2;
		return [
			{ id: "inner", ...pointOnCircle(centre, inner, middle) },
			{ id: "outer", ...pointOnCircle(centre, outer, middle) },
			{ id: "from", ...pointOnCircle(centre, mid, from) },
			{ id: "to", ...pointOnCircle(centre, mid, to) },
		];
	}
	const b = stairBounds(stair);
	return [
		{ id: "nw", x: b.x, y: b.y },
		{ id: "ne", x: b.x + b.width, y: b.y },
		{ id: "se", x: b.x + b.width, y: b.y + b.height },
		{ id: "sw", x: b.x, y: b.y + b.height },
	];
}

/** Bring an angle to within half a turn of a reference, so a dragged end never jumps a full turn. */
function nearAngle(angle: number, reference: number): number {
	let a = angle;
	while (a - reference > 180) a -= 360;
	while (a - reference < -180) a += 360;
	return a;
}

/** Hold every size of a stair inside the floor's limits, in whole pixels and whole degrees. */
export function clampStair(metrics: MapMetrics, stair: StairInstance): StairInstance {
	const limits = metrics.stairLimits;
	if (isRoundStair(stair)) {
		const { inner, outer, from, to } = roundParts(stair);
		const safeOuter = clampToRange(outer, {
			min: limits.radius.min + limits.minRun,
			max: limits.radius.max,
		});
		const safeInner = clampToRange(inner, {
			min: limits.radius.min,
			max: safeOuter - limits.minRun,
		});
		const direction = to >= from ? 1 : -1;
		const sweep = clampToRange(Math.abs(to - from), limits.sweep);
		const start = Math.round(from);
		return { ...stair, r: [safeInner, safeOuter], angles: [start, start + direction * sweep] };
	}
	return {
		...stair,
		width: clampToRange(stair.width ?? 0, limits.side),
		height: clampToRange(stair.height ?? 0, limits.side),
	};
}

/** The stair after one of its handles is dragged to a point. */
export function dragStairHandle(
	metrics: MapMetrics,
	stair: StairInstance,
	handle: StairHandleId,
	point: Point,
): StairInstance {
	if (isRoundStair(stair)) {
		const { centre, inner, outer, from, to } = roundParts(stair);
		const distance = Math.hypot(point.x - centre.x, point.y - centre.y);
		const angle = (Math.atan2(point.y - centre.y, point.x - centre.x) * 180) / Math.PI;
		if (handle === "inner") return clampStair(metrics, { ...stair, r: [distance, outer] });
		if (handle === "outer") {
			const least = inner + metrics.stairLimits.minRun;
			return clampStair(metrics, { ...stair, r: [inner, Math.max(distance, least)] });
		}
		if (handle === "from") {
			const next = Math.round(nearAngle(angle, from));
			const direction = to >= from ? 1 : -1;
			const sweep = clampToRange((to - next) * direction, metrics.stairLimits.sweep);
			return { ...stair, angles: [to - direction * sweep, to] };
		}
		if (handle === "to") {
			return clampStair(metrics, { ...stair, angles: [from, nearAngle(angle, to)] });
		}
		return stair;
	}

	const b = stairBounds(stair);
	const { min, max } = metrics.stairLimits.side;
	let left = b.x;
	let right = b.x + b.width;
	let top = b.y;
	let bottom = b.y + b.height;
	const hold = (value: number, anchor: number, sign: 1 | -1): number =>
		anchor + sign * Math.min(max, Math.max(min, Math.round((value - anchor) * sign)));
	if (handle === "nw" || handle === "sw") left = hold(point.x, right, -1);
	if (handle === "ne" || handle === "se") right = hold(point.x, left, 1);
	if (handle === "nw" || handle === "ne") top = hold(point.y, bottom, -1);
	if (handle === "sw" || handle === "se") bottom = hold(point.y, top, 1);
	return {
		...stair,
		x: (left + right) / 2,
		y: (top + bottom) / 2,
		width: right - left,
		height: bottom - top,
	};
}

/** A new stair of a kind at a point, at a usual size. */
export function createStair(id: string, kind: StairKind, at: Point): StairInstance {
	const x = Math.round(at.x);
	const y = Math.round(at.y);
	switch (kind) {
		case "straight":
			return { stair_id: id, kind, up: "n", x, y, width: 64, height: 140 };
		case "curved":
			return { stair_id: id, kind, up: "cw", centre: [x, y], r: [48, 120], angles: [180, 270] };
		case "spiral":
			return { stair_id: id, kind, up: "cw", centre: [x, y], r: [10, 44], angles: [0, 340] };
		default:
			return { stair_id: id, kind, up: "n", x, y, width: 120, height: 140, start: "right" };
	}
}

/** The same stair as another kind, keeping its place and overall size. */
export function changeStairKind(stair: StairInstance, kind: StairKind): StairInstance {
	if (stair.kind === kind) return stair;
	const wasRound = isRoundStair(stair);
	const willBeRound = kind === "curved" || kind === "spiral";
	if (wasRound === willBeRound) {
		if (!willBeRound) {
			return {
				...stair,
				kind,
				start: kind === "switchback" ? (stair.start ?? "right") : undefined,
			};
		}
		const fresh = createStair(stair.stair_id, kind, stairCentre(stair));
		return { ...fresh, up: stair.up };
	}
	return createStair(stair.stair_id, kind, stairCentre(stair));
}
