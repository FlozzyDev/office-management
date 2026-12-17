/**
 * Reservation prefill — compute a suggested time window for opening the
 * "Reserve Space" modal so the modal never opens to a past time and respects
 * the user's chosen window when one is set.
 *
 * Behavior matrix:
 *  - Live mode (or schedule mode with selectedDate === today): start from
 *    snap-up(now), default 1h, capped by next reservation / working-hours
 *    close / booking-policy max.
 *  - Schedule mode with selectedTimeStart + selectedTimeEnd: prefill that
 *    window exactly (clamped to policy min/max).
 *  - Schedule mode with no window, future date: working-hours start, 1h.
 *  - Currently booked → start from freeAt (next gap).
 *  - Booked all day / after hours / no working-day → roll to next working day.
 *  - All-day-only policy → return all-day flag.
 *  - Tiny slots (< policy min_duration_minutes): scan forward.
 */

import type { Reservation, WorkingHoursConfig } from "@/lib/api";
import type { BookingPolicyFields } from "@/lib/api";
import { getDateInTimezone, getLocalDateString } from "@/lib/utils";
import { getWorkingHoursForDate } from "@/lib/working-days";
import { parseDateString } from "@app/core-domain";
import {
	getMinutesFromDatetime,
	getNowMinutesInTimezone,
	parseTimeToMinutes,
} from "../components/timeline/utils";

export interface ReservationPrefill {
	date: string; // YYYY-MM-DD
	startTime: string; // "HH:mm"
	endTime: string; // "HH:mm"
	isAllDay: boolean;
}

export interface ComputeReservationPrefillArgs {
	policy: Required<BookingPolicyFields> | null;
	viewMode: "live" | "schedule";
	selectedDate: string; // YYYY-MM-DD
	selectedTimeStart: string | null; // "HH:mm"
	selectedTimeEnd: string | null; // "HH:mm"
	now: Date;
	workingHoursConfig: WorkingHoursConfig;
	reservationsForSpace: Reservation[];
	siteTimezone: string | undefined;
}

const DEFAULT_DURATION = 60;
const MAX_FORWARD_SCAN_DAYS = 14;

function formatMinutes(mins: number): string {
	const m = Math.max(0, Math.min(24 * 60 - 1, Math.round(mins)));
	const h = Math.floor(m / 60);
	const r = m % 60;
	return `${h.toString().padStart(2, "0")}:${r.toString().padStart(2, "0")}`;
}

function snapUpTo15(mins: number): number {
	return Math.ceil(mins / 15) * 15;
}

function clampDuration(
	durationMinutes: number,
	policy: Required<BookingPolicyFields> | null,
): number {
	if (!policy) return durationMinutes;
	const lo = policy.min_duration_minutes ?? 15;
	const hi = policy.max_duration_minutes ?? 24 * 60;
	return Math.max(lo, Math.min(hi, durationMinutes));
}

function addDays(dateStr: string, days: number): string {
	const d = parseDateString(dateStr);
	d.setDate(d.getDate() + days);
	const yyyy = d.getFullYear();
	const mm = String(d.getMonth() + 1).padStart(2, "0");
	const dd = String(d.getDate()).padStart(2, "0");
	return `${yyyy}-${mm}-${dd}`;
}

function todayString(now: Date, timezone: string | undefined): string {
	return timezone ? getDateInTimezone(now, timezone) : getLocalDateString(now);
}

/** Reservation intervals clipped to office hours for a given date, sorted asc. */
function buildClippedIntervals(
	reservations: Reservation[],
	dateStr: string,
	officeStart: number,
	officeEnd: number,
	timezone: string | undefined,
): Array<[number, number]> {
	const out: Array<[number, number]> = [];
	for (const r of reservations) {
		if (r.status === "cancelled") continue;
		// Date-of-interest match: a reservation belongs to dateStr if its `date`
		// field matches, or its start_datetime falls on dateStr in the site TZ.
		const matches = r.date === dateStr;
		if (!matches) continue;

		let s: number;
		let e: number;
		if (r.is_all_day) {
			s = officeStart;
			e = officeEnd;
		} else if (r.start_datetime && r.end_datetime) {
			s = getMinutesFromDatetime(r.start_datetime, timezone);
			e = getMinutesFromDatetime(r.end_datetime, timezone);
		} else {
			continue;
		}
		const clipS = Math.max(s, officeStart);
		const clipE = Math.min(e, officeEnd);
		if (clipE > clipS) out.push([clipS, clipE]);
	}
	out.sort((a, b) => a[0] - b[0]);
	return out;
}

/** Returns the first gap of at least `minDuration` minutes at-or-after `fromMinute`, or null. */
function findFirstFreeSlot(
	intervals: Array<[number, number]>,
	fromMinute: number,
	officeEnd: number,
	minDuration: number,
): { start: number; gapEnd: number } | null {
	let cursor = Math.max(fromMinute, intervals[0]?.[0] === undefined ? 0 : 0);
	cursor = Math.max(cursor, fromMinute);

	for (const [s, e] of intervals) {
		if (s >= cursor + minDuration) {
			// Free gap from cursor to s
			return { start: cursor, gapEnd: s };
		}
		if (e > cursor) cursor = e;
	}
	// After the last interval (or no intervals)
	if (officeEnd - cursor >= minDuration) {
		return { start: cursor, gapEnd: officeEnd };
	}
	return null;
}

