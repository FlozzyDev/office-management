/**
 * Tests for ResourceTimelinePanel utility functions.
 *
 * Covers the per-day display range coordinate system: getDisplayRange,
 * generateHourLabels, getReservationPosition (clipping), getCurrentTimePosition,
 * and getTimeFromPosition.
 */

import type { Reservation, WorkingHoursConfig } from "@/lib/api";
import { describe, expect, it } from "vitest";
import {
	type DisplayRange,
	generateHourLabels,
	getCurrentTimePosition,
	getDisplayRange,
	getReservationPosition,
	getTimeFromPosition,
} from "../utils";

// ── Fixtures ────────────────────────────────────────────────────────────

function makeConfig(overrides: Partial<WorkingHoursConfig> = {}): WorkingHoursConfig {
	return {
		timezone: "America/New_York",
		inherits: false,
		schedule: {
			sunday: { isOpen: false },
			monday: { isOpen: true, start: "09:00", end: "17:00" },
			tuesday: { isOpen: true, start: "09:00", end: "17:00" },
			wednesday: { isOpen: true, start: "09:00", end: "17:00" },
			thursday: { isOpen: true, start: "09:00", end: "17:00" },
			friday: { isOpen: true, start: "09:00", end: "17:00" },
			saturday: { isOpen: false },
		},
		exceptions: [],
		...overrides,
	};
}

function makeReservation(start: string, end: string, isAllDay = false): Reservation {
	return {
		_id: "res-1",
		ical_uid: "uid-1",
		org_id: "org-1",
		space_id: "space-1",
		space_type_id: "type-1",
		created_by: "user-1",
		type: "single",
		title: "Test",
		is_all_day: isAllDay,
		date: start.slice(0, 10),
		start_datetime: start,
		end_datetime: end,
		status: "confirmed",
		show_as: "busy",
		visibility: "default",
		organizer: {
			user_id: "user-1",
			email: "a@b.com",
			display_name: "Alice",
		},
		check_in_required: false,
		check_in_status: "pending",
	} as Reservation;
}

// 2026-04-13 is a Monday, 2026-04-18 is a Saturday
const MONDAY = "2026-04-13";
const SATURDAY = "2026-04-18";

// ── getDisplayRange ─────────────────────────────────────────────────────

describe("getDisplayRange", () => {
	it("returns office hours plus 1h buffer on each side for an open day", () => {
		const range = getDisplayRange(makeConfig(), MONDAY);
		// 9am-5pm office, 8am-6pm visible
		expect(range.openMinutes).toBe(9 * 60);
		expect(range.closeMinutes).toBe(17 * 60);
		expect(range.startMinutes).toBe(8 * 60);
		expect(range.endMinutes).toBe(18 * 60);
		expect(range.isClosed).toBe(false);
	});

	it("marks weekend days as closed", () => {
		const range = getDisplayRange(makeConfig(), SATURDAY);
		expect(range.isClosed).toBe(true);
	});

	it("marks days with a closed exception as closed", () => {
		const config = makeConfig({
			exceptions: [{ date: MONDAY, type: "closed", description: "Holiday" }],
		});
		const range = getDisplayRange(config, MONDAY);
		expect(range.isClosed).toBe(true);
	});

	it("uses modified-hours exception when present", () => {
		const config = makeConfig({
			exceptions: [
				{
					date: MONDAY,
					type: "modified",
					description: "Early close",
					start: "10:00",
					end: "14:00",
				},
			],
		});
		const range = getDisplayRange(config, MONDAY);
		expect(range.openMinutes).toBe(10 * 60);
		expect(range.closeMinutes).toBe(14 * 60);
		expect(range.startMinutes).toBe(9 * 60);
		expect(range.endMinutes).toBe(15 * 60);
	});

	it("clamps to [0, 1440] when buffer would push past midnight", () => {
		const config = makeConfig({
			schedule: {
				sunday: { isOpen: false },
				monday: { isOpen: true, start: "00:00", end: "23:30" },
				tuesday: { isOpen: false },
				wednesday: { isOpen: false },
				thursday: { isOpen: false },
				friday: { isOpen: false },
				saturday: { isOpen: false },
			},
		});
		const range = getDisplayRange(config, MONDAY);
		expect(range.startMinutes).toBe(0);
		expect(range.endMinutes).toBe(24 * 60);
	});
});

// ── generateHourLabels ──────────────────────────────────────────────────

describe("generateHourLabels", () => {
	it("returns one label per integer hour from start to end inclusive", () => {
		const range: DisplayRange = {
			startMinutes: 8 * 60,
			endMinutes: 18 * 60,
			openMinutes: 9 * 60,
			closeMinutes: 17 * 60,
			isClosed: false,
		};
		const labels = generateHourLabels(range);
		// 8am, 9am, ..., 6pm = 11 labels (10 columns)
		expect(labels).toHaveLength(11);
		expect(labels[0]).toEqual({ label: "8AM", minutes: 8 * 60 });
		expect(labels[labels.length - 1]).toEqual({ label: "6PM", minutes: 18 * 60 });
	});

	it("returns empty array for a closed range", () => {
		const range: DisplayRange = {
			startMinutes: 0,
			endMinutes: 0,
			openMinutes: 0,
			closeMinutes: 0,
			isClosed: true,
		};
		expect(generateHourLabels(range)).toEqual([]);
	});
});

// ── getReservationPosition ──────────────────────────────────────────────

