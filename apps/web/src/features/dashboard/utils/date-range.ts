/**
 * Dashboard date range calculation utilities.
 *
 * Used by UserDashboardPage (for API fetching window) and ReservationList
 * (for filtering visible reservations). Produces period-aligned ranges
 * with ±1 period buffer for smooth navigation.
 */

import type { ViewMode } from "../store";

/** Maximum offsets users can navigate to (~365 days each direction) */
export const MAX_PERIOD_OFFSET = { week: 52, month: 12 } as const;

/** Format a Date as YYYY-MM-DD using local timezone */
function formatLocalDate(d: Date): string {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/**
 * Calculate the API fetch date range for the dashboard.
 *
 * Returns a window that covers the current period ± 1 buffer period:
 * - Week view: 3 weeks (prev week start → next week end)
 * - Month view: 3 months (prev month 1st → next month last day)
 *
 * @returns `{ dateFrom, dateTo }` as YYYY-MM-DD strings
 */
export function calculateDashboardDateRange(
	viewMode: ViewMode,
	periodOffset: number,
	weekStartDay: "sunday" | "monday" = "monday",
): { dateFrom: string; dateTo: string } {
	const now = new Date();
	now.setHours(0, 0, 0, 0);

	if (viewMode === "week") {
		// Find the start of the current week
		const dayOfWeek = now.getDay();
		const startOfCurrentWeek = new Date(now);

		if (weekStartDay === "monday") {
			const daysToSubtract = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
			startOfCurrentWeek.setDate(startOfCurrentWeek.getDate() - daysToSubtract);
		} else {
			startOfCurrentWeek.setDate(startOfCurrentWeek.getDate() - dayOfWeek);
		}

		// Apply offset, then subtract 1 week for buffer
		const rangeStart = new Date(startOfCurrentWeek);
		rangeStart.setDate(rangeStart.getDate() + periodOffset * 7 - 7);

		// End = start of offset week + 2 weeks (current + next) - 1 day
		const rangeEnd = new Date(startOfCurrentWeek);
		rangeEnd.setDate(rangeEnd.getDate() + periodOffset * 7 + 14 - 1);

		return { dateFrom: formatLocalDate(rangeStart), dateTo: formatLocalDate(rangeEnd) };
	}

	// Month view: 3-month window centered on the offset month
	const targetYear = now.getFullYear();
	const targetMonth = now.getMonth() + periodOffset;

	// Start of previous month
	const rangeStart = new Date(targetYear, targetMonth - 1, 1);

	// End of next month (day 0 of month+2 = last day of month+1)
	const rangeEnd = new Date(targetYear, targetMonth + 2, 0);

	return { dateFrom: formatLocalDate(rangeStart), dateTo: formatLocalDate(rangeEnd) };
}

/**
 * Calculate the visible date range for a single period (no buffer).
 * Used by ReservationList to filter reservations to the current view.
 */
export function getVisiblePeriodRange(
	viewMode: ViewMode,
	periodOffset: number,
	weekStartDay: "sunday" | "monday" = "monday",
): { start: Date; end: Date } {
	const now = new Date();
	now.setHours(0, 0, 0, 0);

	if (viewMode === "week") {
		const startOfWeek = new Date(now);
		const dayOfWeek = startOfWeek.getDay();

		if (weekStartDay === "monday") {
			const daysToSubtract = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
			startOfWeek.setDate(startOfWeek.getDate() - daysToSubtract);
		} else {
			startOfWeek.setDate(startOfWeek.getDate() - dayOfWeek);
		}

		// Apply offset
		startOfWeek.setDate(startOfWeek.getDate() + periodOffset * 7);

		const endOfWeek = new Date(startOfWeek);
		endOfWeek.setDate(endOfWeek.getDate() + 6);
		endOfWeek.setHours(23, 59, 59, 999);

		return { start: startOfWeek, end: endOfWeek };
	}

	// Month view
	const targetMonth = new Date(now.getFullYear(), now.getMonth() + periodOffset, 1);
	const startOfMonth = new Date(targetMonth.getFullYear(), targetMonth.getMonth(), 1);
	const endOfMonth = new Date(
		targetMonth.getFullYear(),
		targetMonth.getMonth() + 1,
		0,
		23,
		59,
		59,
		999,
	);

	return { start: startOfMonth, end: endOfMonth };
}
