/**
 * Renderer-agnostic map constants.
 *
 * Everything here is a plain value shared by the map renderers. Colors are hex STRINGS — each
 * renderer converts to whatever its API wants.
 */

import { DEFAULT_MAP_METRICS } from "./metrics";

// ── Walls ───────────────────────────────────────────────────────────────

/** Default wall stroke color when a foundation hasn't picked one. */
export const DEFAULT_WALL_COLOR = "#CFC2AB";

/**
 * Maximum perpendicular distance (world px) for a door/window to be
 * considered "on" a wall segment when cutting gaps out of it.
 */
export const WALL_GAP_SNAP_THRESHOLD = 10;

// ── Doors ───────────────────────────────────────────────────────────────

/** Default door color. */
export const DEFAULT_DOOR_COLOR = "#f59e0b";

/** Length of a door that stores none. Renderers read `MapMetrics.doorLength`. */
export const DEFAULT_DOOR_LENGTH_PX = DEFAULT_MAP_METRICS.doorLength.default;

// ── Windows ─────────────────────────────────────────────────────────────

/**
 * Window thickness as a fraction of the wall it sits on — windows are drawn
 * as glass centered on the wall centerline, slightly thinner than the wall.
 */
export const WINDOW_THICKNESS_RATIO = 0.75;

/** Pale-blue glass fill (warm-blue tone consistent with COZY1.0). */
export const WINDOW_COLOR = "#b8d4e8";

/** Slightly darker blue for the window's outline. */
export const WINDOW_BORDER_COLOR = "#5b7fa6";

// ── Sections ────────────────────────────────────────────────────────────

/** Dashed-outline geometry for section polygons (viewer + admin). */
export const SECTION_DASH_LENGTH = 12;
export const SECTION_DASH_GAP = 8;
export const SECTION_DASH_WIDTH = 3;
export const SECTION_DASH_ALPHA = 1;

/** How strongly a zone is tinted with its category colour. */
export const SECTION_FILL_ALPHA = 0.22;

// ── Labels ──────────────────────────────────────────────────────────────

/** Font stack used for every on-canvas map label. */
export const LABEL_FONT_FAMILY = "Nunito, DM Sans, Inter, sans-serif";

/** Font weight used for every on-canvas map label. */
export const LABEL_FONT_WEIGHT = "700";

/** Letter spacing (world px) used for every on-canvas map label. */
export const LABEL_LETTER_SPACING = 0.5;
