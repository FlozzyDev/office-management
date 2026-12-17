/**
 * Check-in / check-out rules — the ONE answer to "may this person press
 * Check In (or Check Out) right now?", shared by the admin dashboard, map
 * timeline and kiosk, and the mobile Bookings / booking-details / map sheet.
 *
 * Client-side mirror of the server (apps/api/src/services/reservation/
 * check-in-out.ts, check-in-occurrence.ts):
 *
 * - Check-in OPENS `check_in_window_minutes` before the start time. The /my
 *   endpoint enriches each reservation with the EFFECTIVE window from the
 *   resolved booking policy; other list endpoints don't, so callers either
 *   merge the resolved policy in or fall back to the platform default (60).
 *   The server stays authoritative and rejects CHECK_IN_TOO_EARLY on the edges.
 * - Check-in CLOSES when the reservation ends.
 * - All-day reservations have no start time — check-in is open all day.
 * - "Check-in not required" means OPTIONAL, not hidden: a `not_required`
 *   reservation gets exactly the same window and button as a `pending` one
 *   (owner decision 2026-09-17). Only auto-release / reminders key off
 *   `pending`, because those are what "required" actually changes.
 * - Check-OUT is open while checked in and the reservation hasn't ended.
 *   Nothing auto-checks-out on the server, so once a checked-in booking has
 *   ended, the reservation END is the effective check-out time.
 *
 * Timed reservations compare by absolute instant; all-day ones by the host's
 * local calendar day (the device clock — same as the web surfaces).
 */
import { BOOKING_POLICY_DEFAULTS } from "@app/core-domain";

/** Structural subset every reservation shape (admin card data, mobile, API) satisfies. */
export interface CheckInEligibilityInput {
	status: string;
	check_in_status?: string;
	/** Local calendar date (YYYY-MM-DD) */
	date: string;
	is_all_day: boolean;
	start_datetime?: string | Date;
	end_datetime?: string | Date;
	/** Effective policy window, server-enriched on /my (falls back to the default) */
	check_in_window_minutes?: number;
	checked_in_at?: string | Date;
	checked_out_at?: string | Date;
}

export type CheckInWindowState =
	| { state: "ineligible" }
	| { state: "upcoming"; opensAt: Date; closesAt: Date }
	| { state: "open"; closesAt: Date }
	| { state: "closed" };

const WINDOW_MINUTES = BOOKING_POLICY_DEFAULTS.check_in_window_minutes;

/** `YYYY-MM-DD` + wall-clock → host-local Date (numeric ctor: no ISO-parse ambiguity). */
function localDateAt(ymd: string, hours: number, minutes: number, seconds: number): Date {
	const [y, m, d] = ymd.split("-").map(Number);
	return new Date(y, (m ?? 1) - 1, d ?? 1, hours, minutes, seconds);
}

/** When the reservation starts — all-day: local midnight of its date. */
export function getReservationStart(reservation: CheckInEligibilityInput): Date {
	return !reservation.is_all_day && reservation.start_datetime
		? new Date(reservation.start_datetime)
		: localDateAt(reservation.date, 0, 0, 0);
}

/** When the reservation ends — all-day: the last second of its date. */
export function getReservationEnd(reservation: CheckInEligibilityInput): Date {
	return !reservation.is_all_day && reservation.end_datetime
		? new Date(reservation.end_datetime)
		: localDateAt(reservation.date, 23, 59, 59);
}

export function getCheckInWindow(
	reservation: CheckInEligibilityInput,
	now: Date = new Date(),
): CheckInWindowState {
	if (reservation.status !== "confirmed") return { state: "ineligible" };
	// `pending` (check-in required) and `not_required` (check-in OPTIONAL — the
	// policy doesn't demand it, but the person can still check in, and the
	// server accepts it) both get the button. checked_in / checked_out /
	// auto_released / no_show can't.
	if (
		reservation.check_in_status &&
		reservation.check_in_status !== "pending" &&
		reservation.check_in_status !== "not_required"
	) {
		return { state: "ineligible" };
	}

	const start = getReservationStart(reservation);
	const end = getReservationEnd(reservation);

	if (now > end) return { state: "closed" };

	const windowMinutes = reservation.check_in_window_minutes ?? WINDOW_MINUTES;

	// All-day: open for the whole day (no meaningful "window before" edge)
	const opensAt = reservation.is_all_day
		? start
		: new Date(start.getTime() - windowMinutes * 60 * 1000);

	if (now < opensAt) return { state: "upcoming", opensAt, closesAt: end };
	return { state: "open", closesAt: end };
}

/** Convenience boolean for card/button rendering */
export function canCheckInNow(
	reservation: CheckInEligibilityInput,
	now: Date = new Date(),
): boolean {
	return getCheckInWindow(reservation, now).state === "open";
}

/** Checked in and the reservation hasn't ended — the server's check-out gate. */
export function canCheckOutNow(
	reservation: CheckInEligibilityInput,
	now: Date = new Date(),
): boolean {
	return reservation.check_in_status === "checked_in" && now <= getReservationEnd(reservation);
}

/**
 * When the person left: the recorded check-out, or — for a booking they
 * checked in to and never checked out of — its end, once that has passed.
 * `null` while they're still (or never were) at the desk.
 */
export function getEffectiveCheckOutAt(
	reservation: CheckInEligibilityInput,
	now: Date = new Date(),
): Date | null {
	if (reservation.checked_out_at) return new Date(reservation.checked_out_at);
	if (reservation.check_in_status !== "checked_in") return null;
	const end = getReservationEnd(reservation);
	return now > end ? end : null;
}
