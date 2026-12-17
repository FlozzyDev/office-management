/**
 * Pure operations on the structural parts of the map draft: wall thickness,
 * wall segments, doors and openings, counters and stairs. Each returns a new
 * draft, or the same draft when nothing changes.
 */

import type { TraceRect, TraceStair } from "@/lib/api/places";
import {
	type DoorInstance,
	type IconTier,
	type MapMetrics,
	type WallType,
	type WindowInstance,
	buildMapMetrics,
	clampDoorLength,
	clampSize,
	clampRect,
	clampStair,
	clampWallThickness,
	doorAnchor,
	reconcileWallItems,
	wallLengthAt,
	windowAnchor,
} from "@app/map-core";
import { type MapDraft, patchPositions, updateIcon } from "./map-draft";

/** The metrics the draft is drawn with: its own wall thickness, else the defaults. */
export function draftMetrics(draft: Pick<MapDraft, "wallThickness">): MapMetrics {
	return buildMapMetrics({ wall_thickness: draft.wallThickness });
}

// ── Walls ─────────────────────────────────────────────────────────────

/** Set one wall type's thickness for the floor, held inside the limits. */
export function setWallThickness(draft: MapDraft, type: WallType, value: number): MapDraft {
	const metrics = draftMetrics(draft);
	const next = clampWallThickness(metrics, type, value);
	if (draft.wallThickness && draft.wallThickness[type] === next) return draft;
	return { ...draft, wallThickness: { ...metrics.wallThickness, [type]: next } };
}

/** Doors and windows that lost their wall are dropped; the rest take the type of the wall under them. */
export function reconcileDraftWallItems(draft: MapDraft): MapDraft {
	if (!draft.foundation) return draft;
	const doors = reconcileWallItems<DoorInstance>(draft.doors, draft.foundation, doorAnchor);
	const windows = reconcileWallItems<WindowInstance>(draft.windows, draft.foundation, windowAnchor);
	return doors === draft.doors && windows === draft.windows ? draft : { ...draft, doors, windows };
}

/** Remove wall segments. Corners left with no wall go too, and so do doors and windows on them. */
export function removeWallEdges(draft: MapDraft, edgeIds: Iterable<string>): MapDraft {
	const foundation = draft.foundation;
	if (!foundation) return draft;
	const gone = new Set(edgeIds);
	const edges = foundation.edges.filter((edge) => !gone.has(edge.id));
	if (edges.length === foundation.edges.length) return draft;
	const used = new Set<string>();
	for (const edge of edges) {
		used.add(edge.from);
		used.add(edge.to);
	}
	return reconcileDraftWallItems({
		...draft,
		foundation: {
			...foundation,
			edges,
			vertices: foundation.vertices.filter((vertex) => used.has(vertex.id)),
		},
	});
}

// ── Doors and openings ────────────────────────────────────────────────

export function addDoor(draft: MapDraft, door: DoorInstance): MapDraft {
	return { ...draft, doors: new Map(draft.doors).set(door.id, door) };
}

export type DoorUpdates = Partial<
	Pick<DoorInstance, "x" | "y" | "wallType" | "length" | "double" | "kind">
>;

/** Change a door. A length is held inside the limits and its wall; an opening is never double. */
export function updateDoor(draft: MapDraft, id: string, updates: DoorUpdates): MapDraft {
	const door = draft.doors.get(id);
	if (!door) return draft;
	const next: DoorInstance = { ...door, ...updates };
	if (updates.length !== undefined) {
		const wall = wallLengthAt(next, draft.foundation);
		next.length = clampDoorLength(
			draftMetrics(draft),
			wall === null ? updates.length : Math.min(updates.length, wall),
		);
	}
	if (next.kind === "opening" && next.double) next.double = false;
	const same = (Object.keys(next) as Array<keyof DoorInstance>).every(
		(key) => next[key] === door[key],
	);
	return same ? draft : { ...draft, doors: new Map(draft.doors).set(id, next) };
}

export function removeDoor(draft: MapDraft, id: string): MapDraft {
	if (!draft.doors.has(id)) return draft;
	const doors = new Map(draft.doors);
	doors.delete(id);
	return { ...draft, doors };
}

