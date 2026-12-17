/**
 * Timezone-aware date helpers + working-hours / daylight math.
 *
 * Everything here is pure and platform-independent: only `Intl` and `Date`,
 * no DOM, no React. `WorkingHoursConfigLike` is deliberately structural so
 * both the API-client shape (`exceptions?: DateException[]`) and
 * core-domain's Zod-inferred shape (`exceptions: DateException[]`) satisfy it.
 */

import { DAY_NAMES, DEFAULT_WEEKLY_SCHEDULE } from "@app/core-domain";

// ── Structural config types ─────────────────────────────────────────────

export interface DayScheduleLike {
	isOpen: boolean;
	/** HH:mm (24h) */
	start?: string;
	/** HH:mm (24h) */
	end?: string;
}

export type WeeklyScheduleLike = Record<(typeof DAY_NAMES)[number], DayScheduleLike>;

export interface DateExceptionLike {
	/** YYYY-MM-DD */
	date: string;
	type: "closed" | "modified";
	/** HH:mm (24h), present for `modified` */
	start?: string;
	/** HH:mm (24h), present for `modified` */
	end?: string;
}

export interface WorkingHoursConfigLike {
	/** IANA timezone identifier */
	timezone?: string;
	schedule?: WeeklyScheduleLike;
	exceptions?: DateExceptionLike[];
}

// ── Plain date helpers ──────────────────────────────────────────────────

/**
 * Get a date string in YYYY-MM-DD format using the LOCAL timezone.
 * Avoids the `toISOString()` bug where UTC can shift to the previous/next
 * day depending on the local offset.
 */
export function getLocalDateString(date: Date = new Date()): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

/**
 * Parse a YYYY-MM-DD string as LOCAL midnight (not UTC midnight).
 */
export function parseLocalDate(dateStr: string): Date {
	const [year, month, day] = dateStr.split("-").map(Number);
	return new Date(year, month - 1, day);
}

/**
 * Get YYYY-MM-DD for a Date in a specific IANA timezone.
 * Uses Intl.DateTimeFormat for correct UTC → timezone conversion.
 */
export function getDateInTimezone(date: Date, timezone: string): string {
	const parts = new Intl.DateTimeFormat("en-CA", {
		timeZone: timezone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(date);
	const year = parts.find((p) => p.type === "year")?.value ?? "0000";
	const month = parts.find((p) => p.type === "month")?.value ?? "01";
	const day = parts.find((p) => p.type === "day")?.value ?? "01";
	return `${year}-${month}-${day}`;
}

/**
 * Parse a date string + time string in a specific IANA timezone into a UTC Date.
 *
 * Example: parseDateTimeInTimezone("2026-02-05", "14:00", "America/New_York")
 * → Date representing 2026-02-05T19:00:00.000Z (14:00 EST = 19:00 UTC)
 *
 * Uses Intl.DateTimeFormat to compute the correct UTC offset for the timezone
 * on that specific date (handles DST transitions correctly).
 */
export function parseDateTimeInTimezone(dateStr: string, timeStr: string, timezone: string): Date {
	const [year, month, day] = dateStr.split("-").map(Number);
	const [hour, minute] = timeStr.split(":").map(Number);
	const naiveMs = Date.UTC(year, month - 1, day, hour, minute, 0, 0);

	// The offset depends on the instant, so resolve it twice: once at the naive
	// instant and again at the first answer. The second pass matters within a
	// few hours of a daylight saving change.
	const first = naiveMs - timezoneOffsetMs(naiveMs, timezone);
	return new Date(naiveMs - timezoneOffsetMs(first, timezone));
}

function timezoneOffsetMs(instantMs: number, timezone: string): number {
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: timezone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
		hour: "2-digit",
		minute: "2-digit",
		second: "2-digit",
		hourCycle: "h23",
	}).formatToParts(new Date(instantMs));
	const part = (type: string) => Number(parts.find((p) => p.type === type)?.value ?? 0);
	const asUtc = Date.UTC(
		part("year"),
		part("month") - 1,
		part("day"),
		part("hour"),
		part("minute"),
		part("second"),
	);
	return asUtc - Math.floor(instantMs / 1000) * 1000;
}

