import { describe, expect, it } from "vitest";
import { WEEKDAYS, getWeekdayFromDate } from "../entities/user-daily-status";

describe("getWeekdayFromDate", () => {
	describe("string input parsing (YYYY-MM-DD format)", () => {
		it("should return monday for 2026-02-02 (a Monday)", () => {
			expect(getWeekdayFromDate("2026-02-02")).toBe("monday");
		});

		it("should return sunday for 2026-02-01 (a Sunday)", () => {
			expect(getWeekdayFromDate("2026-02-01")).toBe("sunday");
		});

		it("should return saturday for 2026-02-07 (a Saturday)", () => {
			expect(getWeekdayFromDate("2026-02-07")).toBe("saturday");
		});

		it("should handle all days of the week correctly", () => {
			// Week of Feb 1-7, 2026: Sun, Mon, Tue, Wed, Thu, Fri, Sat
			const expected = [
				"sunday",
				"monday",
				"tuesday",
				"wednesday",
				"thursday",
				"friday",
				"saturday",
			];
			for (let i = 0; i < 7; i++) {
				const date = `2026-02-0${i + 1}`;
				expect(getWeekdayFromDate(date)).toBe(expected[i]);
			}
		});

		it("should correctly parse dates that would be off-by-one with UTC parsing", () => {
			// These dates would be parsed as the previous day if using UTC midnight
			// For US timezones (UTC-5 to UTC-8), new Date("2026-02-02") would be Feb 1 local time
			expect(getWeekdayFromDate("2026-02-02")).toBe("monday"); // Not sunday
			expect(getWeekdayFromDate("2026-01-01")).toBe("thursday"); // New Year's Day 2026
			expect(getWeekdayFromDate("2026-12-25")).toBe("friday"); // Christmas 2026
		});

		it("should handle double-digit months and days", () => {
			expect(getWeekdayFromDate("2026-10-15")).toBe("thursday");
			expect(getWeekdayFromDate("2026-11-26")).toBe("thursday"); // Thanksgiving 2026
		});
	});

	describe("Date object input", () => {
		it("should work with Date objects in local timezone", () => {
			// Feb 2, 2026 local time - Monday
			const monday = new Date(2026, 1, 2);
			expect(getWeekdayFromDate(monday)).toBe("monday");
		});

		it("should work with Date objects for other days", () => {
			const sunday = new Date(2026, 1, 1); // Feb 1, 2026
			const saturday = new Date(2026, 1, 7); // Feb 7, 2026
			expect(getWeekdayFromDate(sunday)).toBe("sunday");
			expect(getWeekdayFromDate(saturday)).toBe("saturday");
		});

		it("should handle all weekdays with Date objects", () => {
			// Week of Feb 1-7, 2026: Sun(1), Mon(2), Tue(3), Wed(4), Thu(5), Fri(6), Sat(7)
			for (let i = 0; i < 7; i++) {
				const date = new Date(2026, 1, i + 1);
				expect(getWeekdayFromDate(date)).toBe(WEEKDAYS[i]);
			}
		});
	});

	describe("edge cases", () => {
		it("should handle leap year dates", () => {
			// 2024 is a leap year
			expect(getWeekdayFromDate("2024-02-29")).toBe("thursday");
		});

		it("should handle year boundaries", () => {
			expect(getWeekdayFromDate("2025-12-31")).toBe("wednesday");
			expect(getWeekdayFromDate("2026-01-01")).toBe("thursday");
		});
	});
});
