/**
 * Section occupancy view-model tests — pure logic, no renderer.
 */

import { describe, expect, it } from "vitest";
import type { SpacePortraitData } from "../portraits";
import {
	MAX_ATTENDEE_AVATARS,
	type OccupancyScheduleLike,
	type OccupancySectionLike,
	buildSectionOccupancy,
	computeMeetingRowLayout,
	occupancyHashToken,
	resolveParticipantAvatarUrl,
} from "../section-occupancy";
import type { MeetingReservationLike, ParticipantLike } from "../types";

function makeSection(overrides: Partial<OccupancySectionLike> = {}): OccupancySectionLike {
	return {
		linked_space_id: "space1",
		space_type_category: "room",
		...overrides,
	};
}

function makeAttendee(n: number, overrides: Partial<ParticipantLike> = {}): ParticipantLike {
	return {
		user_id: `user-${n}`,
		email: `attendee${n}@example.com`,
		display_name: `Attendee ${n}`,
		response_status: "accepted",
		...overrides,
	};
}

function makeReservation(attendees: ParticipantLike[]): MeetingReservationLike {
	return {
		title: "Team Sync",
		organizer: {
			user_id: "organizer1",
			email: "organizer@example.com",
			display_name: "Orga Nizer",
			avatar: { type: "custom", url: "https://cdn.example.com/orga.webp" },
		},
		attendees,
	};
}

function makeScheduleInfo(reservation: MeetingReservationLike | null): OccupancyScheduleLike {
	return { currentReservation: reservation };
}

const AVAILABLE_PORTRAIT: SpacePortraitData = { status: "available" };

describe("buildSectionOccupancy", () => {
	it("returns null for aoi sections", () => {
		const occ = buildSectionOccupancy(
			makeSection({ space_type_category: "aoi" }),
			makeScheduleInfo(makeReservation([])),
			AVAILABLE_PORTRAIT,
		);
		expect(occ).toBeNull();
	});

	it("returns null for unlinked sections", () => {
		const occ = buildSectionOccupancy(
			makeSection({ linked_space_id: undefined }),
			undefined,
			AVAILABLE_PORTRAIT,
		);
		expect(occ).toBeNull();
	});

	it("returns portrait kind for offices", () => {
		const occ = buildSectionOccupancy(
			makeSection({ space_type_category: "office" }),
			makeScheduleInfo(makeReservation([])),
			AVAILABLE_PORTRAIT,
		);
		expect(occ).toEqual({ kind: "portrait", portraitData: AVAILABLE_PORTRAIT });
	});

	it("returns portrait kind for rooms without an active meeting", () => {
		const occ = buildSectionOccupancy(makeSection(), makeScheduleInfo(null), AVAILABLE_PORTRAIT);
		expect(occ?.kind).toBe("portrait");
	});

	it("returns null when there is nothing to show", () => {
		const occ = buildSectionOccupancy(makeSection(), makeScheduleInfo(null), undefined);
		expect(occ).toBeNull();
	});

	it("returns meeting kind with title for rooms with an active meeting", () => {
		const occ = buildSectionOccupancy(
			makeSection(),
			makeScheduleInfo(makeReservation([makeAttendee(1)])),
			AVAILABLE_PORTRAIT,
		);
		expect(occ?.kind).toBe("meeting");
		if (occ?.kind !== "meeting") return;
		expect(occ.title).toBe("Team Sync");
		expect(occ.organizer.avatarUrl).toBe("https://cdn.example.com/orga.webp");
		expect(occ.visibleAttendees).toHaveLength(1);
		expect(occ.overflowCount).toBe(0);
	});

	it("excludes declined attendees", () => {
		const occ = buildSectionOccupancy(
			makeSection(),
			makeScheduleInfo(
				makeReservation([makeAttendee(1), makeAttendee(2, { response_status: "declined" })]),
			),
			AVAILABLE_PORTRAIT,
		);
		if (occ?.kind !== "meeting") throw new Error("expected meeting");
		expect(occ.visibleAttendees).toHaveLength(1);
		expect(occ.visibleAttendees[0]?.userId).toBe("user-1");
	});

	it.each([
		[4, 4, 0],
		[5, 4, 1],
		[9, 4, 5],
	])("with %i attendees shows %i and overflows %i", (count, visible, overflow) => {
		const attendees = Array.from({ length: count }, (_, i) => makeAttendee(i));
		const occ = buildSectionOccupancy(
			makeSection(),
			makeScheduleInfo(makeReservation(attendees)),
			AVAILABLE_PORTRAIT,
		);
		if (occ?.kind !== "meeting") throw new Error("expected meeting");
		expect(occ.visibleAttendees).toHaveLength(visible);
		expect(occ.overflowCount).toBe(overflow);
	});

	it("handles a meeting with no attendees array", () => {
		const reservation = makeReservation([]);
		reservation.attendees = undefined;
		const occ = buildSectionOccupancy(
			makeSection(),
			makeScheduleInfo(reservation),
			AVAILABLE_PORTRAIT,
		);
		if (occ?.kind !== "meeting") throw new Error("expected meeting");
		expect(occ.visibleAttendees).toHaveLength(0);
		expect(occ.overflowCount).toBe(0);
	});
});

