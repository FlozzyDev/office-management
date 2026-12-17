/**
 * Object color themes — the finish system for map objects (furniture,
 * equipment, decor). Five concrete warm finishes; each is a 3-role ramp.
 * See tasks/theming-proposal.md for the research behind the taxonomy
 * (Animal-Crossing/IKEA-style named finishes, not abstract tones).
 *
 * How theming renders (the SVG contract):
 * - Object SVGs are authored on the GREY (theme 0) base with reserved role
 *   classes. Only two classes are ever restyled by the theme pipeline:
 *     .themeable    → theme.primary   (dominant surface: seat, top, body)
 *     .themeable-2  → theme.secondary (structure: frame, legs, backrest)
 *   The pipeline prepends ONE internal <style> block with RESOLVED hexes —
 *   never CSS vars, because these SVGs rasterize via Blob→<img>→canvas,
 *   an isolated document that external CSS can't reach.
 * - Everything else never re-themes:
 *     .neutral      → thin details (seams, grain, handles) — authored grey,
 *                     NOT style-injected (multi-tone neutrals stay intact)
 *     .accent-*     → hue-locked accents (foliage, water, books, whites) —
 *                     semantic markers only, never restyled
 * - Icons are the trivial case: one `.tint` class, restyled to the user's
 *   default icon color.
 */

/** Theme ids — persisted on placed FloorObjects, so keep stable. */
export const OBJECT_THEME_IDS = ["grey", "oak", "walnut", "cream", "pewter"] as const;
export type ObjectThemeId = (typeof OBJECT_THEME_IDS)[number];

export interface ObjectTheme {
	id: ObjectThemeId;
	label: string;
	/** Dominant themeable surface (.themeable) */
	primary: string;
	/** Supporting structure (.themeable-2) */
	secondary: string;
	/** Darkest edge/frame tone — used for outline-role parts and swatch UI */
	outline: string;
}

/**
 * The five finishes. Grey is theme 0 — the authored base and the default
 * for every placed object. Ramps are low-chroma and warm so objects recede
 * beneath the sage/amber/terracotta interactive layer (COZY1.0).
 */
export const OBJECT_THEMES: readonly ObjectTheme[] = [
	{ id: "grey", label: "Grey", primary: "#D8D2C7", secondary: "#B3AC9E", outline: "#8A8578" },
	{ id: "oak", label: "Oak", primary: "#C9AB82", secondary: "#B08E62", outline: "#7E6244" },
	{ id: "walnut", label: "Walnut", primary: "#8A6A4C", secondary: "#6E5238", outline: "#4A3626" },
	{ id: "cream", label: "Cream", primary: "#EAE3D4", secondary: "#D6CDBA", outline: "#A69C86" },
	{ id: "pewter", label: "Pewter", primary: "#ADA79B", secondary: "#918B7F", outline: "#625D52" },
] as const;

export function getObjectTheme(id: ObjectThemeId): ObjectTheme {
	return OBJECT_THEMES.find((t) => t.id === id) ?? OBJECT_THEMES[0];
}

/**
 * Grey base ramp — the authoring palette for object SVGs. `.themeable` and
 * `.themeable-2` default to primary/secondary; `.neutral` details are
 * authored from these four and never restyled.
 */
export const OBJECT_GREY_BASE = {
	highlight: "#EDEAE3", // grey-100
	primary: "#D8D2C7", // grey-300 (= Grey theme primary)
	secondary: "#B3AC9E", // grey-500 (= Grey theme secondary)
	outline: "#8A8578", // grey-700 (= Grey theme outline; unchanged from legacy frame grey)
} as const;

/**
 * Hue-locked static accents — never re-theme, constant across all five
 * finishes. Deliberately mid-value and absent from every theme ramp so
 * they stay legible on Cream and Walnut alike. Max ~2 accent hues per
 * small object (calm budget).
 */
export const OBJECT_ACCENTS = {
	/** Plant foliage — deeper than brand sage #5C9069 so greenery never
	 * reads as a selectable/bookable sage space. */
	foliage: "#557B4E",
	foliageHighlight: "#7BA06B",
	/** Water (cooler bottles, future sinks/taps) — dusty, not UI-blue. */
	water: "#6E9BB5",
	waterHighlight: "#9CC0D3",
	/** Fixed warm white — whiteboard boards, printer paper, lamp glow,
	 * bottle plastic. */
	white: "#FAF8F2",
	/** Fixed dark screen tone — TV/monitor glass. */
	screen: "#625D52",
	/** Assorted muted multicolor — bookshelf spines, future play items. */
	multi: ["#C08256", "#C6A24C", "#5E9088", "#A9584C", "#6E86A6", "#8A6B84"],
} as const;

/**
 * Default per-category theme applicability (curated — never force every
 * finish onto every object; "not themeable" is a valid state):
 * - seating / tables / storage: all five
 * - equipment (printers, coolers, displays): grey, pewter, cream
 * - decor pots/bases: all five (accents stay locked)
 * - rugs, whiteboards, signage: none (single plausible material)
 * Per-template applicability is declared where templates are seeded.
 */
export const EQUIPMENT_THEME_IDS: readonly ObjectThemeId[] = ["grey", "pewter", "cream"];
