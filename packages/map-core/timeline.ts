/**
 * Resource-timeline math — the day's availability strip for one space.
 *
 * The timeline only shows the day's hours of operation plus a 1-hour buffer
 * on each side. All positioning math is relative to that "display range"
 * rather than a fixed 24-hour span. Pure TS —
 * decisions only.
 */

import { parseDateString } from "@app/core-domain";
import { getWorkingHoursForDate, type WorkingHoursConfigLike } from "./time";

const DAY_MINUTES = 24 * 60;
const BUFFER_MINUTES = 60;

// Default fallback hours when config is missing
const DEFAULT_START = "08:00";
const DEFAULT_END = "18:00";

/** Minimal structural shape of a reservation the timeline positions. */
export interface TimelineReservationLike {
	is_all_day: boolean;
	start_datetime?: string;
	end_datetime?: string;
	status?: string;
}

/** Block position within the display range, both in percent of the span. */
export interface ReservationPosition {
	left: number;
	width: number;
}

/** Display range covering the day's office hours plus a buffer on each side. */
export interface DisplayRange {
	/** Start of the visible window in minutes from midnight (open − 1h, clamped to 0). */
	startMinutes: number;
	/** End of the visible window in minutes from midnight (close + 1h, clamped to 1440). */
	endMinutes: number;
	/** Open time in minutes from midnight (start of the operating window, ignoring buffer). */
	openMinutes: number;
	/** Close time in minutes from midnight. */
	closeMinutes: number;
	/** True when the date is closed (no schedule or closed exception). */
	isClosed: boolean;
}

/**
 * Parse a time string (HH:mm) into minutes from midnight
 */
export function parseTimeToMinutes(timeStr: string): number {
	const [hours, minutes] = timeStr.split(":").map(Number);
	return hours * 60 + minutes;
}

/**
 * Get minutes from midnight for a Date object
 */
export function getMinutesFromDate(date: Date): number {
	return date.getHours() * 60 + date.getMinutes();
}

/**
 * Get the current minutes-from-midnight in the given IANA timezone (or
 * runtime local when no timezone is supplied). Shared by the timeline grid,
 * the smart-prefill utility, and the live "now" indicator so all surfaces
 * sample the same clock.
 */
export function getNowMinutesInTimezone(
	timezone: string | undefined,
	now: Date = new Date(),
): number {
	if (!timezone) return getMinutesFromDate(now);
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: timezone,
		hour: "numeric",
		minute: "numeric",
		hour12: false,
	}).formatToParts(now);
	const hours = Number.parseInt(parts.find((p) => p.type === "hour")?.value ?? "0", 10);
	const minutes = Number.parseInt(parts.find((p) => p.type === "minute")?.value ?? "0", 10);
	return hours * 60 + minutes;
}

/**
 * Get minutes from midnight for a datetime string.
 * When timezone is provided, extracts hours/minutes in that timezone
 * instead of using the runtime's local timezone.
 */
export function getMinutesFromDatetime(datetimeStr: string, timezone?: string): number {
	if (timezone) {
		const date = new Date(datetimeStr);
		const parts = new Intl.DateTimeFormat("en-US", {
			timeZone: timezone,
			hour: "numeric",
			minute: "numeric",
			hour12: false,
		}).formatToParts(date);
		const hours = Number.parseInt(parts.find((p) => p.type === "hour")?.value ?? "0");
		const minutes = Number.parseInt(parts.find((p) => p.type === "minute")?.value ?? "0");
		return hours * 60 + minutes;
	}
	const date = new Date(datetimeStr);
	return getMinutesFromDate(date);
}

/**
 * Format minutes from midnight as HH:mm
 */
export function formatMinutesAsTime(minutes: number): string {
	const hours = Math.floor(minutes / 60);
	const mins = minutes % 60;
	return `${hours.toString().padStart(2, "0")}:${mins.toString().padStart(2, "0")}`;
}

/**
 * Format minutes from midnight as 12-hour time (e.g., "9AM", "2PM")
 */
export function formatMinutesAs12Hour(minutes: number): string {
	const hours = Math.floor(minutes / 60);
	const period = hours >= 12 ? "PM" : "AM";
	const displayHours = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
	return `${displayHours}${period}`;
}

/**
 * Get the visible timeline range for a given date. Returns office hours
 * padded by a 1-hour buffer on each side (clamped to the day), or
 * `isClosed: true` when the date is closed.
 */
export function getDisplayRange(
	config: WorkingHoursConfigLike | undefined,
	selectedDate: string,
): DisplayRange {
	const date = parseDateString(selectedDate);
	const hours = getWorkingHoursForDate(date, config);

	if (!hours) {
		return {
			startMinutes: 0,
			endMinutes: 0,
			openMinutes: 0,
			closeMinutes: 0,
			isClosed: true,
		};
	}

	const openMinutes = parseTimeToMinutes(hours.start ?? DEFAULT_START);
	const closeMinutes = parseTimeToMinutes(hours.end ?? DEFAULT_END);

	return {
		startMinutes: Math.max(0, openMinutes - BUFFER_MINUTES),
		endMinutes: Math.min(DAY_MINUTES, closeMinutes + BUFFER_MINUTES),
		openMinutes,
		closeMinutes,
		isClosed: false,
	};
}

