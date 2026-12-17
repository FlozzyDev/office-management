import { describe, expect, it } from "vitest";
import {
	type SpaceReservationLike,
	computeSpaceAvailability,
	computeSpaceSlotUsage,
} from "../availability";

const DATE = "2026-03-10";
const TZ = "UTC";

function timed(spaceId: string, start: string, end: string, extra = {}): SpaceReservationLike {
	return {
		space_id: spaceId,
		date: DATE,
		is_all_day: false,
		start_datetime: `${DATE}T${start}:00Z`,
		end_datetime: `${DATE}T${end}:00Z`,
		status: "confirmed",
		...extra,
	};
}

function allDay(spaceId: string, extra = {}): SpaceReservationLike {
	return { space_id: spaceId, date: DATE, is_all_day: true, status: "confirmed", ...extra };
}

const desk = { _id: "desk", is_reservable: true };
const bench = { _id: "bench", is_reservable: true, slots: 3 };

describe("computeSpaceSlotUsage", () => {
	it("reports every slot open with no reservations, and defaults slots to 1", () => {
		const usage = computeSpaceSlotUsage({
			spaces: [desk, bench],
			reservations: [],
			mode: "schedule",
			date: DATE,
			timezone: TZ,
		});

		expect(usage.get("desk")).toEqual({ total: 1, used: 0, open: 1 });
		expect(usage.get("bench")).toEqual({ total: 3, used: 0, open: 3 });
	});

	it("whole day: counts the peak over the day, not the number of bookings", () => {
		const usage = computeSpaceSlotUsage({
			spaces: [bench],
			reservations: [
				timed("bench", "09:00", "10:00"),
				timed("bench", "10:00", "11:00"),
				timed("bench", "10:30", "12:00"),
				timed("bench", "14:00", "15:00"),
			],
			mode: "schedule",
			date: DATE,
			timezone: TZ,
		});

		expect(usage.get("bench")).toEqual({ total: 3, used: 2, open: 1 });
	});

	it("whole day: an all-day booking takes a slot for the whole day", () => {
		const usage = computeSpaceSlotUsage({
			spaces: [bench],
			reservations: [allDay("bench"), timed("bench", "09:00", "10:00")],
			mode: "schedule",
			date: DATE,
			timezone: TZ,
		});

		expect(usage.get("bench")).toEqual({ total: 3, used: 2, open: 1 });
	});

	it("range: counts the peak inside the range only", () => {
		const reservations = [
			timed("bench", "09:00", "10:00"),
			timed("bench", "09:30", "10:00"),
			timed("bench", "10:00", "11:00"),
			allDay("bench"),
		];
		const base = { spaces: [bench], reservations, mode: "schedule" as const, date: DATE };

		const morning = computeSpaceSlotUsage({
			...base,
			timeStart: "09:00",
			timeEnd: "11:00",
			timezone: TZ,
		});
		expect(morning.get("bench")).toEqual({ total: 3, used: 3, open: 0 });

		const later = computeSpaceSlotUsage({
			...base,
			timeStart: "10:00",
			timeEnd: "11:00",
			timezone: TZ,
		});
		expect(later.get("bench")).toEqual({ total: 3, used: 2, open: 1 });

		const afternoon = computeSpaceSlotUsage({
			...base,
			timeStart: "13:00",
			timeEnd: "14:00",
			timezone: TZ,
		});
		expect(afternoon.get("bench")).toEqual({ total: 3, used: 1, open: 2 });
	});

	it("start time only: counts the bookings active at that instant", () => {
		const usage = computeSpaceSlotUsage({
			spaces: [bench],
			reservations: [
				timed("bench", "09:00", "10:00"),
				timed("bench", "09:30", "11:00"),
				timed("bench", "10:00", "11:00"),
			],
			mode: "schedule",
			date: DATE,
			timeStart: "09:45",
			timezone: TZ,
		});

		expect(usage.get("bench")).toEqual({ total: 3, used: 2, open: 1 });
	});

	it("live: counts the bookings active now, including an early check-in", () => {
		const usage = computeSpaceSlotUsage({
			spaces: [bench],
			reservations: [
				timed("bench", "09:00", "10:00"),
				timed("bench", "11:00", "12:00"),
				timed("bench", "10:00", "11:00", { check_in_status: "checked_in" }),
			],
			mode: "live",
			date: DATE,
			timezone: TZ,
			now: new Date(`${DATE}T09:30:00Z`),
		});

		expect(usage.get("bench")).toEqual({ total: 3, used: 2, open: 1 });
	});

	it("ignores cancelled reservations and other spaces", () => {
		const usage = computeSpaceSlotUsage({
			spaces: [bench, desk],
			reservations: [
				timed("bench", "09:00", "10:00", { status: "cancelled" }),
				timed("desk", "09:00", "10:00"),
			],
			mode: "schedule",
			date: DATE,
			timezone: TZ,
		});

		expect(usage.get("bench")).toEqual({ total: 3, used: 0, open: 3 });
		expect(usage.get("desk")).toEqual({ total: 1, used: 1, open: 0 });
	});

	it("never reports negative open slots when slots sit below the bookings held", () => {
		const usage = computeSpaceSlotUsage({
			spaces: [{ _id: "bench", is_reservable: true, slots: 2 }],
			reservations: [allDay("bench"), allDay("bench"), allDay("bench")],
			mode: "schedule",
			date: DATE,
			timezone: TZ,
		});

		expect(usage.get("bench")).toEqual({ total: 2, used: 3, open: 0 });
	});
});

