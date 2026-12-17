/**
 * Shared structural types for the platform-independent map brain.
 *
 * Every type here is DATA ONLY — no renderer handles, no React, no DOM.
 * Types are deliberately *structural* (minimal `…Like` shapes) so richer
 * consumer types (the admin API client's `Reservation`, `User`, `Space`, …)
 * satisfy them without map-core depending on any app.
 */

/** Space type category — mirrors `SpaceType.category` in @app/core-domain. */
export type SpaceTypeCategory = "workspace" | "spot" | "room" | "office" | "parking" | "aoi";

/** A 2D point in world pixels. */
export interface Point {
	x: number;
	y: number;
}

// ── Users ───────────────────────────────────────────────────────────────

/** Minimal user shape needed for display names and avatars. */
export interface UserLike {
	firstName?: string;
	lastName?: string;
	name?: string;
	email: string;
	avatar?: {
		type: "generated" | "custom" | "preset";
		url?: string;
		presetId?: string;
	};
}

/** Minimal reservation participant (organizer / attendee) shape. */
export interface ParticipantLike {
	user_id?: string;
	email: string;
	display_name?: string;
	avatar?: { type: "generated" | "custom" | "preset"; url?: string; presetId?: string };
	response_status?: string;
}

// ── Reservations ────────────────────────────────────────────────────────

/**
 * Minimal reservation shape used by the availability / schedule logic.
 * `date` is a YYYY-MM-DD string in the place's timezone; the datetimes are
 * ISO strings (absent for all-day reservations).
 */
export interface ReservationLike {
	status?: string;
	is_all_day?: boolean;
	date: string;
	start_datetime?: string | null;
	end_datetime?: string | null;
	/** "checked_in" makes a timed reservation active before its start (early check-in). */
	check_in_status?: string;
}

/** Reservation shape needed to build the meeting-row occupancy view-model. */
export interface MeetingReservationLike {
	title: string;
	organizer: ParticipantLike;
	attendees?: ParticipantLike[];
}

// ── Spaces ──────────────────────────────────────────────────────────────

/** Minimal space shape used by availability computation. */
export interface SpaceAvailabilityInput {
	_id: string;
	is_reservable?: boolean;
}

/** Server-computed per-space booking verdict, keyed by space id. */
export type ViewerAccessMap = Record<string, { allowed: boolean } | undefined>;

/**
 * Space availability status for map display.
 *
 * - `available`   — sage green; space is free and the viewer can book it
 * - `booked`      — warm amber; reservable but currently reserved
 * - `unavailable` — terracotta; the viewer has no access to book it
 * - `not_reservable` — warm gray; the space is not reservable at all
 */
export type SpaceAvailabilityStatus = "available" | "booked" | "unavailable" | "not_reservable";

// ── Layout positions ────────────────────────────────────────────────────

/** Layout position data (from `Layout.positions`). `x`/`y` is the centre in map pixels. */
export interface LayoutPositionData {
	x: number;
	y: number;
	rotation?: number;
	/** Size in map pixels; absent = the template's size */
	width?: number;
	height?: number;
	/** Mirrored left to right before rotation */
	flip?: boolean;
	/** Manual label drag: world-pixel offset from the entity's center. */
	labelOffset?: { dx: number; dy: number };
	/** Per-layout flag: draw a pill behind the label text for legibility. */
	labelHasBackground?: boolean;
	/** Pill background color (hex, admin preset palette). */
	labelBackgroundColor?: string;
	/** Label font size in world px (icon labels). */
	labelFontSize?: number;
	/** Max label width in world px before word-wrap. */
	labelMaxWidth?: number;
}

/** Space shape needed by `parseSpacesWithPosition`. */
export interface SpaceWithPositionLike {
	_id: string;
	label?: string;
	label_lines?: string[];
	/** Library piece the space is drawn with; its place is the layout position. */
	template_id?: string | null;
	/** How many bookings the space takes for the same time (default 1). */
	slots?: number;
}

/** A placed space ready to draw: a space with a template and a layout position. */
export interface SpaceVisualInstance {
	id: string;
	spaceId: string;
	templateId: string;
	x: number;
	y: number;
	rotation: number;
	width?: number;
	height?: number;
	flip?: boolean;
	/** More than 1 on a multi resource: its node is the larger one. */
	slots?: number;
	/** Set on the node of a bookable object: the object the space belongs to. */
	linkedObjectId?: string;
	/** Single-line label text (legacy, used if labelLines is not set) */
	label?: string;
	/** Multi-line label text. If present, takes precedence over label */
	labelLines?: string[];
	/** Manual label drag: world-pixel offset from the desk's center. */
	labelOffset?: { dx: number; dy: number };
	/** Per-layout flag: draw a pill behind the label text for legibility. */
	labelHasBackground?: boolean;
	/** Pill background color (hex, admin preset palette; per-layout). */
	labelBackgroundColor?: string;
}
