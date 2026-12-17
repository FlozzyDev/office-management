/**
 * Section Occupancy — pure view-model for area portraits/avatar rows.
 *
 * Derives what a meeting-room / office polygon should show above its label:
 * - Offices (and rooms with no active meeting): a single desk-style portrait
 *   node — the full desk state machine applies ("+" when available, occupant
 *   avatar when reserved, 0.5-opacity owner, dashed-red restricted, …).
 * - Rooms with an active meeting: an avatar row — organizer first (thicker
 *   ring), up to MAX_ATTENDEE_AVATARS attendees, then a "(n)" overflow chip —
 *   plus the reservation title (rendered as a label line by the caller).
 */

import { resolveParticipantAvatarUrl } from "./avatars";
import { resolvePortraitState } from "./portraits";
import type { SpacePortraitData } from "./portraits";
import type { MeetingReservationLike, SpaceTypeCategory } from "./types";

/** Max attendee avatars shown after the organizer; the rest fold into "(n)". */
export const MAX_ATTENDEE_AVATARS = 4;

export interface OccupancyAvatar {
	userId?: string;
	avatarUrl: string;
}

export type SectionOccupancy =
	| { kind: "portrait"; portraitData: SpacePortraitData }
	| {
			kind: "meeting";
			organizer: OccupancyAvatar;
			/** ≤ MAX_ATTENDEE_AVATARS, declined attendees excluded */
			visibleAttendees: OccupancyAvatar[];
			/** Attendees beyond the visible set */
			overflowCount: number;
			title: string;
	  };

/** The section fields occupancy cares about. */
export interface OccupancySectionLike {
	linked_space_id?: string;
	space_type_category?: SpaceTypeCategory;
}

/** The schedule fields occupancy cares about. */
export interface OccupancyScheduleLike {
	currentReservation: MeetingReservationLike | null;
}

export { resolveParticipantAvatarUrl };

/**
 * Build the occupancy view-model for one section, or null when the section
 * shows nothing (zones, unlinked sections, offices without portrait data).
 *
 * Note (accepted divergence): in pick-a-range mode a reservation that
 * overlaps the range but isn't active at the range start yields a single
 * reserved portrait, not the meeting row.
 */
export function buildSectionOccupancy(
	section: OccupancySectionLike,
	scheduleInfo: OccupancyScheduleLike | undefined,
	portraitData: SpacePortraitData | undefined,
): SectionOccupancy | null {
	const category = section.space_type_category;
	if (!section.linked_space_id) return null;
	if (category !== "room" && category !== "office") return null;

	// A multi room with a slot open shows its open-slot count, not one meeting.
	const hasOpenSlot = (portraitData?.openSlots ?? 0) > 0;

	if (category === "room" && !hasOpenSlot) {
		const reservation = scheduleInfo?.currentReservation;
		if (reservation) {
			const attendees = (reservation.attendees ?? []).filter(
				(a) => a.response_status !== "declined",
			);
			return {
				kind: "meeting",
				organizer: {
					userId: reservation.organizer.user_id,
					avatarUrl: resolveParticipantAvatarUrl(reservation.organizer),
				},
				visibleAttendees: attendees.slice(0, MAX_ATTENDEE_AVATARS).map((a) => ({
					userId: a.user_id,
					avatarUrl: resolveParticipantAvatarUrl(a),
				})),
				overflowCount: Math.max(0, attendees.length - MAX_ATTENDEE_AVATARS),
				title: reservation.title,
			};
		}
	}

	// Offices always; rooms when no meeting is active ("+" node when free).
	return portraitData ? { kind: "portrait", portraitData } : null;
}

/**
 * Deterministic token folded into the section data hash — a change here
 * routes through the existing full-rebuild path (same mechanism as
 * bookedAllDay). Stable across 30s live polls when nothing changed, so
 * unchanged sections keep their containers (and loaded avatar textures).
 */
export function occupancyHashToken(occupancy: SectionOccupancy | null): string {
	if (!occupancy) return "0";
	if (occupancy.kind === "portrait") {
		const d = occupancy.portraitData;
		return `p:${resolvePortraitState(d)}:${d.reservedUserAvatarUrl ?? ""}:${d.ownerAvatarUrl ?? ""}:${d.reservationType ?? ""}:${d.openSlots ?? ""}`;
	}
	const attendeeSig = occupancy.visibleAttendees.map((a) => a.avatarUrl).join("^");
	return `m:${occupancy.title}:${occupancy.organizer.avatarUrl}:${attendeeSig}:${occupancy.overflowCount}`;
}

// ── Meeting row geometry (world px) ─────────────────────────────────────

/** Organizer portrait radius — matches the desk portrait 42px invariant. */
export const ORGANIZER_RADIUS = 21;
/** Organizer ring width — thicker than the desk PORTRAIT_STROKE_WIDTH (4). */
export const ORGANIZER_RING_WIDTH = 6;
/** Attendee / overflow-chip radius. */
export const ATTENDEE_RADIUS = 15;
/** Horizontal step between overlapped attendee circles (30px ⌀ − 8px overlap). */
const ATTENDEE_STEP = 22;
/** Gap between the organizer's ring edge and the first attendee. */
const ORGANIZER_GAP = 6;

export interface MeetingRowLayout {
	totalWidth: number;
	/** Center X of the organizer, row-local coords (row centered about 0) */
	organizerX: number;
	attendeeXs: number[];
	chipX: number | null;
	/** True when the row didn't fit — organizer only */
	degraded: boolean;
}

/**
 * Lay out the meeting row centered about x=0: organizer, then attendees
 * overlapping left-to-right, then the "(n)" chip. If the full row exceeds
 * `usableWidth`, degrade in one step to organizer-only (no partial shrink).
 */
export function computeMeetingRowLayout(
	attendeeCount: number,
	overflowCount: number,
	usableWidth: number,
): MeetingRowLayout {
	const organizerDiameter = ORGANIZER_RADIUS * 2 + ORGANIZER_RING_WIDTH;
	const circleCount = attendeeCount + (overflowCount > 0 ? 1 : 0);

	const trailWidth =
		circleCount > 0 ? ORGANIZER_GAP + ATTENDEE_RADIUS * 2 + (circleCount - 1) * ATTENDEE_STEP : 0;
	const totalWidth = organizerDiameter + trailWidth;

	if (circleCount === 0 || totalWidth <= usableWidth) {
		const startX = -totalWidth / 2;
		const organizerX = startX + organizerDiameter / 2;
		const firstAttendeeX = startX + organizerDiameter + ORGANIZER_GAP + ATTENDEE_RADIUS;
		const attendeeXs = Array.from(
			{ length: attendeeCount },
			(_, i) => firstAttendeeX + i * ATTENDEE_STEP,
		);
		const chipX = overflowCount > 0 ? firstAttendeeX + attendeeCount * ATTENDEE_STEP : null;
		return { totalWidth, organizerX, attendeeXs, chipX, degraded: false };
	}

	return {
		totalWidth: organizerDiameter,
		organizerX: 0,
		attendeeXs: [],
		chipX: null,
		degraded: true,
	};
}