/**
 * Build a Date whose local Y/M/D matches "today" in the given IANA timezone.
 * The downstream helpers (`getWorkingHoursForDate`) read Y/M/D and `.getDay()`
 * via local methods, so a date constructed from tz-derived parts behaves
 * correctly regardless of the host's timezone.
 *
 * Falls back to `new Date()` when no timezone is provided.
 */
export function getTodayInTimezone(timezone: string | undefined): Date {
	if (!timezone) return new Date();
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: timezone,
		year: "numeric",
		month: "2-digit",
		day: "2-digit",
	}).formatToParts(new Date());
	const year = Number.parseInt(parts.find((p) => p.type === "year")?.value ?? "0");
	const month = Number.parseInt(parts.find((p) => p.type === "month")?.value ?? "1");
	const day = Number.parseInt(parts.find((p) => p.type === "day")?.value ?? "1");
	return new Date(year, month - 1, day);
}

/**
 * Read hours and minutes for `now` in the given timezone (falls back to the
 * host's local time when no timezone is set).
 */
export function getHoursMinutesInTz(
	now: Date,
	timezone: string | undefined,
): { hour: number; minute: number } {
	if (!timezone) {
		return { hour: now.getHours(), minute: now.getMinutes() };
	}
	const parts = new Intl.DateTimeFormat("en-US", {
		timeZone: timezone,
		hour: "numeric",
		minute: "numeric",
		hour12: false,
	}).formatToParts(now);
	const hour = Number.parseInt(parts.find((p) => p.type === "hour")?.value ?? "0");
	const minute = Number.parseInt(parts.find((p) => p.type === "minute")?.value ?? "0");
	return { hour, minute };
}

// ── Working hours ───────────────────────────────────────────────────────

/** Find the exception (if any) that applies to a YYYY-MM-DD date string. */
export function findException(
	exceptions: DateExceptionLike[] | undefined,
	dateStr: string,
): DateExceptionLike | undefined {
	if (!exceptions) return undefined;
	return exceptions.find((e) => e.date === dateStr);
}

/**
 * Check if a specific date is open (considering exceptions and schedule).
 */
export function isOpenOnDate(
	date: Date,
	schedule: WeeklyScheduleLike | undefined,
	exceptions: DateExceptionLike[] | undefined,
): boolean {
	const effectiveSchedule = schedule ?? DEFAULT_WEEKLY_SCHEDULE;

	const dateStr = getLocalDateString(date);

	// Check for exception first
	const exception = findException(exceptions, dateStr);
	if (exception) {
		return exception.type === "modified";
	}

	// Fall back to regular schedule
	const dayName = DAY_NAMES[date.getDay()];
	return effectiveSchedule[dayName].isOpen;
}

/**
 * Get the hours for a specific date (considering exceptions and schedule).
 */
export function getHoursForDate(
	date: Date,
	schedule: WeeklyScheduleLike | undefined,
	exceptions: DateExceptionLike[] | undefined,
): { start: string; end: string } | null {
	const effectiveSchedule = schedule ?? DEFAULT_WEEKLY_SCHEDULE;

	const dateStr = getLocalDateString(date);

	// Check for exception first
	const exception = findException(exceptions, dateStr);
	if (exception) {
		if (exception.type === "closed") {
			return null;
		}
		// Modified hours
		if (exception.start && exception.end) {
			return { start: exception.start, end: exception.end };
		}
	}

	// Fall back to regular schedule
	const dayName = DAY_NAMES[date.getDay()];
	const daySchedule = effectiveSchedule[dayName];

	if (!daySchedule.isOpen || !daySchedule.start || !daySchedule.end) {
		return null;
	}

	return { start: daySchedule.start, end: daySchedule.end };
}

/**
 * Check if a given date is a working day based on the working hours config.
 * Returns true when no config is supplied (assume open).
 */
export function isWorkingDay(date: Date, config: WorkingHoursConfigLike | undefined): boolean {
	if (!config) return true;
	return isOpenOnDate(date, config.schedule, config.exceptions);
}

