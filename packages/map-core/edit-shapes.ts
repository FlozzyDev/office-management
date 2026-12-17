/**
 * What the builder draws around a selected counter or stair: an outline and
 * its handles, as plain shapes. Picking a handle is a distance test.
 */

import type { MapMetrics } from "./metrics";
import { type RectInstance, rectCorners, rectHandles } from "./rects";
import type { Shape } from "./shapes";
import { type StairInstance, isRoundStair, stairBounds, stairCentre, stairHandles } from "./stairs";
import type { Point } from "./types";

export const EDIT_HANDLE_RADIUS = 6;
const SELECTION_COLOR = "#3b82f6";
const HANDLE_FILL = "#ffffff";

function handleShape(at: Point): Shape {
	return {
		kind: "circle",
		x: at.x,
		y: at.y,
		radius: EDIT_HANDLE_RADIUS,
		fill: { color: HANDLE_FILL },
		stroke: { color: SELECTION_COLOR, width: 2 },
	};
}

export function buildRectEditShapes(rect: RectInstance): Shape[] {
	const corners = rectCorners(rect);
	const handles = rectHandles(rect);
	const rotate = handles[handles.length - 1];
	const topMiddle = handles[1];
	return [
		{ kind: "polygon", points: corners, stroke: { color: SELECTION_COLOR, width: 2 } },
		{
			kind: "polyline",
			points: [topMiddle, rotate],
			stroke: { color: SELECTION_COLOR, width: 1.5 },
		},
		...handles.map(handleShape),
	];
}

export function buildStairEditShapes(stair: StairInstance): Shape[] {
	const shapes: Shape[] = [];
	if (isRoundStair(stair)) {
		const centre = stairCentre(stair);
		shapes.push({
			kind: "circle",
			x: centre.x,
			y: centre.y,
			radius: stair.r?.[1] ?? 0,
			stroke: { color: SELECTION_COLOR, width: 2 },
		});
	} else {
		const b = stairBounds(stair);
		shapes.push({
			kind: "polygon",
			points: [
				{ x: b.x, y: b.y },
				{ x: b.x + b.width, y: b.y },
				{ x: b.x + b.width, y: b.y + b.height },
				{ x: b.x, y: b.y + b.height },
			],
			stroke: { color: SELECTION_COLOR, width: 2 },
		});
	}
	for (const handle of stairHandles(stair)) shapes.push(handleShape(handle));
	return shapes;
}

/** The outline of a rectangle while it is being drawn. */
export function buildRectPreviewShapes(rect: RectInstance): Shape[] {
	return [
		{
			kind: "polygon",
			points: rectCorners(rect),
			fill: { color: SELECTION_COLOR, alpha: 0.15 },
			stroke: { color: SELECTION_COLOR, width: 1.5 },
		},
	];
}

/** The handle within reach of a point, nearest first. */
export function hitTestHandles<T extends { id: string; x: number; y: number }>(
	point: Point,
	handles: T[],
	reach: number,
): T["id"] | null {
	let best: T | null = null;
	let bestDistance = reach;
	for (const handle of handles) {
		const distance = Math.hypot(point.x - handle.x, point.y - handle.y);
		if (distance <= bestDistance) {
			best = handle;
			bestDistance = distance;
		}
	}
	return best ? best.id : null;
}

/** A line over each selected wall segment, as wide as the wall. */
export function buildWallSelectionShapes(
	foundation: {
		vertices: Array<{ id: string; x: number; y: number }>;
		edges: Array<{ id: string; from: string; to: string; type: "exterior" | "interior" }>;
	},
	edgeIds: ReadonlySet<string>,
	metrics: MapMetrics,
): Shape[] {
	const shapes: Shape[] = [];
	for (const edge of foundation.edges) {
		if (!edgeIds.has(edge.id)) continue;
		const from = foundation.vertices.find((v) => v.id === edge.from);
		const to = foundation.vertices.find((v) => v.id === edge.to);
		if (!from || !to) continue;
		shapes.push({
			kind: "polyline",
			points: [
				{ x: from.x, y: from.y },
				{ x: to.x, y: to.y },
			],
			stroke: {
				color: SELECTION_COLOR,
				width: metrics.wallThickness[edge.type],
				alpha: 0.55,
				cap: "round",
			},
		});
	}
	return shapes;
}
