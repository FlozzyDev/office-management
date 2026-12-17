/**
 * Renderer-agnostic map palette.
 *
 * All colors are hex STRINGS (or `rgba(...)` strings where a fill needs
 * alpha). Renderers convert with `hexToNumber` (PixiJS) or consume the
 * string directly (CSS).
 */

import type { SectionType } from "./sections/types";
import type { SpaceAvailabilityStatus, SpaceTypeCategory } from "./types";

/**
 * Convert a `#rrggbb` string to the 0xRRGGBB number renderers like PixiJS
 * want. Tolerates a missing leading `#`.
 */
export function hexToNumber(hex: string): number {
	return Number.parseInt(hex.replace("#", ""), 16);
}

/**
 * Per-category fill colors for space-area sections.
 * Keyed by SpaceTypeCategory (stable identity) — never by display name.
 * Categories without an entry (workspace, parking — point-based types that
 * don't form areas) fall back to sage green (#5C9069).
 */
export const SPACE_TYPE_FILL_COLORS: Partial<Record<SpaceTypeCategory, string>> = {
	room: "#5B8FA8",
	office: "#8B6BAE",
	aoi: "#DAA14A",
};

/** Sage-green fallback fill for space-areas with no category-specific color. */
export const DEFAULT_SPACE_FILL_COLOR = "#5C9069";

/**
 * Default section colors. The space-area entry covers reservable polygons
 * (Meeting Rooms / Offices / Areas of Interest); per-space-type variants are
 * layered on top via `getSectionTypeColors`. The wall-filler entry is a
 * placeholder for type-completeness — fillers are painted in the live wall
 * color by the dedicated filler renderer, not from this map.
 */
export const SECTION_TYPE_COLORS: Record<
	SectionType,
	{ fill: string; stroke: string; label: string }
> = {
	"space-area": {
		fill: "rgba(92, 144, 105, 0.3)",
		stroke: "#5C9069",
		label: "Space",
	},
	"wall-filler": {
		fill: "#CFC2AB",
		stroke: "#CFC2AB",
		label: "Wall Filler",
	},
};

/**
 * Get section colors, optionally per-space-type-category (room / office /
 * area-of-interest get distinct hues). Keyed by SpaceTypeCategory — display
 * names are never used for logic.
 */
export function getSectionTypeColors(
	sectionType: SectionType,
	spaceTypeCategory?: SpaceTypeCategory,
): { fill: string; stroke: string; label: string } {
	if (spaceTypeCategory) {
		switch (spaceTypeCategory) {
			case "room":
				return {
					fill: "rgba(91, 143, 168, 0.3)",
					stroke: "#5B8FA8",
					label: "Space",
				};
			case "office":
				return {
					fill: "rgba(139, 107, 174, 0.3)",
					stroke: "#8B6BAE",
					label: "Space",
				};
			case "aoi":
				return {
					fill: "rgba(218, 161, 74, 0.8)",
					stroke: "#DAA14A",
					label: "Space",
				};
		}
	}
	return SECTION_TYPE_COLORS[sectionType];
}

/**
 * Availability colors for spaces on the map.
 * Sage green = available (positive), warm amber = booked (in use),
 * terracotta = unavailable (restricted), warm gray = not reservable.
 */
export const AVAILABILITY_COLORS: Record<
	SpaceAvailabilityStatus,
	{ fill: string; stroke: string; label: string }
> = {
	available: {
		fill: "rgba(221, 233, 223, 1)", // light sage
		stroke: "#5C9069", // sage green
		label: "Available",
	},
	booked: {
		fill: "rgba(240, 224, 189, 1)", // warm gold
		stroke: "#DAA14A", // warm amber
		label: "Booked",
	},
	unavailable: {
		fill: "rgba(227, 195, 181, 1)", // warm terracotta
		stroke: "#A85E45", // terracotta
		label: "Unavailable",
	},
	not_reservable: {
		fill: "rgba(245, 244, 240, 1)", // warm gray-100
		stroke: "#B5B1A9", // warm gray-400
		label: "Not Reservable",
	},
};

/** Stroke width (world px) of the selection ring drawn around a space. */
export const SPACE_SELECTION_RING_WIDTH = 5;

/** Selection-ring colors keyed by the space's live state. */
export const SPACE_SELECTION_RING_COLORS = {
	available: "#5c9069", // sage green
	booked: "#daa14a", // amber (booked)
	restricted: "#b5453a", // soft crimson (owner-restricted)
	unavailable: "#9ca3af", // warm gray
} as const;

/** Sage green used for every "this thing is selected" affordance. */
export const SELECTION_COLOR = "#5c9069";
