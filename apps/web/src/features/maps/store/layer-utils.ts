/**
 * Layer Hierarchy & Cascade Utilities
 * Pure functions for the layered visibility/lock system in Map Viewer admin mode.
 *
 * Hierarchy:
 *   Structure
 *   ├── walls
 *   │   └── doors
 *   ├── floor
 *   └── floorplan
 *
 *   Content
 *   ├── areas
 *   │   └── areas:{typeName}  (dynamic, e.g. "areas:Meeting Room")
 *   ├── spaces
 *   │   └── spaces:{typeName}  (dynamic, e.g. "spaces:Desk")
 *   ├── icons
 *   └── objects
 */

// ── Layer ID Types ───────────────────────────────────────────────────

/** Static layer IDs (always present in the tree) */
export type StaticLayerId =
	| "walls"
	| "doors"
	| "floor"
	| "floorplan"
	| "areas"
	| "spaces"
	| "icons"
	| "objects";

/** All possible layer IDs — static or dynamic (prefixed with parent) */
export type LayerId = StaticLayerId | `areas:${string}` | `spaces:${string}`;

// ── Static Hierarchy ─────────────────────────────────────────────────

/** Parent mapping for static layers (only layers that have a parent) */
const LAYER_PARENT: Partial<Record<StaticLayerId, StaticLayerId>> = {
	doors: "walls",
};

/** All static layer IDs in tree order */
export const ALL_STATIC_LAYERS: StaticLayerId[] = [
	"walls",
	"doors",
	"floor",
	"floorplan",
	"areas",
	"spaces",
	"icons",
	"objects",
];

// ── Pure Functions ───────────────────────────────────────────────────

/** Extract the static layer ID from a potentially dynamic LayerId */
export function getStaticLayerId(id: LayerId): StaticLayerId {
	const colonIdx = id.indexOf(":");
	if (colonIdx !== -1) {
		return id.slice(0, colonIdx) as StaticLayerId;
	}
	return id as StaticLayerId;
}

/** Get the parent layer ID, or null for root layers */
export function getParentLayerId(id: LayerId): StaticLayerId | null {
	// Dynamic IDs: parent is the prefix (e.g., "areas:Meeting Room" → "areas")
	if (id.indexOf(":") !== -1) {
		return getStaticLayerId(id);
	}
	// Static IDs: look up in hierarchy
	return LAYER_PARENT[id as StaticLayerId] ?? null;
}

/** Walk up the tree and return all ancestor layer IDs (max depth 2) */
export function getAncestors(id: LayerId): StaticLayerId[] {
	const ancestors: StaticLayerId[] = [];
	let current: StaticLayerId | null = getParentLayerId(id);
	while (current) {
		ancestors.push(current);
		current = LAYER_PARENT[current] ?? null;
	}
	return ancestors;
}

/**
 * Check if a layer is effectively visible.
 * A layer is visible if it AND all its ancestors are visible.
 * Missing entries default to `true`.
 */
export function isLayerVisible(id: LayerId, vis: Record<string, boolean>): boolean {
	if (vis[id] === false) return false;
	for (const ancestor of getAncestors(id)) {
		if (vis[ancestor] === false) return false;
	}
	return true;
}

/**
 * Check if a layer is effectively locked.
 * A layer is locked if it OR any ancestor is locked.
 * Missing entries default to `false`.
 */
export function isLayerLocked(id: LayerId, locked: Record<string, boolean>): boolean {
	if (locked[id] === true) return true;
	for (const ancestor of getAncestors(id)) {
		if (locked[ancestor] === true) return true;
	}
	return false;
}
