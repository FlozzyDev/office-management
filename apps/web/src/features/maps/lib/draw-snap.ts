/**
 * Snapping of hand-drawn vertices in the builder (walls, zones, fillers).
 *
 * The rules are map-core's `snapDrawPoint`; this adds the builder's settings:
 * a screen-space reach and the toolbar snap toggle. The angle constraint is
 * on unless Shift is held.
 */

import { type DrawSnapResult, type Point, snapDrawPoint } from "@app/map-core";
import { useAdminCanvasStore } from "../store/admin-canvas-store";
import { getDraft } from "../store/map-draft-store";

/** Alignment reach of a drawn vertex in screen pixels. */
const ALIGN_REACH_PX = 8;

export function snapDrawnVertex(
	pointer: Point,
	anchor: Point | null,
	vertices: ReadonlyArray<Point>,
	scale: number,
	freeAngle: boolean,
): DrawSnapResult {
	const align = useAdminCanvasStore.getState().snapEnabled;
	return snapDrawPoint(pointer, {
		anchor,
		vertices: align ? vertices : [],
		tolerance: ALIGN_REACH_PX / (scale || 1),
		constrainAngle: !freeAngle,
	});
}

/** A moved vertex: aligned with the others, on whole pixels. */
export function snapMovedVertex(
	pointer: Point,
	others: ReadonlyArray<Point>,
	scale: number,
): Point {
	const { x, y } = snapDrawnVertex(pointer, null, others, scale, true);
	return { x, y };
}

/**
 * Where the zone pen lands: held to 45° from the last drawn point (Shift
 * frees it) and lined up with the points already drawn and the wall
 * vertices.
 */
export function snapSectionPenPoint(
	pointer: Point,
	drawingPoints: ReadonlyArray<readonly [number, number]>,
	scale: number,
	freeAngle: boolean,
): DrawSnapResult {
	const drawn = drawingPoints.map(([x, y]) => ({ x, y }));
	const anchor = drawn[drawn.length - 1] ?? null;
	const wallVertices = getDraft().foundation?.vertices ?? [];
	return snapDrawnVertex(
		pointer,
		anchor,
		[...drawn.slice(0, -1), ...wallVertices],
		scale,
		freeAngle,
	);
}
