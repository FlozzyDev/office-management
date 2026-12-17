/**
 * Space Group color presets — THE fixed palette for space-group tag colors.
 * Lives in core-domain so the API can validate group colors against it and
 * the web app can render the same swatches. No freeform colors.
 */

export interface SpaceGroupColorPreset {
	key: string;
	name: string;
	hex: string;
}

export const SPACE_GROUP_COLOR_PRESETS: SpaceGroupColorPreset[] = [
	{ key: "sage", name: "Sage", hex: "#5C9069" },
	{ key: "teal", name: "Teal", hex: "#3E8A7E" },
	{ key: "terracotta", name: "Terracotta", hex: "#A85E45" },
	{ key: "amber", name: "Amber", hex: "#DAA14A" },
	{ key: "blue", name: "Blue", hex: "#5B7FA6" },
	{ key: "moss", name: "Moss", hex: "#7A8A4F" },
	{ key: "clay", name: "Clay", hex: "#B87E5C" },
	{ key: "plum", name: "Plum", hex: "#8A5E7A" },
	{ key: "slate", name: "Slate", hex: "#6B7A85" },
	{ key: "sand", name: "Sand", hex: "#C0A878" },
];

export const SPACE_GROUP_COLOR_HEXES = SPACE_GROUP_COLOR_PRESETS.map((p) => p.hex);