describe("getReservationPosition", () => {
	const range: DisplayRange = {
		startMinutes: 8 * 60, // 8am
		endMinutes: 18 * 60, // 6pm
		openMinutes: 9 * 60,
		closeMinutes: 17 * 60,
		isClosed: false,
	};

	it("positions a reservation fully inside the visible window", () => {
		// 10am-12pm in a 8am-6pm range (10 hour span)
		const reservation = makeReservation("2026-04-13T10:00:00", "2026-04-13T12:00:00");
		const pos = getReservationPosition(reservation, range);
		expect(pos).not.toBeNull();
		// 10am - 8am = 2h offset; 2h / 10h = 20%
		expect(pos?.left).toBeCloseTo(20, 1);
		// 2h / 10h = 20%
		expect(pos?.width).toBeCloseTo(20, 1);
	});

	it("returns null for a reservation entirely before the window", () => {
		const reservation = makeReservation("2026-04-13T05:00:00", "2026-04-13T07:00:00");
		expect(getReservationPosition(reservation, range)).toBeNull();
	});

	it("returns null for a reservation entirely after the window", () => {
		const reservation = makeReservation("2026-04-13T19:00:00", "2026-04-13T20:00:00");
		expect(getReservationPosition(reservation, range)).toBeNull();
	});

	it("clips a reservation that overlaps the start of the window", () => {
		// 6am-9am in 8am-6pm range — only the 8am-9am portion should be visible
		const reservation = makeReservation("2026-04-13T06:00:00", "2026-04-13T09:00:00");
		const pos = getReservationPosition(reservation, range);
		expect(pos).not.toBeNull();
		expect(pos?.left).toBeCloseTo(0, 1);
		// 1h / 10h = 10%
		expect(pos?.width).toBeCloseTo(10, 1);
	});

	it("clips a reservation that overlaps the end of the window", () => {
		// 5pm-8pm in 8am-6pm range — only the 5pm-6pm portion should be visible
		const reservation = makeReservation("2026-04-13T17:00:00", "2026-04-13T20:00:00");
		const pos = getReservationPosition(reservation, range);
		expect(pos).not.toBeNull();
		// 17 - 8 = 9h offset; 9/10 = 90%
		expect(pos?.left).toBeCloseTo(90, 1);
		// 1h visible = 10%
		expect(pos?.width).toBeCloseTo(10, 1);
	});

	it("clips all-day reservations to the office hours, not the buffer band", () => {
		const reservation = makeReservation("2026-04-13T00:00:00", "2026-04-14T00:00:00", true);
		const pos = getReservationPosition(reservation, range);
		expect(pos?.left).toBeCloseTo(10, 1);
		expect(pos?.width).toBeCloseTo(80, 1);
	});
});

// ── getCurrentTimePosition ──────────────────────────────────────────────

describe("getCurrentTimePosition", () => {
	const range: DisplayRange = {
		startMinutes: 8 * 60,
		endMinutes: 18 * 60,
		openMinutes: 9 * 60,
		closeMinutes: 17 * 60,
		isClosed: false,
	};

	it("returns the percentage when now falls inside the range", () => {
		// 1pm = 13:00, range is 8am-6pm (10h span). Offset = 5h. 5/10 = 50%.
		const now = new Date(2026, 3, 13, 13, 0, 0);
		const pos = getCurrentTimePosition(range, undefined, now);
		expect(pos).toBeCloseTo(50, 1);
	});

	it("returns null when now is before the visible range", () => {
		const now = new Date(2026, 3, 13, 6, 0, 0);
		expect(getCurrentTimePosition(range, undefined, now)).toBeNull();
	});

	it("returns null when now is after the visible range", () => {
		const now = new Date(2026, 3, 13, 20, 0, 0);
		expect(getCurrentTimePosition(range, undefined, now)).toBeNull();
	});

	it("uses the timezone parameter when provided", () => {
		// noon UTC. In America/Los_Angeles that's 4am or 5am (depending on DST).
		// Outside the 8am-6pm visible range → null.
		const now = new Date("2026-04-13T12:00:00Z");
		const pos = getCurrentTimePosition(range, "America/Los_Angeles", now);
		expect(pos).toBeNull();
	});
});

// ── getTimeFromPosition ─────────────────────────────────────────────────

describe("getTimeFromPosition", () => {
	const range: DisplayRange = {
		startMinutes: 8 * 60,
		endMinutes: 18 * 60,
		openMinutes: 9 * 60,
		closeMinutes: 17 * 60,
		isClosed: false,
	};

	it("returns the start of the range at x=0", () => {
		expect(getTimeFromPosition(0, 1000, range)).toBe("08:00");
	});

	it("returns the end of the range at x=containerWidth", () => {
		expect(getTimeFromPosition(1000, 1000, range)).toBe("18:00");
	});

	it("returns the midpoint at x=50%", () => {
		// midpoint of 8am-6pm is 1pm = 13:00
		expect(getTimeFromPosition(500, 1000, range)).toBe("13:00");
	});

	it("snaps to nearest 15 minutes", () => {
		// 7 minutes past the start: 8h*60 + ~7min, range span 600min, click = 7/600 = ~1.17%
		// 1.17% of 600min = 7min → snaps to 0 → "08:00"
		expect(getTimeFromPosition(11, 1000, range)).toBe("08:00");
		// 12 minutes past start: 12/600 = 2%, 2% of 600 = 12min → snaps to 15 → "08:15"
		expect(getTimeFromPosition(20, 1000, range)).toBe("08:15");
	});

	it("clamps clicks beyond the right edge to the range end", () => {
		expect(getTimeFromPosition(2000, 1000, range)).toBe("18:00");
	});
});
