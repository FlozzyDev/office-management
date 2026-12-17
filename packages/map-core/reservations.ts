/**
 * Reservation time predicates used by the map viewer.
 *
 * All-day reservations compare by DATE in the place's timezone; timed
 * reservations compare by absolute instant.
 */

import { getDateInTimezone, getLocalDateString, parseDateTimeInTimezone } from "./time";
import type { ReservationLike } from "./types";

/**
 * Parse a date and optional time into a Date in the site timezone.
 * Uses parseDateTimeInTimezone to correctly compute UTC from the site's
 * local time.
 */
export function parseDateTime(dateStr: string, timeStr: string | null, timezone?: string): Date {
	if (timeStr && timezone) {
		return parseDateTimeInTimezone(dateStr, timeStr, timezone);
	}
	if (timeStr) {
		return new Date(`${dateStr}T${timeStr}:00`);
	}
	if (timezone) {
		return parseDateTimeInTimezone(dateStr, "00:00", timezone);
	}
	// If no time and no timezone, use start of day in host local time
	return new Date(`${dateStr}T00:00:00`);
}

/**
 * Check if a reservation is active at a given time.
 * Uses the site timezone for all-day reservation date comparison.
 */
export function isReservationActiveAt(
	reservation: ReservationLike,
	checkTime: Date,
	timezone?: string,
): boolean {
	// For all-day reservations, check if the date matches
	if (reservation.is_all_day) {
		const checkDateStr = timezone
			? getDateInTimezone(checkTime, timezone)
			: getLocalDateString(checkTime);
		// All-day reservations have a single date field
		return checkDateStr === reservation.date;
	}

	// For timed reservations, check if checkTime falls within the range
	if (!reservation.start_datetime || !reservation.end_datetime) return false;

	const start = new Date(reservation.start_datetime);
	const end = new Date(reservation.end_datetime);

	// Early check-in: the window opens before the start time, and once the
	// person has checked in they ARE at the desk — the map must show them
	// even though the slot hasn't technically begun. (Check-out truncates
	// end_datetime / flips the status, so the reverse case needs nothing.)
	if (reservation.check_in_status === "checked_in" && checkTime < end) return true;

	return checkTime >= start && checkTime < end;
}

/**
 * Check if a reservation overlaps a time range.
 * Used for the schedule mode time range selector.
 */
export function doesReservationOverlapRange(
	reservation: ReservationLike,
	rangeStart: Date,
	rangeEnd: Date,
	timezone?: string,
): boolean {
	if (reservation.is_all_day) {
		// All-day reservations overlap any time range on their date
		const startDateStr = timezone
			? getDateInTimezone(rangeStart, timezone)
			: getLocalDateString(rangeStart);
		return startDateStr === reservation.date;
	}

	// Timed reservations: overlap = resStart < rangeEnd && resEnd > rangeStart
	if (!reservation.start_datetime || !reservation.end_datetime) return false;
	const resStart = new Date(reservation.start_datetime);
	const resEnd = new Date(reservation.end_datetime);
	return resStart < rangeEnd && resEnd > rangeStart;
}