describe("computeSpaceAvailability", () => {
	it("a single-slot space is booked by one overlapping reservation", () => {
		const availability = computeSpaceAvailability({
			spaces: [desk],
			reservations: [timed("desk", "09:00", "10:00")],
			mode: "schedule",
			date: DATE,
			timeStart: "09:30",
			timeEnd: "10:30",
			timezone: TZ,
		});

		expect(availability.get("desk")).toBe("booked");
	});

	it("a single-slot space with any reservation that day is booked when no time is picked", () => {
		const availability = computeSpaceAvailability({
			spaces: [desk],
			reservations: [timed("desk", "09:00", "10:00")],
			mode: "schedule",
			date: DATE,
			timezone: TZ,
		});

		expect(availability.get("desk")).toBe("booked");
	});

	it("a multi-slot space stays available while any slot is open", () => {
		const params = {
			spaces: [bench],
			mode: "schedule" as const,
			date: DATE,
			timeStart: "09:00",
			timeEnd: "10:00",
			timezone: TZ,
		};

		const twoTaken = computeSpaceAvailability({
			...params,
			reservations: [timed("bench", "09:00", "10:00"), timed("bench", "09:00", "10:00")],
		});
		expect(twoTaken.get("bench")).toBe("available");

		const full = computeSpaceAvailability({
			...params,
			reservations: [
				timed("bench", "09:00", "10:00"),
				timed("bench", "09:00", "10:00"),
				allDay("bench"),
			],
		});
		expect(full.get("bench")).toBe("booked");
	});

	it("back-to-back bookings do not fill a two-slot space", () => {
		const availability = computeSpaceAvailability({
			spaces: [{ _id: "pair", is_reservable: true, slots: 2 }],
			reservations: [
				timed("pair", "09:00", "10:00"),
				timed("pair", "10:00", "11:00"),
				timed("pair", "11:00", "12:00"),
			],
			mode: "schedule",
			date: DATE,
			timezone: TZ,
		});

		expect(availability.get("pair")).toBe("available");
	});

	it("keeps the priority: not reservable, then booked, then denied, then available", () => {
		const availability = computeSpaceAvailability({
			spaces: [
				{ _id: "aoi", is_reservable: false, slots: 3 },
				{ _id: "full", is_reservable: true },
				{ _id: "denied", is_reservable: true },
				{ _id: "free", is_reservable: true },
			],
			reservations: [allDay("aoi"), allDay("full")],
			viewerAccess: { full: { allowed: false }, denied: { allowed: false } },
			mode: "schedule",
			date: DATE,
			timezone: TZ,
		});

		expect(availability.get("aoi")).toBe("not_reservable");
		expect(availability.get("full")).toBe("booked");
		expect(availability.get("denied")).toBe("unavailable");
		expect(availability.get("free")).toBe("available");
	});
});
