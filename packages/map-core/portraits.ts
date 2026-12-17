/**
 * Portrait State Configuration System
 *
 * Defines all visual properties for desk space portraits as config objects.
 * The renderer reads config and never makes visual decisions itself.
 * To change any visual: edit the config object, no rendering code changes needed.
 *
 * Colors here are 0xRRGGBB NUMBERS — the one place in map-core that isn't hex
 * strings, because every consumer feeds them straight into a stroke/fill call.
 */

/**
 * Data required to render a portrait.
 */
export interface SpacePortraitData {
	/** Owner (assigned user) */
	ownerId?: string;
	ownerAvatarUrl?: string;

	/** Current/filtered reservation */
	reservationType?: "single" | "multiple" | "meeting";
	reservedUserId?: string;
	reservedUserAvatarUrl?: string;
	reservationCount?: number;

	/** Multi resources only: slots still open for the time being viewed */
	openSlots?: number;

	/** Availability status */
	status: "available" | "busy" | "unavailable";

	/** Whether the user has checked in to their reservation */
	checkedIn?: boolean;

	/** Whether the space is owner-restricted for the current user */
	restricted?: boolean;
}

/** All possible portrait visual states */
export type PortraitState =
	| "available" // No reservation, no owner, user has access
	| "unavailable" // No reservation, no owner, user has NO access
	| "reserved" // Active reservation, not checked in
	| "checked_in" // Active reservation, user checked in
	| "owner_idle" // Assigned owner, no active reservation
	| "owner_restricted" // Assigned owner, restricted, no active reservation
	| "owner_reserved" // Assigned owner + active reservation (not checked in)
	| "owner_checked_in"; // Assigned owner + active reservation (checked in)

/** Visual configuration for a portrait state */
export interface PortraitStateConfig {
	/** Whether the portrait is visible at all */
	visible: boolean;

	stroke: {
		color: number; // hex color
		width: number;
		dashed: boolean;
		dashCount?: number; // number of dashes (for dashed mode)
	};

	fill: {
		type: "solid" | "avatar" | "none";
		color?: number; // for "solid" type
		opacity?: number; // fill opacity (0-1)
	};

	/** Avatar behavior when fill.type is "avatar" */
	avatar?: {
		source: "reservation" | "owner";
		opacity: number;
		showPlaceholder: boolean; // white bg behind avatar
	};

	/** Optional centered glyph drawn over the fill (no text) */
	glyph?: {
		shape: "plus";
		color: number;
	};
}

/** What is drawn in the middle of a node: the "+" or a multi resource's open-slot count. */
export type PortraitGlyph =
	| { shape: "plus"; color: number }
	| { shape: "count"; value: number; color: number };

/** Portrait stroke/fill color constants (single source of truth) */
export const PORTRAIT_COLORS = {
	white: 0xffffff,
	/** Warm light grey for portrait strokes — sits between cream background
	 *  and gray-300. Replaces white for `available` and `owner_idle` strokes
	 *  which were washing out on the cream canvas. */
	strokeGrey: 0xd6d3cc,
	green: 0x22c55e, // Tailwind green-500 (checked in)
	orange: 0xdaa14a, // Amber/orange (reserved, not checked in)
	red: 0xb5453a, // Soft crimson (restricted)
} as const;

/**
 * State configuration for all desk portrait visual states.
 * Edit these values to change visuals — no renderer changes needed.
 */
export const DESK_PORTRAIT_STATES: Record<PortraitState, PortraitStateConfig> = {
	available: {
		// "Bookable seat" invitation — solid white circle, vivid green ring,
		// centered "+" glyph (matches the marketing hero's empty-seat look).
		visible: true,
		stroke: {
			color: PORTRAIT_COLORS.green,
			width: 4,
			dashed: false,
		},
		fill: { type: "solid", color: PORTRAIT_COLORS.white, opacity: 1 },
		glyph: { shape: "plus", color: 0x2a2925 },
	},
	unavailable: {
		visible: false, // portrait disappears
		stroke: { color: 0, width: 0, dashed: false },
		fill: { type: "none" },
	},
	reserved: {
		visible: true,
		stroke: { color: PORTRAIT_COLORS.orange, width: 4, dashed: false },
		fill: { type: "avatar" },
		avatar: {
			source: "reservation",
			opacity: 1.0,
			showPlaceholder: true,
		},
	},
	checked_in: {
		visible: true,
		stroke: { color: PORTRAIT_COLORS.green, width: 4, dashed: false },
		fill: { type: "avatar" },
		avatar: {
			source: "reservation",
			opacity: 1.0,
			showPlaceholder: true,
		},
	},
	owner_idle: {
		visible: true,
		stroke: { color: PORTRAIT_COLORS.strokeGrey, width: 4, dashed: false },
		fill: { type: "avatar" },
		avatar: { source: "owner", opacity: 0.5, showPlaceholder: true },
	},
	owner_restricted: {
		visible: true,
		stroke: {
			color: PORTRAIT_COLORS.red,
			width: 4,
			dashed: true,
			dashCount: 12,
		},
		fill: { type: "avatar" },
		avatar: { source: "owner", opacity: 0.5, showPlaceholder: true },
	},
	owner_reserved: {
		visible: true,
		stroke: { color: PORTRAIT_COLORS.orange, width: 4, dashed: false },
		fill: { type: "avatar" },
		avatar: {
			source: "reservation",
			opacity: 1.0,
			showPlaceholder: true,
		},
	},
	owner_checked_in: {
		visible: true,
		stroke: { color: PORTRAIT_COLORS.green, width: 4, dashed: false },
		fill: { type: "avatar" },
		avatar: {
			source: "reservation",
			opacity: 1.0,
			showPlaceholder: true,
		},
	},
};

/**
 * Determine portrait state from data.
 * Resolution priority: checked-in states > reservation states > owner > availability
 */
export function resolvePortraitState(data: SpacePortraitData): PortraitState {
	const hasReservation = !!data.reservationType;
	const hasOwner = !!data.ownerId;
	const isCheckedIn = !!data.checkedIn;

	if (hasReservation && isCheckedIn && hasOwner) return "owner_checked_in";
	if (hasReservation && isCheckedIn) return "checked_in";
	if (hasReservation && hasOwner) return "owner_reserved";
	if (hasReservation) return "reserved";
	if (hasOwner && data.restricted) return "owner_restricted";
	if (hasOwner) return "owner_idle";
	if (data.status === "unavailable") return "unavailable";
	return "available";
}

/**
 * The glyph for a node in `state`. A multi resource with a slot open shows
 * how many are open in place of the "+".
 */
export function resolvePortraitGlyph(
	data: SpacePortraitData,
	state: PortraitState = resolvePortraitState(data),
): PortraitGlyph | undefined {
	const glyph = DESK_PORTRAIT_STATES[state].glyph;
	if (!glyph) return undefined;
	if (data.openSlots !== undefined && data.openSlots > 0) {
		return { shape: "count", value: data.openSlots, color: glyph.color };
	}
	return glyph;
}