/** Find the next working day at-or-after dateStr that has working hours; null if none in scan window. */
function nextWorkingDay(
	dateStr: string,
	config: WorkingHoursConfig,
): { date: string; openMinutes: number; closeMinutes: number } | null {
	for (let i = 0; i < MAX_FORWARD_SCAN_DAYS; i++) {
		const candidate = addDays(dateStr, i);
		const wh = getWorkingHoursForDate(parseDateString(candidate), config);
		if (wh) {
			return {
				date: candidate,
				openMinutes: parseTimeToMinutes(wh.start),
				closeMinutes: parseTimeToMinutes(wh.end),
			};
		}
	}
	return null;
}

export function computeReservationPrefill(args: ComputeReservationPrefillArgs): ReservationPrefill {
	const {
		policy,
		viewMode,
		selectedDate,
		selectedTimeStart,
		selectedTimeEnd,
		now,
		workingHoursConfig,
		reservationsForSpace,
		siteTimezone,
	} = args;

	const bookingMode = policy?.allowed_booking_modes ?? "both";
	const isAllDayOnly = bookingMode === "all_day_only";
	const minDuration = policy?.min_duration_minutes ?? 15;

	// ── All-day-only policy: time prefill is moot ──
	if (isAllDayOnly) {
		const date = viewMode === "live" ? todayString(now, siteTimezone) : selectedDate;
		return { date, startTime: "00:00", endTime: "23:59", isAllDay: true };
	}

	// ── Schedule mode with explicit time window: respect it ──
	// (isAllDayOnly returned above; bookingMode is now "timed_only" or "both",
	// both of which allow timed reservations, so the window is always usable.)
	if (viewMode === "schedule" && selectedTimeStart && selectedTimeEnd) {
		const startMin = parseTimeToMinutes(selectedTimeStart);
		const endMin = parseTimeToMinutes(selectedTimeEnd);
		const duration = clampDuration(Math.max(0, endMin - startMin), policy);
		return {
			date: selectedDate,
			startTime: selectedTimeStart,
			endTime: formatMinutes(startMin + duration),
			isAllDay: false,
		};
	}

	// ── Pick base date + base time ──
	const today = todayString(now, siteTimezone);
	const liveLike = viewMode === "live" || selectedDate === today;
	const baseDate = liveLike ? today : selectedDate;

	// Resolve working hours for the base date; scan forward if closed.
	let working = nextWorkingDay(baseDate, workingHoursConfig);
	if (!working) {
		// Couldn't find any working day in scan window — fall back to baseDate at 09:00
		return {
			date: baseDate,
			startTime: "09:00",
			endTime: formatMinutes(parseTimeToMinutes("09:00") + clampDuration(DEFAULT_DURATION, policy)),
			isAllDay: false,
		};
	}

	// If liveLike and today's working day isn't actually today (closed), we're rolling forward.
	const effectiveDate = working.date;
	const isToday = effectiveDate === today;

	// Compute baseTime: snap-up(now) if today, else working-hours start.
	let baseMinute: number;
	if (isToday && liveLike) {
		const nowMin = getNowMinutesInTimezone(siteTimezone, now);
		baseMinute = Math.max(working.openMinutes, snapUpTo15(nowMin));
		if (baseMinute >= working.closeMinutes) {
			// After hours today — roll to next working day.
			const tomorrowWorking = nextWorkingDay(addDays(effectiveDate, 1), workingHoursConfig);
			if (tomorrowWorking) {
				working = tomorrowWorking;
				baseMinute = tomorrowWorking.openMinutes;
			}
		}
	} else {
		baseMinute = working.openMinutes;
	}

	// ── Find the first slot ≥ minDuration starting at-or-after baseMinute ──
	for (let attempt = 0; attempt < MAX_FORWARD_SCAN_DAYS; attempt++) {
		const intervals = buildClippedIntervals(
			reservationsForSpace,
			working.date,
			working.openMinutes,
			working.closeMinutes,
			siteTimezone,
		);
		const slot = findFirstFreeSlot(intervals, baseMinute, working.closeMinutes, minDuration);
		if (slot) {
			const desiredDuration = Math.min(
				DEFAULT_DURATION,
				slot.gapEnd - slot.start,
				working.closeMinutes - slot.start,
			);
			const duration = clampDuration(desiredDuration, policy);
			return {
				date: working.date,
				startTime: formatMinutes(slot.start),
				endTime: formatMinutes(slot.start + duration),
				isAllDay: false,
			};
		}
		// No slot today — roll to next working day, base at its open.
		const nextWorking = nextWorkingDay(addDays(working.date, 1), workingHoursConfig);
		if (!nextWorking) break;
		working = nextWorking;
		baseMinute = nextWorking.openMinutes;
	}

	// Exhausted scan window — fall back to baseDate at working-hours start.
	return {
		date: working.date,
		startTime: formatMinutes(working.openMinutes),
		endTime: formatMinutes(working.openMinutes + clampDuration(DEFAULT_DURATION, policy)),
		isAllDay: false,
	};
}
