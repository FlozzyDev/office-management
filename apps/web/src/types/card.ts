export type CardMode = "full" | "small" | "mini";

export interface CardModeConfig {
	mode: CardMode;
	showAvatar: boolean;
	showEmail: boolean;
	showGroups: boolean;
	showIndex: "primary" | "badge" | "subtle" | "hidden";
}

export const CARD_MODE_CONFIG: Record<CardMode, CardModeConfig> = {
	full: {
		mode: "full",
		showAvatar: true,
		showEmail: true,
		showGroups: true,
		showIndex: "subtle",
	},
	small: {
		mode: "small",
		showAvatar: true,
		showEmail: false,
		showGroups: false,
		showIndex: "badge",
	},
	mini: {
		mode: "mini",
		showAvatar: false,
		showEmail: false,
		showGroups: false,
		showIndex: "primary",
	},
};

// Card size constants
export const CARD_SIZES = {
	full: {
		width: 260,
		height: 140,
	},
	small: {
		width: 90,
		height: 90,
	},
	mini: {
		width: 40,
		height: 40,
	},
} as const;