/**
 * Position a reservation block within the display range. Reservations
 * outside the visible window return null (caller skips rendering);
 * partial overlaps are clipped to the edges.
 */
export function getReservationPosition(
	reservation: TimelineReservationLike,
	displayRange: DisplayRange,
	timezone?: string,
): ReservationPosition | null {
	const span = displayRange.endMinutes - displayRange.startMinutes;
	if (span <= 0) return null;

	if (reservation.is_all_day) {
		// Clip to actual office hours, not the buffer band — the office is
		// closed during the +/- 1h buffer, so an all-day block shouldn't
		// extend into it.
		const left = ((displayRange.openMinutes - displayRange.startMinutes) / span) * 100;
		const width = ((displayRange.closeMinutes - displayRange.openMinutes) / span) * 100;
		return {
			left: Math.max(0, Math.min(100, left)),
			width: Math.max(0, Math.min(100 - left, width)),
		};
	}

	const startTime = reservation.start_datetime;
	const endTime = reservation.end_datetime;
	if (!startTime || !endTime) return null;

	const resStart = getMinutesFromDatetime(startTime, timezone);
	const resEnd = getMinutesFromDatetime(endTime, timezone);

	// Fully outside the visible range
	if (resEnd <= displayRange.startMinutes || resStart >= displayRange.endMinutes) {
		return null;
	}

	const clampedStart = Math.max(resStart, displayRange.startMinutes);
	const clampedEnd = Math.min(resEnd, displayRange.endMinutes);

	const left = ((clampedStart - displayRange.startMinutes) / span) * 100;
	const width = ((clampedEnd - clampedStart) / span) * 100;

	return {
		left: Math.max(0, Math.min(100, left)),
		width: Math.max(0, Math.min(100 - left, width)),
	};
}

/** Occupancy status for the day, derived from the day's reservations. */
export type OccupancyStatus = "open" | "partial" | "booked";

/**
 * Compute a coarse occupancy status for the selected date.
 *
 * - `open`     → no active reservations on the space for the day.
 * - `partial`  → at least one reservation, with ≥60min of office hours
 *                still bookable.
 * - `booked`   → less than 60min bookable. All-day reservations and
 *                back-to-back bookings that fill the office hours both
 *                land here.
 *
 * A stretch of time is taken only while `slots` reservations run at once,
 * so a multi resource stays bookable until every slot is held.
 *
 * Reservations are clipped to office hours before measuring, so a
 * booking that runs from 8am into the buffer band only counts the
 * portion that overlaps actual office hours.
 */
export function computeOccupancyStatus(
	reservations: TimelineReservationLike[],
	displayRange: DisplayRange,
	timezone?: string,
	slots = 1,
): OccupancyStatus {
	const active = reservations.filter((r) => r.status !== "cancelled");
	if (active.length === 0) return "open";

	const officeStart = displayRange.openMinutes;
	const officeEnd = displayRange.closeMinutes;
	const officeMinutes = officeEnd - officeStart;
	if (officeMinutes <= 0) return "open";

	const intervals: [number, number][] = [];
	for (const r of active) {
		let start: number;
		let end: number;
		if (r.is_all_day) {
			start = officeStart;
			end = officeEnd;
		} else if (r.start_datetime && r.end_datetime) {
			start = getMinutesFromDatetime(r.start_datetime, timezone);
			end = getMinutesFromDatetime(r.end_datetime, timezone);
		} else {
			continue;
		}
		const clampedStart = Math.max(start, officeStart);
		const clampedEnd = Math.min(end, officeEnd);
		if (clampedEnd > clampedStart) {
			intervals.push([clampedStart, clampedEnd]);
		}
	}

	if (intervals.length === 0) return "open";

	// Sweep the starts and ends; time counts as taken while `slots` or more run.
	const needed = Math.max(1, slots);
	const edges: [number, number][] = [];
	for (const [start, end] of intervals) {
		edges.push([start, 1], [end, -1]);
	}
	edges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	let covered = 0;
	let running = 0;
	let fullSince = 0;
	for (const [minute, change] of edges) {
		const wasFull = running >= needed;
		running += change;
		const isFull = running >= needed;
		if (!wasFull && isFull) fullSince = minute;
		if (wasFull && !isFull) covered += minute - fullSince;
	}

	const available = officeMinutes - covered;
	if (available >= 60) return "partial";
	return "booked";
}

/**
 * The stretches of time in which a resource takes no more bookings: where
 * `slots` or more of the given intervals run at once. Sorted and merged.
 */
