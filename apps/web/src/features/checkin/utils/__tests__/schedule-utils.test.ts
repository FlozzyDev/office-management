import { describe, expect, it } from "vitest";
import type { Reservation } from "@/lib/api";
import {
	type TimelineSlot,
	buildTimelineSlots,
	getOccupancyNow,
	slotTitle,
} from "../schedule-utils";

function slot(type: TimelineSlot["type"], startMin: number, endMin: number): TimelineSlot {
	return { type, startMin, endMin };
}

describe("getOccupancyNow", () => {
	const slots: TimelineSlot[] = [
		slot("available", 480, 540), // 8–9
		slot("reservation", 540, 600), // 9–10
		slot("available", 600, 660), // 10–11
		slot("reservation", 660, 720), // 11–12
	];

	it("finds the reservation containing now", () => {
		const { current, next } = getOccupancyNow(slots, 570); // 9:30
		expect(current?.startMin).toBe(540);
		expect(next?.startMin).toBe(660);
	});

	it("finds only the next reservation when now is in a gap", () => {
		const { current, next } = getOccupancyNow(slots, 620); // 10:20
		expect(current).toBeUndefined();
		expect(next?.startMin).toBe(660);
	});

	it("returns neither when the day is free after now", () => {
		const { current, next } = getOccupancyNow(slots, 750); // 12:30
		expect(current).toBeUndefined();
		expect(next).toBeUndefined();
	});

	it("ignores available slots entirely", () => {
		const { current } = getOccupancyNow([slot("available", 480, 1080)], 600);
		expect(current).toBeUndefined();
	});

	it("boundary: a reservation's end minute is not 'current'", () => {
		const { current, next } = getOccupancyNow(slots, 600); // exactly 10:00
		expect(current).toBeUndefined();
		expect(next?.startMin).toBe(660);
	});
});

function booking(id: string, userId: string, startHour: number, endHour: number): Reservation {
	const at = (hour: number) => new Date(2026, 0, 5, hour, 0, 0).toISOString();
	return {
		_id: id,
		status: "confirmed",
		is_all_day: false,
		start_datetime: at(startHour),
		end_datetime: at(endHour),
		organizer: { user_id: userId, display_name: userId, email: `${userId}@example.com` },
	} as unknown as Reservation;
}

describe("buildTimelineSlots", () => {
	const DAY = [8 * 60, 18 * 60] as const;
	const shape = (slots: TimelineSlot[]) =>
		slots.map((s) => [s.type, s.startMin / 60, s.endMin / 60, s.reservation?._id ?? null]);

	it("single-slot space: each booking is taken time, the gaps are available", () => {
		const slots = buildTimelineSlots(
			[booking("a", "u1", 9, 10), booking("b", "u2", 10, 12)],
			...DAY,
		);
		expect(shape(slots)).toEqual([
			["available", 8, 9, null],
			["reservation", 9, 10, "a"],
			["reservation", 10, 12, "b"],
			["available", 12, 18, null],
		]);
	});

	it("multi-slot space: time stays available until every slot is booked", () => {
		const slots = buildTimelineSlots(
			[booking("a", "u1", 9, 12), booking("b", "u2", 10, 14)],
			...DAY,
			2,
		);
		expect(shape(slots)).toEqual([
			["available", 8, 10, null],
			["reservation", 10, 12, "a"],
			["available", 12, 18, null],
		]);
		expect(slots[1].holders?.map((r) => r._id)).toEqual(["a", "b"]);
		expect(slotTitle(slots[1])).toBe("Fully booked (2 bookings)");
	});

	it("multi-slot space: one booking leaves the whole day available", () => {
		const slots = buildTimelineSlots([booking("a", "u1", 9, 12)], ...DAY, 3);
		expect(shape(slots)).toEqual([["available", 8, 18, null]]);
	});

	it("the viewer's own booking is taken time even with slots open", () => {
		const slots = buildTimelineSlots([booking("a", "me", 9, 12)], ...DAY, 3, "me");
		expect(shape(slots)).toEqual([
			["available", 8, 9, null],
			["reservation", 9, 12, "a"],
			["available", 12, 18, null],
		]);
		expect(slots[1].holders).toBeUndefined();
	});

	it("skips cancelled bookings and clamps to the working day", () => {
		const cancelled = { ...booking("c", "u3", 9, 10), status: "cancelled" } as Reservation;
		const slots = buildTimelineSlots([cancelled, booking("a", "u1", 6, 9)], ...DAY);
		expect(shape(slots)).toEqual([
			["reservation", 8, 9, "a"],
			["available", 9, 18, null],
		]);
	});
});
