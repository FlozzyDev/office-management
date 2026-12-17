import type { Place } from "@/lib/api";

/**
 * Result of checking a place's effective disabled state
 */
export interface DisabledState {
	/** Whether the place is effectively disabled (itself or any ancestor) */
	isDisabled: boolean;
	/** Whether disabled directly on this place */
	isDirectlyDisabled: boolean;
	/** Whether disabled is inherited from a parent */
	isInherited: boolean;
	/** The ancestor place that caused the inherited disabled state (if any) */
	inheritedFrom: Place | null;
}

/**
 * Check if a place is effectively disabled (cascade read)
 *
 * A place is effectively disabled if:
 * - It has is_hidden = true directly, OR
 * - Any of its ancestors (parent, grandparent, etc.) has is_hidden = true
 *
 * This implements "cascade read" - we traverse up the parent chain to determine
 * effective state, preserving each place's own setting.
 *
 * @param place - The place to check
 * @param allPlaces - All places in the organization (for parent lookup)
 * @returns DisabledState with details about the disabled state
 */
export function getEffectiveDisabledState(place: Place, allPlaces: Place[]): DisabledState {
	// Check if directly disabled
	if (place.is_hidden) {
		return {
			isDisabled: true,
			isDirectlyDisabled: true,
			isInherited: false,
			inheritedFrom: null,
		};
	}

	// Traverse up parent chain to check for inherited disabled state
	let currentParentId = place.parent_id;
	while (currentParentId) {
		const parent = allPlaces.find((p) => p._id === currentParentId);
		if (!parent) break;

		if (parent.is_hidden) {
			return {
				isDisabled: true,
				isDirectlyDisabled: false,
				isInherited: true,
				inheritedFrom: parent,
			};
		}

		currentParentId = parent.parent_id;
	}

	// Not disabled
	return {
		isDisabled: false,
		isDirectlyDisabled: false,
		isInherited: false,
		inheritedFrom: null,
	};
}

/**
 * Get all ancestors of a place (parent, grandparent, etc.)
 *
 * @param place - The place to get ancestors for
 * @param allPlaces - All places in the organization
 * @returns Array of ancestor places, from immediate parent to root
 */
export function getAncestors(place: Place, allPlaces: Place[]): Place[] {
	const ancestors: Place[] = [];
	let currentParentId = place.parent_id;

	while (currentParentId) {
		const parent = allPlaces.find((p) => p._id === currentParentId);
		if (!parent) break;
		ancestors.push(parent);
		currentParentId = parent.parent_id;
	}

	return ancestors;
}

/**
 * Find the Site ancestor for a place
 *
 * @param place - The place to find Site for
 * @param allPlaces - All places in the organization
 * @returns The Site ancestor, or null if not found
 */
export function findSiteAncestor(place: Place, allPlaces: Place[]): Place | null {
	if (place.type === "Site") return place;

	const ancestors = getAncestors(place, allPlaces);
	return ancestors.find((p) => p.type === "Site") ?? null;
}