/**
 * Get the working hours for a specific date.
 * Returns the platform default (08:00–18:00) when no config is supplied,
 * and `null` when the place is closed on that date.
 */
export function getWorkingHoursForDate(
	date: Date,
	config: WorkingHoursConfigLike | undefined,
): { start: string; end: string } | null {
	if (!config) return { start: "08:00", end: "18:00" };
	return getHoursForDate(date, config.schedule, config.exceptions);
}

/** Time option for a select dropdown */
export interface TimeOption {
	value: string;
	label: string;
}

/**
 * Format a 24h time as a 12h AM/PM label.
 */
function formatTimeLabel(hour: number, minute: number): string {
	const h12 = hour === 0 ? 12 : hour > 12 ? hour - 12 : hour;
	const ampm = hour < 12 ? "AM" : "PM";
	return `${h12}:${minute.toString().padStart(2, "0")} ${ampm}`;
}

/**
 * Generate 15-minute interval time options restricted to office hours for a
 * given date.
 *
 * @param date - The date string (YYYY-MM-DD) to get office hours for
 * @param config - Working hours configuration (undefined = default 08:00-18:00)
 * @param role - "start" returns options from officeStart to officeEnd-15min,
 *               "end" returns options from startTime+15min to officeEnd
 * @param startTime - Required when role="end". The selected start time (HH:MM).
 * @returns Array of time options, or empty array if the day is closed
 */
export function generateOfficeTimeOptions(
	date: string,
	config: WorkingHoursConfigLike | undefined,
	role: "start" | "end",
	startTime?: string,
): TimeOption[] {
	const dateObj = new Date(`${date}T12:00:00`);
	const hours = getWorkingHoursForDate(dateObj, config);

	if (!hours) return [];

	const [officeStartH, officeStartM] = hours.start.split(":").map(Number);
	const [officeEndH, officeEndM] = hours.end.split(":").map(Number);
	const officeStartMinutes = officeStartH * 60 + officeStartM;
	const officeEndMinutes = officeEndH * 60 + officeEndM;

	const options: TimeOption[] = [];

	if (role === "start") {
		// Start time: officeStart to officeEnd - 15min
		const maxMinutes = officeEndMinutes - 15;
		for (let m = officeStartMinutes; m <= maxMinutes; m += 15) {
			const h = Math.floor(m / 60);
			const min = m % 60;
			options.push({
				value: `${h.toString().padStart(2, "0")}:${min.toString().padStart(2, "0")}`,
				label: formatTimeLabel(h, min),
			});
		}
	} else {
		// End time: startTime+15min to officeEnd
		if (!startTime) return [];
		const [startH, startM] = startTime.split(":").map(Number);
		const startMinutes = startH * 60 + startM;
		const minEndMinutes = startMinutes + 15;

		for (let m = minEndMinutes; m <= officeEndMinutes; m += 15) {
			const h = Math.floor(m / 60);
			const min = m % 60;
			options.push({
				value: `${h.toString().padStart(2, "0")}:${min.toString().padStart(2, "0")}`,
				label: formatTimeLabel(h, min),
			});
		}
	}

	return options;
}

/**
 * Map the current moment to a 0..1 position within the place's workday.
 * Returns null when the day is closed (exception or no schedule) or when
 * `now` falls outside the open-to-close window. Used by the dynamic-shadow
 * renderer to position the sun along its arc across the map.
 */
export function getWorkdayProgress(
	now: Date,
	config: WorkingHoursConfigLike | undefined,
): number | null {
	const today = getTodayInTimezone(config?.timezone);
	const hours = getWorkingHoursForDate(today, config);
	if (!hours) return null;

	const [openH, openM] = hours.start.split(":").map(Number);
	const [closeH, closeM] = hours.end.split(":").map(Number);
	const openMinutes = openH * 60 + openM;
	const closeMinutes = closeH * 60 + closeM;
	if (closeMinutes <= openMinutes) return null;

	const { hour, minute } = getHoursMinutesInTz(now, config?.timezone);
	const nowMinutes = hour * 60 + minute;
	if (nowMinutes < openMinutes || nowMinutes >= closeMinutes) return null;

	return (nowMinutes - openMinutes) / (closeMinutes - openMinutes);
}

