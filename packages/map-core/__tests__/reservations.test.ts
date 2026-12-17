import { describe, expect, it } from "vitest";
import { isReservationActiveAt } from "../reservations";

const TZ = "America/Denver";

/** Timed desk booking 11:30–12:30 Denver time on 2026-09-08. */
function timed(overrides: Record<string, unknown> = {}) {
	return {
		date: "2026-09-08",
		is_all_day: false,
		start_datetime: "2026-09-08T17:30:00.000Z",
		end_datetime: "2026-09-08T18:30:00.000Z",
		...overrides,
	};
}

describe("isReservationActiveAt", () => {
	it("is inactive before the start of an upcoming timed booking", () => {
		expect(isReservationActiveAt(timed(), new Date("2026-09-08T17:20:00.000Z"), TZ)).toBe(false);
	});

	it("is active inside the slot", () => {
		expect(isReservationActiveAt(timed(), new Date("2026-09-08T18:00:00.000Z"), TZ)).toBe(true);
	});

	it("is active before the start once the person has checked in early", () => {
		const checkedIn = timed({ check_in_status: "checked_in" });
		expect(isReservationActiveAt(checkedIn, new Date("2026-09-08T17:20:00.000Z"), TZ)).toBe(true);
	});

	it("early check-in never extends past the end", () => {
		const checkedIn = timed({ check_in_status: "checked_in" });
		expect(isReservationActiveAt(checkedIn, new Date("2026-09-08T18:30:00.000Z"), TZ)).toBe(false);
	});

	it("a pending status does not count as present", () => {
		const pending = timed({ check_in_status: "pending" });
		expect(isReservationActiveAt(pending, new Date("2026-09-08T17:20:00.000Z"), TZ)).toBe(false);
	});

	it("all-day bookings compare by date in the site timezone", () => {
		const allDay = { date: "2026-09-08", is_all_day: true };
		// 05:00Z on the 9th is still the evening of the 8th in Denver.
		expect(isReservationActiveAt(allDay, new Date("2026-09-09T05:00:00.000Z"), TZ)).toBe(true);
		expect(isReservationActiveAt(allDay, new Date("2026-09-09T07:00:00.000Z"), TZ)).toBe(false);
	});
});
