/**
 * Label background presets — THE fixed palette for label pill backgrounds
 * across every label kind (space, icon, freestanding, section). Panels
 * render these as swatches only (no freeform picker) so maps can't drift
 * into a half-dozen accidental background colors.
 */

export interface LabelBackgroundPreset {
	key: string;
	name: string;
	hex: string;
}

export const LABEL_BACKGROUND_PRESETS: LabelBackgroundPreset[] = [
	{ key: "gray", name: "Warm Gray", hex: "#E8E5DD" },
	{ key: "paper", name: "Paper", hex: "#F5F0E4" },
	{ key: "white", name: "White", hex: "#FFFFFF" },
	{ key: "sage", name: "Sage", hex: "#DCE9DF" },
	{ key: "amber", name: "Amber", hex: "#F3E2C6" },
	{ key: "blue", name: "Blue", hex: "#DCE4EE" },
];

/** The default pill color when none is stored (the historical warm gray). */
export const LABEL_BACKGROUND_DEFAULT = LABEL_BACKGROUND_PRESETS[0].hex;