// ── Daylight ────────────────────────────────────────────────────────────

/**
 * How many minutes on each side of open/close the day↔night crossfade spans.
 * 45 min covers the typical office "dawn" + "dusk" feel without dragging the
 * transition out so long that it stops feeling intentional.
 */
export const DAYLIGHT_TWILIGHT_MINUTES = 45;

/**
 * Compose `t * t * (3 - 2t)` after clamping — the standard GLSL `smoothstep`,
 * cheap and gives a soft S-curve so the crossfade doesn't snap at either end.
 */
function smoothstep(t: number): number {
	const c = t < 0 ? 0 : t > 1 ? 1 : t;
	return c * c * (3 - 2 * c);
}

export interface DaylightState {
	/**
	 * Where to put the sun on its arc. `null` means no shadows should render
	 * — the building has no open period at all today, or we're so far outside
	 * the open window that even twilight has ended. During twilight the value
	 * is pinned to 0 (pre-dawn) or 1 (post-dusk) so the sun visibly rests at
	 * the horizon while it fades.
	 */
	sunProgress: number | null;
	/**
	 * Crossfade weight for the night overlay: 0 = full daylight, 1 = full
	 * night. Eases through `smoothstep` across the twilight window so the
	 * shadows fade out / overlay fades in feels gradual.
	 */
	nightFactor: number;
}

/**
 * Joint day/night state for the dynamic shadow + night-overlay system.
 *
 * Behavior across a day with open hours [O, C]:
 *
 *  - `now < O - twilight`      → sunProgress=null, nightFactor=1   (full night)
 *  - `now ∈ [O - twilight, O)` → sunProgress=0,    nightFactor ramps 1→0 (dawn)
 *  - `now ∈ [O, C)`            → sunProgress=t,    nightFactor=0   (day)
 *  - `now ∈ [C, C + twilight)` → sunProgress=1,    nightFactor ramps 0→1 (dusk)
 *  - `now ≥ C + twilight`      → sunProgress=null, nightFactor=1   (full night)
 *
 * Days with no schedule at all collapse to `nightFactor=1`/`sunProgress=null`
 * — the building "stays closed" all day, which is what we want visually for
 * weekends / blackout exceptions.
 */
export function getDaylightState(
	now: Date,
	config: WorkingHoursConfigLike | undefined,
): DaylightState {
	const today = getTodayInTimezone(config?.timezone);
	const hours = getWorkingHoursForDate(today, config);
	if (!hours) return { sunProgress: null, nightFactor: 1 };

	const [openH, openM] = hours.start.split(":").map(Number);
	const [closeH, closeM] = hours.end.split(":").map(Number);
	const openMinutes = openH * 60 + openM;
	const closeMinutes = closeH * 60 + closeM;
	if (closeMinutes <= openMinutes) return { sunProgress: null, nightFactor: 1 };

	const { hour, minute } = getHoursMinutesInTz(now, config?.timezone);
	const nowMinutes = hour * 60 + minute;

	// Within open hours: full day, sun arcing.
	if (nowMinutes >= openMinutes && nowMinutes < closeMinutes) {
		return {
			sunProgress: (nowMinutes - openMinutes) / (closeMinutes - openMinutes),
			nightFactor: 0,
		};
	}

	const twilight = DAYLIGHT_TWILIGHT_MINUTES;

	// Pre-dawn twilight: ramp from full night → day.
	if (nowMinutes >= openMinutes - twilight && nowMinutes < openMinutes) {
		const t = (openMinutes - nowMinutes) / twilight; // 1 → 0 as we approach open
		return { sunProgress: 0, nightFactor: smoothstep(t) };
	}

	// Post-dusk twilight: ramp from day → full night.
	if (nowMinutes >= closeMinutes && nowMinutes < closeMinutes + twilight) {
		const t = (nowMinutes - closeMinutes) / twilight; // 0 → 1 as we leave close
		return { sunProgress: 1, nightFactor: smoothstep(t) };
	}

	// Outside even the twilight windows: full night, no sun.
	return { sunProgress: null, nightFactor: 1 };
}