describe("resolveParticipantAvatarUrl", () => {
	it("prefers a custom avatar url", () => {
		expect(
			resolveParticipantAvatarUrl({
				email: "a@b.c",
				avatar: { type: "custom", url: "https://cdn/x.webp" },
			}),
		).toBe("https://cdn/x.webp");
	});

	it("prefers a preset avatar url", () => {
		expect(
			resolveParticipantAvatarUrl({
				email: "a@b.c",
				avatar: { type: "preset", url: "/defaultAvatar/avatar_3.png", presetId: "3" },
			}),
		).toBe("/defaultAvatar/avatar_3.png");
	});

	it("falls back to initials data URI for generated/missing avatars", () => {
		const url = resolveParticipantAvatarUrl({
			email: "jane@b.c",
			display_name: "Jane Doe",
			avatar: { type: "generated" },
		});
		expect(url.startsWith("data:image/svg+xml")).toBe(true);
		const noAvatar = resolveParticipantAvatarUrl({ email: "jane@b.c" });
		expect(noAvatar.startsWith("data:image/svg+xml")).toBe(true);
	});
});

describe("occupancyHashToken", () => {
	it("is '0' for null", () => {
		expect(occupancyHashToken(null)).toBe("0");
	});

	it("is stable for identical input and distinct across states", () => {
		const a = buildSectionOccupancy(makeSection(), makeScheduleInfo(null), AVAILABLE_PORTRAIT);
		const b = buildSectionOccupancy(makeSection(), makeScheduleInfo(null), AVAILABLE_PORTRAIT);
		expect(occupancyHashToken(a)).toBe(occupancyHashToken(b));

		const busy = buildSectionOccupancy(makeSection(), makeScheduleInfo(null), {
			status: "busy",
			reservationType: "single",
			reservedUserAvatarUrl: "https://cdn/u.webp",
		});
		expect(occupancyHashToken(busy)).not.toBe(occupancyHashToken(a));
	});

	it("changes when the meeting title changes", () => {
		const occ1 = buildSectionOccupancy(
			makeSection(),
			makeScheduleInfo(makeReservation([])),
			AVAILABLE_PORTRAIT,
		);
		const reservation2 = makeReservation([]);
		reservation2.title = "Renamed Meeting";
		const occ2 = buildSectionOccupancy(
			makeSection(),
			makeScheduleInfo(reservation2),
			AVAILABLE_PORTRAIT,
		);
		expect(occupancyHashToken(occ1)).not.toBe(occupancyHashToken(occ2));
	});
});

describe("computeMeetingRowLayout", () => {
	it("centers the lone organizer when there are no attendees", () => {
		const layout = computeMeetingRowLayout(0, 0, 500);
		expect(layout.organizerX).toBe(0);
		expect(layout.attendeeXs).toHaveLength(0);
		expect(layout.chipX).toBeNull();
		expect(layout.degraded).toBe(false);
	});

	it("computes the full-row width (4 attendees + chip)", () => {
		const layout = computeMeetingRowLayout(MAX_ATTENDEE_AVATARS, 2, 500);
		// organizer 48 (42 + ring 6) + gap 6 + first circle 30 + 4 steps × 22
		expect(layout.totalWidth).toBe(172);
		expect(layout.attendeeXs).toHaveLength(4);
		expect(layout.chipX).not.toBeNull();
	});

	it("is centered about zero", () => {
		const layout = computeMeetingRowLayout(2, 0, 500);
		const leftEdge = layout.organizerX - 24; // organizer half-width incl. ring
		const lastX = layout.attendeeXs[layout.attendeeXs.length - 1] ?? 0;
		const rightEdge = lastX + 15;
		expect(leftEdge).toBeCloseTo(-layout.totalWidth / 2);
		expect(rightEdge).toBeCloseTo(layout.totalWidth / 2);
	});

	it("orders attendees left-to-right after the organizer", () => {
		const layout = computeMeetingRowLayout(3, 0, 500);
		expect(layout.attendeeXs[0]).toBeGreaterThan(layout.organizerX);
		expect(layout.attendeeXs[1]).toBeGreaterThan(layout.attendeeXs[0] ?? 0);
	});

	it("degrades to organizer-only when the row does not fit", () => {
		const layout = computeMeetingRowLayout(4, 1, 100);
		expect(layout.degraded).toBe(true);
		expect(layout.organizerX).toBe(0);
		expect(layout.attendeeXs).toHaveLength(0);
		expect(layout.chipX).toBeNull();
	});
});
