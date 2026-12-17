/**
 * Tests for Dashboard Date Range Utilities
 *
 * Pure function tests — no mocking needed.
 */

import { beforeEach, describe, expect, it, vi } from "vitest";
import {
	calculateDashboardDateRange,
	getVisiblePeriodRange,
	MAX_PERIOD_OFFSET,
} from "../date-range";

// Fix "now" for deterministic tests
// 2026-02-10 is a Tuesday
const FIXED_NOW = new Date(2026, 1, 10, 12, 0, 0);

beforeEach(() => {
	vi.useFakeTimers();
	vi.setSystemTime(FIXED_NOW);
});

describe("MAX_PERIOD_OFFSET", () => {
	it("should define week limit as 52", () => {
		expect(MAX_PERIOD_OFFSET.week).toBe(52);
	});

	it("should define month limit as 12", () => {
		expect(MAX_PERIOD_OFFSET.month).toBe(12);
	});
});

describe("calculateDashboardDateRange", () => {
	describe("week view", () => {
		it("should return 3-week window for offset 0 with monday start", () => {
			const { dateFrom, dateTo } = calculateDashboardDateRange("week", 0, "monday");

			// Current week starts Mon 2026-02-09
			// Buffer: prev week Mon 2026-02-02 → next week Sun 2026-02-22
			expect(dateFrom).toBe("2026-02-02");
			expect(dateTo).toBe("2026-02-22");
		});

		it("should return 3-week window for offset 0 with sunday start", () => {
			const { dateFrom, dateTo } = calculateDashboardDateRange("week", 0, "sunday");

			// Current week starts Sun 2026-02-08
			// Buffer: prev week Sun 2026-02-01 → next week Sat 2026-02-21
			expect(dateFrom).toBe("2026-02-01");
			expect(dateTo).toBe("2026-02-21");
		});

		it("should shift window forward for positive offset", () => {
			const { dateFrom, dateTo } = calculateDashboardDateRange("week", 5, "monday");

			// Offset +5: current week start Mon 2026-02-09 + 5*7 = Mon 2026-03-16
			// Buffer: prev week Mon 2026-03-09 → next week Sun 2026-03-29
			expect(dateFrom).toBe("2026-03-09");
			expect(dateTo).toBe("2026-03-29");
		});

		it("should shift window backward for negative offset", () => {
			const { dateFrom, dateTo } = calculateDashboardDateRange("week", -3, "monday");

			// Offset -3: current week start Mon 2026-02-09 - 3*7 = Mon 2026-01-19
			// Buffer: prev week Mon 2026-01-12 → next week Sun 2026-02-01
			expect(dateFrom).toBe("2026-01-12");
			expect(dateTo).toBe("2026-02-01");
		});

		it("should produce different ranges for monday vs sunday start", () => {
			const monday = calculateDashboardDateRange("week", 0, "monday");
			const sunday = calculateDashboardDateRange("week", 0, "sunday");

			expect(monday.dateFrom).not.toBe(sunday.dateFrom);
		});
	});

	describe("month view", () => {
		it("should return 3-month window for offset 0", () => {
			const { dateFrom, dateTo } = calculateDashboardDateRange("month", 0, "monday");

			// Current month: Feb 2026. Window: Jan 1 → Mar 31
			expect(dateFrom).toBe("2026-01-01");
			expect(dateTo).toBe("2026-03-31");
		});

		it("should shift window forward for positive offset", () => {
			const { dateFrom, dateTo } = calculateDashboardDateRange("month", 6, "monday");

			// Offset +6: target month = Aug 2026. Window: Jul 1 → Sep 30
			expect(dateFrom).toBe("2026-07-01");
			expect(dateTo).toBe("2026-09-30");
		});

		it("should shift window backward for negative offset", () => {
			const { dateFrom, dateTo } = calculateDashboardDateRange("month", -4, "monday");

			// Offset -4: target month = Oct 2025. Window: Sep 1 → Nov 30
			expect(dateFrom).toBe("2025-09-01");
			expect(dateTo).toBe("2025-11-30");
		});

		it("should handle year boundary correctly", () => {
			// Offset -2: target month = Dec 2025. Window: Nov 2025 → Jan 2026
			const { dateFrom, dateTo } = calculateDashboardDateRange("month", -2, "monday");

			expect(dateFrom).toBe("2025-11-01");
			expect(dateTo).toBe("2026-01-31");
		});
	});

	describe("output format", () => {
		it("should always return YYYY-MM-DD strings", () => {
			const datePattern = /^\d{4}-\d{2}-\d{2}$/;

			const week = calculateDashboardDateRange("week", 0, "monday");
			expect(week.dateFrom).toMatch(datePattern);
			expect(week.dateTo).toMatch(datePattern);

			const month = calculateDashboardDateRange("month", 3, "sunday");
			expect(month.dateFrom).toMatch(datePattern);
			expect(month.dateTo).toMatch(datePattern);
		});

		it("should zero-pad single-digit months and days", () => {
			// Offset far enough to hit single-digit months/days
			const { dateFrom } = calculateDashboardDateRange("month", -1, "monday");
			// Target: Jan 2026, dateFrom = Dec 2025 = "2025-12-01"
			expect(dateFrom).toBe("2025-12-01");
		});
	});

	describe("weekStartDay defaults", () => {
		it("should default to monday when weekStartDay is undefined", () => {
			const withDefault = calculateDashboardDateRange("week", 0);
			const withMonday = calculateDashboardDateRange("week", 0, "monday");

			expect(withDefault.dateFrom).toBe(withMonday.dateFrom);
			expect(withDefault.dateTo).toBe(withMonday.dateTo);
		});
	});
});

describe("getVisiblePeriodRange", () => {
	describe("week view", () => {
		it("should return single week range for monday start", () => {
			const { start, end } = getVisiblePeriodRange("week", 0, "monday");

			// 2026-02-10 is Tuesday, week starts Mon 2026-02-09
			expect(start.getFullYear()).toBe(2026);
			expect(start.getMonth()).toBe(1); // February
			expect(start.getDate()).toBe(9);

			// End of week: Sun 2026-02-15
			expect(end.getDate()).toBe(15);
		});

		it("should return single week range for sunday start", () => {
			const { start, end } = getVisiblePeriodRange("week", 0, "sunday");

			// 2026-02-10 is Tuesday, week starts Sun 2026-02-08
			expect(start.getDate()).toBe(8);
			expect(end.getDate()).toBe(14);
		});

		it("should shift by offset", () => {
			const { start } = getVisiblePeriodRange("week", 2, "monday");

			// 2 weeks forward from Mon 2026-02-09 = Mon 2026-02-23
			expect(start.getDate()).toBe(23);
		});
	});

	describe("month view", () => {
		it("should return single month range", () => {
			const { start, end } = getVisiblePeriodRange("month", 0, "monday");

			// Feb 2026
			expect(start.getMonth()).toBe(1);
			expect(start.getDate()).toBe(1);
			expect(end.getMonth()).toBe(1);
			expect(end.getDate()).toBe(28); // Feb 2026 has 28 days
		});

		it("should shift by offset", () => {
			const { start, end } = getVisiblePeriodRange("month", 1, "monday");

			// Mar 2026
			expect(start.getMonth()).toBe(2);
			expect(start.getDate()).toBe(1);
			expect(end.getMonth()).toBe(2);
			expect(end.getDate()).toBe(31);
		});
	});
});
