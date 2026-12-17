/**
 * Plain shapes: what map-core hands a renderer for every drawn element that
 * is not a wall or a library piece (stairs, counters, door details, edit
 * handles). A renderer walks the list in order and draws each shape; it
 * holds no rule of its own.
 */

import type { Point } from "./types";

export interface ShapeStroke {
	color: string;
	width: number;
	alpha?: number;
	cap?: "butt" | "round" | "square";
	join?: "miter" | "round" | "bevel";
}

export interface ShapeFill {
	color: string;
	alpha?: number;
}

export type Shape =
	| { kind: "polygon"; points: Point[]; fill?: ShapeFill; stroke?: ShapeStroke }
	| { kind: "polyline"; points: Point[]; stroke: ShapeStroke }
	| { kind: "circle"; x: number; y: number; radius: number; fill?: ShapeFill; stroke?: ShapeStroke }
	| {
			kind: "text";
			x: number;
			y: number;
			text: string;
			size: number;
			color: string;
			weight?: string;
	  };

const DEG = Math.PI / 180;

/** Rotate a vector by degrees (clockwise on screen, y down). */
export function rotateVector(x: number, y: number, degrees: number): Point {
	const a = degrees * DEG;
	const cos = Math.cos(a);
	const sin = Math.sin(a);
	return { x: x * cos - y * sin, y: x * sin + y * cos };
}

/** A point given in a box's own frame, in world pixels. */
export function fromLocal(
	centre: Point,
	rotationDeg: number,
	localX: number,
	localY: number,
): Point {
	const v = rotateVector(localX, localY, rotationDeg);
	return { x: centre.x + v.x, y: centre.y + v.y };
}

/** A world point in a box's own frame. */
export function toLocal(centre: Point, rotationDeg: number, point: Point): Point {
	return rotateVector(point.x - centre.x, point.y - centre.y, -rotationDeg);
}

/** Corners of a rotated box, clockwise from the top left. */
export function boxCorners(
	centre: Point,
	width: number,
	height: number,
	rotationDeg = 0,
): [Point, Point, Point, Point] {
	const hw = width / 2;
	const hh = height / 2;
	return [
		fromLocal(centre, rotationDeg, -hw, -hh),
		fromLocal(centre, rotationDeg, hw, -hh),
		fromLocal(centre, rotationDeg, hw, hh),
		fromLocal(centre, rotationDeg, -hw, hh),
	];
}

/** Point on a circle at an angle in degrees (0 = east, 90 = south). */
export function pointOnCircle(centre: Point, radius: number, degrees: number): Point {
	const a = degrees * DEG;
	return { x: centre.x + radius * Math.cos(a), y: centre.y + radius * Math.sin(a) };
}

/** An arc sampled into points, from one angle to the other, about every 6 degrees. */
export function arcPoints(centre: Point, radius: number, fromDeg: number, toDeg: number): Point[] {
	const steps = Math.max(2, Math.ceil(Math.abs(toDeg - fromDeg) / 6));
	const points: Point[] = [];
	for (let i = 0; i <= steps; i++) {
		points.push(pointOnCircle(centre, radius, fromDeg + ((toDeg - fromDeg) * i) / steps));
	}
	return points;
}

/** Outline of a box with rounded corners, in the box's own frame, placed in the world. */
export function roundedBoxPoints(
	centre: Point,
	rotationDeg: number,
	left: number,
	top: number,
	width: number,
	height: number,
	radius: number,
): Point[] {
	const r = Math.max(0, Math.min(radius, width / 2, height / 2));
	const corners: Array<[number, number, number]> = [
		[left + width - r, top + r, -90],
		[left + width - r, top + height - r, 0],
		[left + r, top + height - r, 90],
		[left + r, top + r, 180],
	];
	const points: Point[] = [];
	for (const [cx, cy, start] of corners) {
		for (const p of arcPoints({ x: cx, y: cy }, r, start, start + 90)) {
			points.push(fromLocal(centre, rotationDeg, p.x, p.y));
		}
	}
	return points;
}

/** Whether a world point lies inside a rotated box, with optional padding. */
export function pointInBox(
	point: Point,
	centre: Point,
	width: number,
	height: number,
	rotationDeg = 0,
	padding = 0,
): boolean {
	const local = toLocal(centre, rotationDeg, point);
	return Math.abs(local.x) <= width / 2 + padding && Math.abs(local.y) <= height / 2 + padding;
}

/** A stable text key of a shape list, for a renderer's redraw check. */
export function shapesKey(shapes: Shape[]): string {
	return JSON.stringify(shapes);
}
