/**
 * Per-template theme applicability — which finishes an object template
 * offers (see tasks/theming-proposal.md §1 and core-domain object-themes).
 *
 * Curated, never forced (the Animal-Crossing/IKEA rule):
 * - Seating / Tables / Storage / Structure / Decor: all five finishes
 * - Equipment / Kitchen appliances / Facilities units: Grey / Pewter /
 *   Cream (wood appliances and lockers are implausible)
 * - Single-material objects (rugs, whiteboard, car): grey only → no theme
 *   picker at all ("not customizable" is a valid state)
 *
 * WHEN ADDING A NEW OBJECT: decide its themes here (by category default or
 * a NON_THEMEABLE entry) — ask "is wood plausible for this thing?" — and
 * author its SVG with role classes on the grey base.
 */

import { EQUIPMENT_THEME_IDS, OBJECT_THEME_IDS, type ObjectThemeId } from "@app/core-domain";

/** Display names of templates with a single plausible material.
 *  Family display names — applicability is per-family (all variants share it). */
const NON_THEMEABLE_NAMES = new Set(["Whiteboard", "Rug", "Car", "Ping Pong", "Sink"]);

/** Categories restricted to the non-wood finishes. */
const EQUIPMENT_LIKE_CATEGORIES = new Set(["Equipment", "Kitchen", "Facilities"]);

export function getApplicableThemes(template: {
	name?: string;
	category?: string;
}): ObjectThemeId[] {
	if (template.name && NON_THEMEABLE_NAMES.has(template.name)) return ["grey"];
	if (template.category && EQUIPMENT_LIKE_CATEGORIES.has(template.category)) {
		return [...EQUIPMENT_THEME_IDS];
	}
	return [...OBJECT_THEME_IDS];
}
