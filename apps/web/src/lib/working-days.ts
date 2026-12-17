import type { DateException, WorkingHoursConfig } from "@/lib/api";
import {
	DAY_NAMES,
	DEFAULT_WEEKLY_SCHEDULE,
	type DayName,
	formatWorkingDaysFromSchedule as coreFormatWorkingDays,
	formatHoursRange,
	formatTimeDisplay,
} from "@app/core-domain";
import {
	findException as coreFindException,
	getTodayInTimezone,
	getWorkingHoursForDate,
	isOpenOnDate,
} from "@app/map-core";

// Re-export core functions
export { formatHoursRange, formatTimeDisplay, DEFAULT_WEEKLY_SCHEDULE, type DayName, DAY_NAMES };

/**
 * Working-hours math (schedule + exception resolution, office time options,
 * day/night state) lives in `@app/map-core`, shared with the Worker. This
 * module keeps the web-specific wrappers.
 */
export {
	getTodayInTimezone,
	isOpenOnDate,
	getHoursForDate,
	getWorkingHoursForDate,
	generateOfficeTimeOptions,
	getWorkdayProgress,
	getDaylightState,
	DAYLIGHT_TWILIGHT_MINUTES,
} from "@app/map-core";
export type { TimeOption, DaylightState } from "@app/map-core";

// Wrapper for findException to handle optional exceptions
export function findException(
	exceptions: DateException[] | undefined,
	dateStr: string,
): DateException | undefined {
	if (!exceptions) return undefined;
	return coreFindException(exceptions, dateStr) as DateException | undefined;
}

// Wrapper for formatWorkingDaysFromSchedule
export function formatWorkingDaysFromSchedule(schedule: WorkingHoursConfig["schedule"]): string {
	if (!schedule) return "Monday - Friday";
	return coreFormatWorkingDays(schedule);
}

/**
 * Day of week names (0=Sunday, 6=Saturday)
 */
const DAY_NAME_LABELS = [
	"Sunday",
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
] as const;

/**
 * Short day of week names (0=Sunday, 6=Saturday)
 */
const DAY_NAMES_SHORT = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"] as const;

/**
 * Check if a given date is a working day based on working hours config
 *
 * @param date - The date to check
 * @param config - The working hours configuration
 * @returns true if the office is open on this date
 */
export function isWorkingDay(date: Date, config: WorkingHoursConfig | undefined): boolean {
	if (!config) return true;

	return isOpenOnDate(date, config.schedule, config.exceptions);
}

/**
 * Get the exception for a specific date (if any)
 */
export function getExceptionForDate(
	date: Date,
	config: WorkingHoursConfig | undefined,
): DateException | undefined {
	if (!config?.exceptions) return undefined;

	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	const dateStr = `${year}-${month}-${day}`;

	// Use direct array find since findException already handles undefined
	return config.exceptions.find((e) => e.date === dateStr);
}

/**
 * Get the next working day after a given date
 *
 * @param date - Starting date
 * @param config - The working hours configuration
 * @returns The next working day
 */
export function getNextWorkingDay(date: Date, config: WorkingHoursConfig | undefined): Date {
	const next = new Date(date);
	// Maximum iterations to prevent infinite loops (7 days = full week)
	for (let i = 0; i < 7; i++) {
		next.setDate(next.getDate() + 1);
		if (isWorkingDay(next, config)) {
			return next;
		}
	}
	// Fallback: return next day if no working days defined (shouldn't happen)
	const fallback = new Date(date);
	fallback.setDate(fallback.getDate() + 1);
	return fallback;
}

/**
 * Get the previous working day before a given date
 *
 * @param date - Starting date
 * @param config - The working hours configuration
 * @returns The previous working day
 */
export function getPreviousWorkingDay(date: Date, config: WorkingHoursConfig | undefined): Date {
	const prev = new Date(date);
	// Maximum iterations to prevent infinite loops (7 days = full week)
	for (let i = 0; i < 7; i++) {
		prev.setDate(prev.getDate() - 1);
		if (isWorkingDay(prev, config)) {
			return prev;
		}
	}
	// Fallback: return previous day if no working days defined
	const fallback = new Date(date);
	fallback.setDate(fallback.getDate() - 1);
	return fallback;
}

/**
 * Get the nearest working day (same day if working, otherwise next)
 *
 * @param date - The date to check
 * @param config - The working hours configuration
 * @returns The same date if it's a working day, otherwise the next working day
 */
export function getNearestWorkingDay(date: Date, config: WorkingHoursConfig | undefined): Date {
	if (isWorkingDay(date, config)) {
		return date;
	}
	return getNextWorkingDay(date, config);
}

/**
 * Get the full name of a day of the week
 *
 * @param dayOfWeek - Day of week (0=Sunday, 6=Saturday)
 * @returns Day name (e.g., "Monday")
 */
export function getDayName(dayOfWeek: number): string {
	return DAY_NAME_LABELS[dayOfWeek] || "Unknown";
}

/**
 * Get the short name of a day of the week
 *
 * @param dayOfWeek - Day of week (0=Sunday, 6=Saturday)
 * @returns Short day name (e.g., "Mon")
 */
export function getDayNameShort(dayOfWeek: number): string {
	return DAY_NAMES_SHORT[dayOfWeek] || "???";
}

/**
 * Format working days as a human-readable string from config
 *
 * @param config - The working hours configuration
 * @returns Description like "Monday - Friday" or "Mon, Wed, Fri"
 */
export function formatWorkingDaysDescription(config: WorkingHoursConfig | undefined): string {
	if (!config) return "Monday - Friday";

	return formatWorkingDaysFromSchedule(config.schedule);
}

/**
 * Check if working hours are configured
 *
 * @param config - The working hours configuration
 * @returns true if working hours exist and have at least one open day
 */
export function hasWorkingHours(
	config: WorkingHoursConfig | undefined,
): config is WorkingHoursConfig {
	if (!config) return false;

	const schedule = config.schedule ?? DEFAULT_WEEKLY_SCHEDULE;

	// Check if at least one day is open
	return DAY_NAMES.some((day) => schedule[day as DayName].isOpen);
}

/**
 * Get today's working hours as a display string
 * Returns "Closed" if today is not a working day
 */
export function getTodayHoursDisplay(config: WorkingHoursConfig | undefined): string {
	if (!config) return "8am - 6pm";

	const today = new Date();
	const hours = getWorkingHoursForDate(today, config);

	if (!hours) return "Closed";

	return formatHoursRange(hours.start, hours.end);
}

/**
 * Check if current time is within working hours.
 * Uses the config's timezone for the comparison so the open/closed state
 * matches the schedule the user is reading.
 */
export function isWithinWorkingHours(config: WorkingHoursConfig | undefined): boolean {
	if (!config) return true;

	const today = getTodayInTimezone(config.timezone);
	const hours = getWorkingHoursForDate(today, config);
	if (!hours) return false;

	const tz = config.timezone;
	let hh: number;
	let mm: number;
	if (tz) {
		const parts = new Intl.DateTimeFormat("en-US", {
			timeZone: tz,
			hour: "numeric",
			minute: "numeric",
			hour12: false,
		}).formatToParts(new Date());
		hh = Number.parseInt(parts.find((p) => p.type === "hour")?.value ?? "0");
		mm = Number.parseInt(parts.find((p) => p.type === "minute")?.value ?? "0");
	} else {
		const now = new Date();
		hh = now.getHours();
		mm = now.getMinutes();
	}

	const currentTime = `${String(hh).padStart(2, "0")}:${String(mm).padStart(2, "0")}`;
	return currentTime >= hours.start && currentTime < hours.end;
}