export function fullyBookedIntervals(
	intervals: ReadonlyArray<readonly [number, number]>,
	slots = 1,
): [number, number][] {
	const needed = Math.max(1, slots);
	const edges: [number, number][] = [];
	for (const [start, end] of intervals) {
		if (end > start) edges.push([start, 1], [end, -1]);
	}
	edges.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	const full: [number, number][] = [];
	let running = 0;
	let fullSince = 0;
	for (const [minute, change] of edges) {
		const wasFull = running >= needed;
		running += change;
		const isFull = running >= needed;
		if (!wasFull && isFull) fullSince = minute;
		if (wasFull && !isFull) {
			const last = full[full.length - 1];
			if (last && last[1] === fullSince) last[1] = minute;
			else full.push([fullSince, minute]);
		}
	}
	return full;
}

/**
 * Rows for timeline blocks that overlap in time (a multi resource holds
 * several bookings at once). Returns each block's row and the row count.
 * Blocks that only touch share a row.
 */
export function assignTimelineLanes(blocks: ReadonlyArray<ReservationPosition>): {
	lanes: number[];
	laneCount: number;
} {
	const order = blocks.map((_, index) => index).sort((a, b) => blocks[a].left - blocks[b].left);
	const laneEnds: number[] = [];
	const lanes = new Array<number>(blocks.length).fill(0);
	for (const index of order) {
		const { left, width } = blocks[index];
		let lane = laneEnds.findIndex((end) => end <= left + 1e-6);
		if (lane === -1) {
			lane = laneEnds.length;
			laneEnds.push(0);
		}
		laneEnds[lane] = left + width;
		lanes[index] = lane;
	}
	return { lanes, laneCount: Math.max(1, laneEnds.length) };
}

/**
 * Current time as a percentage of the display range. Returns null when
 * "now" falls outside the visible window (so the indicator hides).
 */
export function getCurrentTimePosition(
	displayRange: DisplayRange,
	timezone?: string,
	now: Date = new Date(),
): number | null {
	const span = displayRange.endMinutes - displayRange.startMinutes;
	if (span <= 0) return null;

	const currentMinutes = getNowMinutesInTimezone(timezone, now);

	if (currentMinutes < displayRange.startMinutes || currentMinutes > displayRange.endMinutes) {
		return null;
	}

	return ((currentMinutes - displayRange.startMinutes) / span) * 100;
}

/**
 * Generate integer-hour labels covering the display range (inclusive on
 * both ends). The trailing label marks the right edge of the last
 * column, not a column start.
 */
export function generateHourLabels(
	displayRange: DisplayRange,
): { label: string; minutes: number }[] {
	const labels: { label: string; minutes: number }[] = [];
	if (displayRange.endMinutes <= displayRange.startMinutes) return labels;

	const startHour = Math.floor(displayRange.startMinutes / 60);
	const endHour = Math.ceil(displayRange.endMinutes / 60);

	for (let hour = startHour; hour <= endHour; hour++) {
		const minutes = hour * 60;
		labels.push({
			label: formatMinutesAs12Hour(minutes),
			minutes,
		});
	}

	return labels;
}

/**
 * Map a click X position within the timeline to a wall-clock time
 * (HH:mm), snapped to 15 minutes and clamped to the display range.
 */
export function getTimeFromPosition(
	clickX: number,
	containerWidth: number,
	displayRange: DisplayRange,
): string {
	const span = displayRange.endMinutes - displayRange.startMinutes;
	if (span <= 0 || containerWidth <= 0) {
		return formatMinutesAsTime(displayRange.startMinutes);
	}

	const percentage = clickX / containerWidth;
	const minutes = displayRange.startMinutes + percentage * span;
	const roundedMinutes = Math.round(minutes / 15) * 15;
	const clampedMinutes = Math.max(
		displayRange.startMinutes,
		Math.min(displayRange.endMinutes, roundedMinutes),
	);

	return formatMinutesAsTime(clampedMinutes);
}

/**
 * Format a reservation's time range for display.
 * When timezone is provided, formats times in that timezone.
 * Falls back to runtime local.
 */
export function formatReservationTime(
	reservation: TimelineReservationLike,
	timezone?: string,
): string {
	if (reservation.is_all_day) {
		return "All day";
	}

	const startTime = reservation.start_datetime;
	const endTime = reservation.end_datetime;

	if (!startTime || !endTime) {
		return "";
	}

	const start = new Date(startTime);
	const end = new Date(endTime);

	if (timezone) {
		const formatTimeTz = (d: Date) =>
			d.toLocaleTimeString("en-US", {
				timeZone: timezone,
				hour: "numeric",
				minute: "2-digit",
			});
		return `${formatTimeTz(start)} - ${formatTimeTz(end)}`;
	}

	const formatTime = (d: Date) => {
		const hours = d.getHours();
		const mins = d.getMinutes();
		const period = hours >= 12 ? "pm" : "am";
		const displayHours = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
		return mins === 0
			? `${displayHours}${period}`
			: `${displayHours}:${mins.toString().padStart(2, "0")}${period}`;
	};

	return `${formatTime(start)} - ${formatTime(end)}`;
}
