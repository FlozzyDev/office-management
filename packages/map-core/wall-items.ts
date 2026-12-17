/**
 * Wall items: doors, openings and windows. Each one is a box lying along a
 * wall. The box, the hit test, the cleanup after a wall edit and the extra
 * shapes of a door are the same maths for all three.
 */

import { WINDOW_THICKNESS_RATIO } from "./constants";
import type { DoorInstance, WindowInstance } from "./foundation/types";
import { type MapMetrics, resolveDoorLength } from "./metrics";
import { type Shape, boxCorners, rotateVector } from "./shapes";
import type { Point } from "./types";
import { type SnapFoundationLike, snapToNearestWall } from "./wall-snap";

/** How far from a wall a door or window may sit and still belong to it. */
export const WALL_ITEM_REACH = 30;

/** A wall item as drawn: centre, direction along the wall in radians, length and thickness. */
export interface WallItemBox {
	x: number;
	y: number;
	angle: number;
	length: number;
	thickness: number;
}

/** A door or opening: at its point, turned to the wall under it, as thick as that wall. */
export function doorBox(
	door: DoorInstance,
	foundation: SnapFoundationLike | null | undefined,
	metrics: MapMetrics,
): WallItemBox {
	const snap = foundation
		? snapToNearestWall({ x: door.x, y: door.y }, foundation, WALL_ITEM_REACH)
		: null;
	return {
		x: door.x,
		y: door.y,
		angle: snap?.wallAngle ?? 0,
		length: resolveDoorLength(metrics, door),
		thickness: metrics.wallThickness[door.wallType],
	};
}

/** The longest a door at a point can be: the length of the wall under it, or null with no wall there. */
export function wallLengthAt(
	point: Point,
	foundation: SnapFoundationLike | null | undefined,
): number | null {
	const snap = foundation ? snapToNearestWall(point, foundation, WALL_ITEM_REACH) : null;
	if (!snap) return null;
	return Math.hypot(snap.segTo.x - snap.segFrom.x, snap.segTo.y - snap.segFrom.y);
}

/** A window: between its two ends, three quarters as thick as its wall. Null when it has no length. */
export function windowBox(window: WindowInstance, metrics: MapMetrics): WallItemBox | null {
	const dx = window.x2 - window.x1;
	const dy = window.y2 - window.y1;
	const length = Math.hypot(dx, dy);
	if (length < 0.001) return null;
	return {
		x: (window.x1 + window.x2) / 2,
		y: (window.y1 + window.y2) / 2,
		angle: Math.atan2(dy, dx),
		length,
		thickness: metrics.wallThickness[window.wallType] * WINDOW_THICKNESS_RATIO,
	};
}

export function pointInWallItem(point: Point, box: WallItemBox, padding = 0): boolean {
	const dx = point.x - box.x;
	const dy = point.y - box.y;
	const cos = Math.cos(-box.angle);
	const sin = Math.sin(-box.angle);
	const along = dx * cos - dy * sin;
	const across = dx * sin + dy * cos;
	return (
		Math.abs(along) <= box.length / 2 + padding && Math.abs(across) <= box.thickness / 2 + padding
	);
}

/** The first door or opening under a point. */
export function hitTestDoors(
	point: Point,
	doors: Iterable<DoorInstance>,
	foundation: SnapFoundationLike | null | undefined,
	metrics: MapMetrics,
	padding = 5,
): string | null {
	for (const door of doors) {
		if (pointInWallItem(point, doorBox(door, foundation, metrics), padding)) return door.id;
	}
	return null;
}

/** The first window under a point. */
export function hitTestWindows(
	point: Point,
	windows: Iterable<WindowInstance>,
	metrics: MapMetrics,
	padding = 5,
): string | null {
	for (const window of windows) {
		const box = windowBox(window, metrics);
		if (box && pointInWallItem(point, box, padding)) return window.id;
	}
	return null;
}

/**
 * Wall items after the walls changed: one with no wall under its anchor is
 * dropped, one now on a wall of the other type takes that type. Returns the
 * same map when nothing changed.
 */
export function reconcileWallItems<T extends { id: string; wallType: "exterior" | "interior" }>(
	items: Map<string, T>,
	foundation: SnapFoundationLike,
	anchorOf: (item: T) => Point,
): Map<string, T> {
	let next: Map<string, T> | null = null;
	for (const item of items.values()) {
		const snap = snapToNearestWall(anchorOf(item), foundation, WALL_ITEM_REACH);
		if (snap && snap.edgeType === item.wallType) continue;
		next ??= new Map(items);
		if (snap) next.set(item.id, { ...item, wallType: snap.edgeType });
		else next.delete(item.id);
	}
	return next ?? items;
}

export const doorAnchor = (door: DoorInstance): Point => ({ x: door.x, y: door.y });
export const windowAnchor = (window: WindowInstance): Point => ({
	x: (window.x1 + window.x2) / 2,
	y: (window.y1 + window.y2) / 2,
});

export const DOUBLE_DOOR_LINE_COLOR = "#FBF9F4";
export const OPENING_OUTLINE_COLOR = "#8A8680";

/**
 * What a door is drawn with beyond its leaf: the line between the two leaves
 * of a double door, and, while editing, the outline of an opening so there
 * is something to see and pick.
 */
export function buildDoorDetailShapes(
	doors: DoorInstance[],
	foundation: SnapFoundationLike | null | undefined,
	metrics: MapMetrics,
	options: { outlineOpenings?: boolean } = {},
): Shape[] {
	const shapes: Shape[] = [];
	for (const door of doors) {
		const box = doorBox(door, foundation, metrics);
		const degrees = (box.angle * 180) / Math.PI;
		if (door.kind === "opening") {
			if (!options.outlineOpenings) continue;
			shapes.push({
				kind: "polygon",
				points: boxCorners(box, box.length, box.thickness, degrees),
				stroke: { color: OPENING_OUTLINE_COLOR, width: 1.5, alpha: 0.9 },
			});
			continue;
		}
		if (!door.double) continue;
		const across = rotateVector(0, box.thickness / 2, degrees);
		shapes.push({
			kind: "polyline",
			points: [
				{ x: box.x - across.x, y: box.y - across.y },
				{ x: box.x + across.x, y: box.y + across.y },
			],
			stroke: { color: DOUBLE_DOOR_LINE_COLOR, width: 3 },
		});
	}
	return shapes;
}
