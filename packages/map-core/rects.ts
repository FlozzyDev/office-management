/**
 * Counters, cabinets and panels: free rectangles drawn under the furniture.
 *
 * All outlines are drawn first and all fills after them, so rectangles that
 * touch or overlap read as one piece with one outline (an L-shaped counter
 * is two rectangles).
 */

import { type MapMetrics, clampToRange } from "./metrics";
import { type Shape, boxCorners, fromLocal, pointInBox, toLocal } from "./shapes";
import type { Point } from "./types";

export type RectKind = "counter" | "cabinet" | "panel";

export interface RectInstance {
	id: string;
	kind: RectKind;
	x: number;
	y: number;
	width: number;
	height: number;
	rotation?: number;
}

/** Fill, outline colour and outline width per kind. */
export const RECT_STYLES: Record<RectKind, { fill: string; edge: string; edgeWidth: number }> = {
	counter: { fill: "#D8D2C7", edge: "#B3AC9E", edgeWidth: 8 },
	cabinet: { fill: "#B3AC9E", edge: "#8A8578", edgeWidth: 3 },
	panel: { fill: "#8A8578", edge: "#8A8578", edgeWidth: 3 },
};

export function rectCorners(rect: RectInstance): Point[] {
	return boxCorners({ x: rect.x, y: rect.y }, rect.width, rect.height, rect.rotation ?? 0);
}

/** Every rectangle's outline, then every rectangle's fill. */
export function buildRectShapes(rects: RectInstance[]): Shape[] {
	const outlines: Shape[] = [];
	const fills: Shape[] = [];
	for (const rect of rects) {
		const style = RECT_STYLES[rect.kind] ?? RECT_STYLES.counter;
		const points = rectCorners(rect);
		outlines.push({
			kind: "polygon",
			points,
			stroke: { color: style.edge, width: style.edgeWidth, join: "miter" },
		});
		fills.push({ kind: "polygon", points, fill: { color: style.fill } });
	}
	return [...outlines, ...fills];
}

/** The topmost rectangle under a point (the last drawn wins). */
export function hitTestRects(point: Point, rects: RectInstance[], padding = 0): string | null {
	for (let i = rects.length - 1; i >= 0; i--) {
		const rect = rects[i];
		if (pointInBox(point, rect, rect.width, rect.height, rect.rotation ?? 0, padding))
			return rect.id;
	}
	return null;
}

export type RectHandleId = "nw" | "n" | "ne" | "e" | "se" | "s" | "sw" | "w" | "rotate";

export interface RectHandle {
	id: RectHandleId;
	x: number;
	y: number;
}

const HANDLE_SPOTS: Array<[Exclude<RectHandleId, "rotate">, number, number]> = [
	["nw", -1, -1],
	["n", 0, -1],
	["ne", 1, -1],
	["e", 1, 0],
	["se", 1, 1],
	["s", 0, 1],
	["sw", -1, 1],
	["w", -1, 0],
];

/** Eight resize handles on the outline and a rotate handle beyond the top edge. */
export function rectHandles(rect: RectInstance, rotateReach = 24): RectHandle[] {
	const centre = { x: rect.x, y: rect.y };
	const handles: RectHandle[] = HANDLE_SPOTS.map(([id, sx, sy]) => ({
		id,
		...fromLocal(centre, rect.rotation ?? 0, (sx * rect.width) / 2, (sy * rect.height) / 2),
	}));
	handles.push({
		id: "rotate",
		...fromLocal(centre, rect.rotation ?? 0, 0, -rect.height / 2 - rotateReach),
	});
	return handles;
}

/**
 * The rectangle after a resize handle is dragged to a point. The opposite
 * side or corner stays where it is; each side stays inside the limits.
 */
export function resizeRect(
	metrics: MapMetrics,
	rect: RectInstance,
	handle: Exclude<RectHandleId, "rotate">,
	point: Point,
): RectInstance {
	const centre = { x: rect.x, y: rect.y };
	const local = toLocal(centre, rect.rotation ?? 0, point);
	const limits = metrics.rectLimits;
	let left = -rect.width / 2;
	let right = rect.width / 2;
	let top = -rect.height / 2;
	let bottom = rect.height / 2;

	if (handle.includes("w")) left = right - clampToRange(right - local.x, limits);
	if (handle.includes("e")) right = left + clampToRange(local.x - left, limits);
	if (handle.includes("n")) top = bottom - clampToRange(bottom - local.y, limits);
	if (handle.includes("s")) bottom = top + clampToRange(local.y - top, limits);

	const moved = fromLocal(centre, rect.rotation ?? 0, (left + right) / 2, (top + bottom) / 2);
	return { ...rect, x: moved.x, y: moved.y, width: right - left, height: bottom - top };
}

/** Rotation in degrees, 0 to 359, asked for by dragging the rotate handle to a point. */
export function rotationFromHandle(rect: RectInstance, point: Point, step = 15): number {
	const degrees = (Math.atan2(point.y - rect.y, point.x - rect.x) * 180) / Math.PI + 90;
	const snapped = step > 0 ? Math.round(degrees / step) * step : Math.round(degrees);
	return ((snapped % 360) + 360) % 360;
}

/** A rectangle with its sides held inside the limits, in whole pixels. */
export function clampRect(metrics: MapMetrics, rect: RectInstance): RectInstance {
	return {
		...rect,
		width: clampToRange(rect.width, metrics.rectLimits),
		height: clampToRange(rect.height, metrics.rectLimits),
		rotation: ((Math.round(rect.rotation ?? 0) % 360) + 360) % 360 || 0,
	};
}

/** The rectangle drawn by dragging from one corner to the other. */
export function rectFromDrag(
	metrics: MapMetrics,
	id: string,
	kind: RectKind,
	from: Point,
	to: Point,
): RectInstance {
	const left = Math.round(Math.min(from.x, to.x));
	const top = Math.round(Math.min(from.y, to.y));
	const width = clampToRange(Math.abs(to.x - from.x), metrics.rectLimits);
	const height = clampToRange(Math.abs(to.y - from.y), metrics.rectLimits);
	return { id, kind, x: left + width / 2, y: top + height / 2, width, height, rotation: 0 };
}