// ── Counters, cabinets, panels ────────────────────────────────────────

export function addRect(draft: MapDraft, rect: TraceRect): MapDraft {
	return { ...draft, rects: [...draft.rects, clampRect(draftMetrics(draft), rect)] };
}

export function updateRect(
	draft: MapDraft,
	id: string,
	updates: Partial<Omit<TraceRect, "id">>,
): MapDraft {
	const metrics = draftMetrics(draft);
	let changed = false;
	const rects = draft.rects.map((rect) => {
		if (rect.id !== id) return rect;
		const next = clampRect(metrics, { ...rect, ...updates });
		if (
			next.kind === rect.kind &&
			next.x === rect.x &&
			next.y === rect.y &&
			next.width === rect.width &&
			next.height === rect.height &&
			next.rotation === rect.rotation
		) {
			return rect;
		}
		changed = true;
		return next;
	});
	return changed ? { ...draft, rects } : draft;
}

export function removeRect(draft: MapDraft, id: string): MapDraft {
	const rects = draft.rects.filter((rect) => rect.id !== id);
	return rects.length === draft.rects.length ? draft : { ...draft, rects };
}

/** A copy of a rectangle under a new id, moved by an offset. */
export function duplicateRect(
	draft: MapDraft,
	id: string,
	newId: string,
	offset: { x: number; y: number },
): MapDraft {
	const source = draft.rects.find((rect) => rect.id === id);
	if (!source) return draft;
	return {
		...draft,
		rects: [
			...draft.rects,
			{ ...source, id: newId, x: source.x + offset.x, y: source.y + offset.y },
		],
	};
}

// ── Stairs ────────────────────────────────────────────────────────────

export function addStair(draft: MapDraft, stair: TraceStair): MapDraft {
	return { ...draft, stairs: [...draft.stairs, clampStair(draftMetrics(draft), stair)] };
}

/** Replace a stair with an edited copy, held inside the limits. */
export function replaceStair(draft: MapDraft, stair: TraceStair): MapDraft {
	const metrics = draftMetrics(draft);
	let changed = false;
	const stairs = draft.stairs.map((existing) => {
		if (existing.stair_id !== stair.stair_id) return existing;
		const next = clampStair(metrics, stair);
		if (JSON.stringify(next) === JSON.stringify(existing)) return existing;
		changed = true;
		return next;
	});
	return changed ? { ...draft, stairs } : draft;
}

export function removeStair(draft: MapDraft, id: string): MapDraft {
	const stairs = draft.stairs.filter((stair) => stair.stair_id !== id);
	return stairs.length === draft.stairs.length ? draft : { ...draft, stairs };
}

// ── Map rotation ──────────────────────────────────────────────────────

/**
 * Turn the map a quarter: 90 is clockwise, 270 counter-clockwise. The
 * rotation is a view setting (`orientation`); no coordinate in the draft
 * changes, so nothing can drift however often the map is turned.
 */
export function rotateMap(draft: MapDraft, turn: 90 | 270): MapDraft {
	const orientation = ((draft.orientation + turn) % 360) as MapDraft["orientation"];
	return { ...draft, orientation };
}

// ── Flip, icon tiers ──────────────────────────────────────────────────

/** Mirror placed desks or objects left to right (again to undo). */
export function toggleFlip(draft: MapDraft, ids: string[]): MapDraft {
	const patches: Record<string, { flip: boolean }> = {};
	for (const id of ids) {
		const position = draft.positions[id];
		if (position) patches[id] = { flip: !position.flip };
	}
	return patchPositions(draft, patches);
}

/** Put an icon on a size tier: the tier is stored and its long side takes the tier's pixels. */
export function setIconTier(
	draft: MapDraft,
	id: string,
	tier: IconTier,
	template: { width: number; height: number },
): MapDraft {
	const longSide = Math.max(template.width, template.height);
	if (longSide <= 0 || !draft.positions[id]) return draft;
	const size = clampSize(
		draftMetrics(draft),
		"icon",
		template,
		(draftMetrics(draft).iconTiers[tier] / longSide) * template.width,
	);
	return patchPositions(updateIcon(draft, id, { size_tier: tier }), { [id]: size });
}
