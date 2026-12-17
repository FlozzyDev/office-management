/**
 * Shared Section Color Helpers
 * Used by the map viewer + editor for section rendering.
 */

import { DEFAULT_SPACE_FILL_COLOR, SPACE_TYPE_FILL_COLORS } from "../colors";
import { DEFAULT_WALL_COLOR } from "../constants";
import type { SpaceTypeCategory } from "../types";
import type { SectionType } from "./types";

/**
 * Get fill color for a section type (hex string for canvas/builder use).
 *
 * For `wall-filler`, callers should pass the current foundation strokeColor as
 * the `wallColorOverride` so the filler tracks the wall color. When omitted
 * we fall back to DEFAULT_WALL_COLOR so static usages (e.g. converters) still
 * produce a sensible value.
 */
export function getSectionFillColor(
	sectionType: SectionType,
	spaceTypeCategory?: SpaceTypeCategory,
	wallColorOverride?: string,
): string {
	if (sectionType === "wall-filler") {
		return wallColorOverride ?? DEFAULT_WALL_COLOR;
	}
	if (spaceTypeCategory) {
		return SPACE_TYPE_FILL_COLORS[spaceTypeCategory] ?? DEFAULT_SPACE_FILL_COLOR;
	}
	return DEFAULT_SPACE_FILL_COLOR;
}
