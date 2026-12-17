import { describe, expect, it } from "vitest";
import {
	canCheckInNow,
	canCheckOutNow,
	getCheckInWindow,
	getEffectiveCheckOutAt,
} from "../check-in";

const NOW = new Date(2026, 6, 17, 9, 0, 0);

function at(hour: number, minute = 0): Date {
	return new Date(2026, 6, 17, hour, minute, 0);
}

function timed(startHour: number, endHour: number, overrides?: Record<string, unknown>) {
	return {
		status: "confirmed",
		check_in_status: "pending",
		date: "2026-07-17",
		is_all_day: false,
		start_datetime: at(startHour),
		end_datetime: at(endHour),
		...overrides,
	};
}

describe("getCheckInWindow", () => {
	it("opens exactly ONE HOUR before start — not anytime before", () => {
		// 10:00 start, now 09:00 → window just opened
		expect(getCheckInWindow(timed(10, 11), NOW).state).toBe("open");
		// 10:30 start, now 09:00 → still 90 min out → upcoming with the open time
		const upcoming = getCheckInWindow(timed(10, 11, { start_datetime: at(10, 30) }), NOW);
		expect(upcoming.state).toBe("upcoming");
		if (upcoming.state === "upcoming") {
			expect(upcoming.opensAt).toEqual(at(9, 30));
		}
	});

	it("stays open during the reservation and closes at its end", () => {
		// 08:00–10:00, now 09:00 → mid-reservation, still open
		expect(getCheckInWindow(timed(8, 10), NOW).state).toBe("open");
		// 06:00–08:00, now 09:00 → ended
		expect(getCheckInWindow(timed(6, 8), NOW).state).toBe("closed");
	});

	it("all-day reservations are open the whole day", () => {
		const allDay = {
			status: "confirmed",
			check_in_status: "pending",
			date: "2026-07-17",
			is_all_day: true,
		};
		expect(getCheckInWindow(allDay, NOW).state).toBe("open");
		const tomorrow = getCheckInWindow({ ...allDay, date: "2026-07-18" }, NOW);
		expect(tomorrow.state).toBe("upcoming");
		if (tomorrow.state === "upcoming") {
			expect(tomorrow.opensAt).toEqual(new Date(2026, 6, 18, 0, 0, 0));
		}
	});

	it("treats 'check-in not required' as optional — same window as pending", () => {
		const optional = timed(10, 11, { check_in_status: "not_required", check_in_required: false });
		expect(getCheckInWindow(optional, NOW).state).toBe("open");
		expect(getCheckInWindow(optional, at(8)).state).toBe("upcoming");
		expect(getCheckInWindow(optional, at(11, 1)).state).toBe("closed");
	});

	it("is ineligible when not confirmed or already checked in/out/released", () => {
		expect(getCheckInWindow(timed(10, 11, { status: "cancelled" }), NOW).state).toBe("ineligible");
		for (const status of ["checked_in", "checked_out", "auto_released", "no_show"]) {
			expect(getCheckInWindow(timed(10, 11, { check_in_status: status }), NOW).state).toBe(
				"ineligible",
			);
		}
	});

	it("honors the server-enriched per-space window over the default", () => {
		// 15-minute policy: 10:00 start, now 09:00 → still upcoming (default
		// 60-min window would say open)
		const short = timed(10, 11, { check_in_window_minutes: 15 });
		const state = getCheckInWindow(short, NOW);
		expect(state.state).toBe("upcoming");
		if (state.state === "upcoming") {
			expect(state.opensAt).toEqual(at(9, 45));
		}
		// Inside the 15-minute window → open
		expect(getCheckInWindow(short, at(9, 50)).state).toBe("open");
	});

	it("accepts ISO strings as well as Dates for the timed fields", () => {
		const iso = timed(10, 11, {
			start_datetime: at(10).toISOString(),
			end_datetime: at(11).toISOString(),
		});
		expect(getCheckInWindow(iso, NOW).state).toBe("open");
	});

	it("canCheckInNow is true only in the open window", () => {
		expect(canCheckInNow(timed(10, 11), NOW)).toBe(true);
		expect(canCheckInNow(timed(11, 12), NOW)).toBe(false); // 2h out
		expect(canCheckInNow(timed(6, 8), NOW)).toBe(false); // ended
	});
});

describe("canCheckOutNow", () => {
	it("is open only while checked in and before the end", () => {
		const checkedIn = timed(8, 10, { check_in_status: "checked_in", checked_in_at: at(7, 50) });
		expect(canCheckOutNow(checkedIn, NOW)).toBe(true);
		expect(canCheckOutNow(checkedIn, at(10, 1))).toBe(false); // ended
		expect(canCheckOutNow(timed(8, 10), NOW)).toBe(false); // never checked in
		expect(canCheckOutNow(timed(8, 10, { check_in_status: "checked_out" }), NOW)).toBe(false);
	});

	it("an all-day check-in can check out until the end of its day", () => {
		const allDay = {
			status: "confirmed",
			check_in_status: "checked_in",
			date: "2026-07-17",
			is_all_day: true,
		};
		expect(canCheckOutNow(allDay, at(17))).toBe(true);
		expect(canCheckOutNow(allDay, new Date(2026, 6, 18, 0, 0, 1))).toBe(false);
	});
});

describe("getEffectiveCheckOutAt", () => {
	it("is the recorded check-out when there is one", () => {
		const out = timed(8, 10, { check_in_status: "checked_out", checked_out_at: at(9, 20) });
		expect(getEffectiveCheckOutAt(out, at(11))).toEqual(at(9, 20));
	});

	it("defaults to the reservation end once a checked-in booking has ended", () => {
		const checkedIn = timed(8, 10, { check_in_status: "checked_in" });
		expect(getEffectiveCheckOutAt(checkedIn, NOW)).toBeNull(); // still at the desk
		expect(getEffectiveCheckOutAt(checkedIn, at(10, 1))).toEqual(at(10));
	});

	it("is null for bookings nobody checked in to", () => {
		expect(getEffectiveCheckOutAt(timed(6, 8), NOW)).toBeNull();
		expect(
			getEffectiveCheckOutAt(timed(6, 8, { check_in_status: "auto_released" }), NOW),
		).toBeNull();
	});
});
