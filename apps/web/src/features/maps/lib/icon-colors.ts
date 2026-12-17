/**
 * Icon tint presets — THE fixed palette for map icon glyph colors. The
 * icon palette's "Default Color" picker renders these as swatches (same
 * picker component as label backgrounds); newly placed icons snapshot the
 * selected hex onto FloorIcon.color. Grey is first and is the default —
 * it matches the icons' authored base (#8A8578), so "no color chosen"
 * and "grey chosen" look identical on the map.
 *
 * Deliberately deeper/mid-value than the label-background pastels: these
 * paint small glyphs on the floor, not pill backgrounds.
 */

export interface IconColorPreset {
	key: string;
	name: string;
	hex: string;
}

export const ICON_COLOR_PRESETS: IconColorPreset[] = [
	{ key: "grey", name: "Grey", hex: "#8A8578" },
	{ key: "sage", name: "Sage", hex: "#5C9069" },
	{ key: "amber", name: "Amber", hex: "#B98A45" },
	{ key: "terracotta", name: "Terracotta", hex: "#A85E45" },
	{ key: "blue", name: "Blue", hex: "#5B7FA6" },
	{ key: "plum", name: "Plum", hex: "#8A6B84" },
];

/** Authored icon base grey — the default when nothing is picked. */
export const ICON_COLOR_DEFAULT = ICON_COLOR_PRESETS[0].hex;
