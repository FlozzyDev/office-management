/**
 * Which floor a map surface should open on — the mobile Map tab's initial
 * floor, and the same rule web's dashboard "favorite map" can adopt.
 *
 * A RESOLUTION RULE, never persisted (same stance as admin's
 * `useEffectiveFavoriteFloor`): favorites in the database only ever hold what
 * a user explicitly starred. Everything else is computed at read time, so new
 * users, new floors and deleted floors need no bookkeeping:
 *
 *   1. `defaultFloorCandidates` — the org's VISIBLE floors (not hidden, and no
 *      hidden building/site above them — admin's hierarchical "Disabled"
 *      semantics) in site → building → floor order, with the user's starred
 *      favorite moved to the front when it is one of them. An unknown, deleted
 *      or hidden favorite simply isn't in the list, so callers fall through.
 *   2. `floorHasBuiltMap` — "this floor has a real map": walls or placed spaces. The
 *      consumer walks the candidates and opens the first one that passes.
 */

export interface DefaultFloorPlaceLike {
	_id: string;
	type: string;
	name: string;
	parent_id?: string | null;
	/** Fractional index within the parent; falls back to the name. */
	orderKey?: string;
	/** Admin "Disabled" toggle — inherited by everything below it. */
	is_hidden?: boolean;
}

export interface BuiltMapTraceLike {
	foundation?: { edges?: unknown[] } | null;
}

/**
 * Content-based "has a map" check: a floor with walls or placed spaces.
 * Mobile uses it to pick which floor to open.
 */
export function floorHasBuiltMap(
	trace: BuiltMapTraceLike | null | undefined,
	spacesCount: number,
): boolean {
	if (!trace) return false;
	if ((trace.foundation?.edges?.length ?? 0) >= 3) return true;
	return spacesCount > 0;
}

function byOrder<P extends DefaultFloorPlaceLike>(a: P, b: P): number {
	return (a.orderKey ?? a.name).localeCompare(b.orderKey ?? b.name);
}

/**
 * Visible floors in hierarchy order, favorite first. Empty when the org has
 * no visible floors at all.
 */
export function defaultFloorCandidates<P extends DefaultFloorPlaceLike>(
	places: readonly P[],
	favoritePlaceId?: string | null,
): P[] {
	const childrenOf = (parentId: string | null, type: string): P[] =>
		places.filter((p) => p.type === type && (p.parent_id ?? null) === parentId).sort(byOrder);

	const visible: P[] = [];
	const pushFloorsOf = (building: P) => {
		for (const floor of childrenOf(building._id, "Floor")) {
			if (!floor.is_hidden) visible.push(floor);
		}
	};

	const placedBuildings = new Set<string>();
	for (const site of childrenOf(null, "Site")) {
		for (const building of childrenOf(site._id, "Building")) {
			placedBuildings.add(building._id);
			if (!site.is_hidden && !building.is_hidden) pushFloorsOf(building);
		}
	}
	// Buildings whose site isn't in the list (defensive) still count, in their own order.
	const orphanBuildings = places
		.filter((p) => p.type === "Building" && !placedBuildings.has(p._id))
		.sort(byOrder);
	for (const building of orphanBuildings) {
		if (!building.is_hidden) pushFloorsOf(building);
	}

	if (favoritePlaceId) {
		const at = visible.findIndex((floor) => floor._id === favoritePlaceId);
		if (at > 0) {
			const [favorite] = visible.splice(at, 1);
			if (favorite) visible.unshift(favorite);
		}
	}
	return visible;
}
