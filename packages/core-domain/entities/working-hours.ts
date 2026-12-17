import { z } from "zod";

/**
 * Working Hours Configuration
 *
 * Defines office hours for places with support for:
 * - Per-day schedules (different hours for different days)
 * - Cascading inheritance (Site → Building → Floor)
 * - Date-based exceptions (holidays, closures, special hours)
 */

/**
 * Day names for iteration and display
 */
export const DAY_NAMES = [
	"sunday",
	"monday",
	"tuesday",
	"wednesday",
	"thursday",
	"friday",
	"saturday",
] as const;

export type DayName = (typeof DAY_NAMES)[number];

/**
 * Per-day schedule - defines if open and what hours
 */
export const DayScheduleSchema = z.object({
	/** Whether the office is open on this day */
	isOpen: z.boolean(),
	/** Start time in HH:mm format (24-hour), required when isOpen=true */
	start: z
		.string()
		.regex(/^\d{2}:\d{2}$/)
		.optional(),
	/** End time in HH:mm format (24-hour), required when isOpen=true */
	end: z
		.string()
		.regex(/^\d{2}:\d{2}$/)
		.optional(),
});
export type DaySchedule = z.infer<typeof DayScheduleSchema>;

/**
 * Weekly schedule - one entry per day of the week
 */
export const WeeklyScheduleSchema = z.object({
	sunday: DayScheduleSchema,
	monday: DayScheduleSchema,
	tuesday: DayScheduleSchema,
	wednesday: DayScheduleSchema,
	thursday: DayScheduleSchema,
	friday: DayScheduleSchema,
	saturday: DayScheduleSchema,
});
export type WeeklySchedule = z.infer<typeof WeeklyScheduleSchema>;

/**
 * Exception type - either completely closed or modified hours
 */
export const ExceptionTypeSchema = z.enum(["closed", "modified"]);
export type ExceptionType = z.infer<typeof ExceptionTypeSchema>;

/**
 * Date exception - override for specific dates (holidays, special hours)
 */
export const DateExceptionSchema = z.object({
	/** Date in YYYY-MM-DD format */
	date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
	/** Type of exception */
	type: ExceptionTypeSchema,
	/** Human-readable description (e.g., "Christmas Day", "Early Close") */
	description: z.string().min(1),
	/** Start time for modified hours (required when type="modified") */
	start: z
		.string()
		.regex(/^\d{2}:\d{2}$/)
		.optional(),
	/** End time for modified hours (required when type="modified") */
	end: z
		.string()
		.regex(/^\d{2}:\d{2}$/)
		.optional(),
});
export type DateException = z.infer<typeof DateExceptionSchema>;

/**
 * Working hours configuration for any place (Site, Building, Floor)
 */
export const WorkingHoursConfigSchema = z.object({
	/** IANA timezone identifier (e.g., "America/New_York"). Only Sites set this directly; Buildings/Floors mirror the Site's timezone via cascade. */
	timezone: z.string(),
	/** Whether to inherit from parent place (true = use parent's config) */
	inherits: z.boolean().default(true),
	/** Weekly schedule (only used when inherits=false) */
	schedule: WeeklyScheduleSchema.optional(),
	/** Date-specific exceptions (holidays, closures, special hours) */
	exceptions: z.array(DateExceptionSchema).default([]),
});
export type WorkingHoursConfig = z.infer<typeof WorkingHoursConfigSchema>;

/**
 * Default closed day schedule
 */
export const CLOSED_DAY: DaySchedule = { isOpen: false };

/**
 * Default working day schedule (8am-6pm)
 */
export const DEFAULT_WORKING_DAY: DaySchedule = {
	isOpen: true,
	start: "08:00",
	end: "18:00",
};

/**
 * Default weekly schedule: every day 8am-6pm. Admins close the days they need to.
 */
export const DEFAULT_WEEKLY_SCHEDULE: WeeklySchedule = {
	sunday: DEFAULT_WORKING_DAY,
	monday: DEFAULT_WORKING_DAY,
	tuesday: DEFAULT_WORKING_DAY,
	wednesday: DEFAULT_WORKING_DAY,
	thursday: DEFAULT_WORKING_DAY,
	friday: DEFAULT_WORKING_DAY,
	saturday: DEFAULT_WORKING_DAY,
};

/**
 * Default working hours config for Sites (doesn't inherit, uses default schedule)
 */
export const DEFAULT_WORKING_HOURS_CONFIG: WorkingHoursConfig = {
	timezone: "America/New_York",
	inherits: false,
	schedule: DEFAULT_WEEKLY_SCHEDULE,
	exceptions: [],
};

/**
 * Default working hours config for Buildings/Floors (inherits from parent)
 */
export const DEFAULT_INHERITING_CONFIG: WorkingHoursConfig = {
	timezone: "America/New_York",
	inherits: true,
	exceptions: [],
};

/** A floor has no hours of its own: it follows its building, which follows the site or sets custom hours. */
export const FLOOR_HOURS_ERROR =
	"A floor takes its working hours from its building. Set them on the building or the site.";

/**
 * True when a config would give a floor hours of its own: a schedule, a
 * date exception, or `inherits: false`. A floor may still carry the
 * site's timezone, which is mirrored onto every place below the site.
 */
export function isFloorHoursOverride(
	config:
		| Partial<Pick<WorkingHoursConfig, "inherits" | "schedule" | "exceptions">>
		| null
		| undefined,
): boolean {
	if (!config) return false;
	return (
		config.inherits === false || config.schedule != null || (config.exceptions?.length ?? 0) > 0
	);
}

// ============================================================================
// Helper Functions
// ============================================================================

/**
 * Get the day name for a given date
 */
export function getDayNameForDate(date: Date): DayName {
	return DAY_NAMES[date.getDay()];
}

/**
 * Find an exception for a specific date
 *
 * @param exceptions - Array of date exceptions
 * @param dateStr - Date string in YYYY-MM-DD format
 * @returns The matching exception or undefined
 */
export function findException(
	exceptions: DateException[],
	dateStr: string,
): DateException | undefined {
	return exceptions.find((e) => e.date === dateStr);
}

/**
 * Get the effective schedule for a place, resolving inheritance
 *
 * @param config - The place's working hours config
 * @param parentConfig - The parent place's config (if any)
 * @returns The effective schedule to use
 */
export function getEffectiveSchedule(
	config: WorkingHoursConfig | undefined,
	parentConfig: WorkingHoursConfig | undefined,
): WeeklySchedule | undefined {
	// No config at all - use default
	if (!config) {
		return parentConfig?.schedule ?? DEFAULT_WEEKLY_SCHEDULE;
	}

	// Config exists but inherits from parent
	if (config.inherits) {
		return parentConfig?.schedule ?? DEFAULT_WEEKLY_SCHEDULE;
	}

	// Config has its own schedule
	return config.schedule ?? DEFAULT_WEEKLY_SCHEDULE;
}

/**
 * Get the effective timezone for a place.
 * Timezone is always owned by the Site and cascaded to children,
 * so we simply return the place's own timezone (which mirrors the Site).
 * The `inherits` flag only controls schedule/exception inheritance, not timezone.
 */
export function getEffectiveTimezone(
	config: WorkingHoursConfig | undefined,
	parentConfig: WorkingHoursConfig | undefined,
): string {
	return config?.timezone ?? parentConfig?.timezone ?? "America/New_York";
}

/**
 * Get all effective exceptions (merged from place and parent)
 * Place exceptions take precedence over parent exceptions for the same date
 */
export function getEffectiveExceptions(
	config: WorkingHoursConfig | undefined,
	parentConfig: WorkingHoursConfig | undefined,
): DateException[] {
	const parentExceptions = parentConfig?.exceptions ?? [];
	const placeExceptions = config?.exceptions ?? [];

	// Create a map with parent exceptions, then override with place exceptions
	const exceptionMap = new Map<string, DateException>();

	for (const exc of parentExceptions) {
		exceptionMap.set(exc.date, exc);
	}

	for (const exc of placeExceptions) {
		exceptionMap.set(exc.date, exc);
	}

	// Return sorted by date
	return Array.from(exceptionMap.values()).sort((a, b) => a.date.localeCompare(b.date));
}

/**
 * Check if a specific date is open (considering exceptions and schedule)
 *
 * @param date - The date to check
 * @param schedule - The weekly schedule
 * @param exceptions - Date exceptions
 * @returns true if the office is open on this date
 */
export function isOpenOnDate(
	date: Date,
	schedule: WeeklySchedule,
	exceptions: DateException[],
): boolean {
	// Format date as YYYY-MM-DD
	const dateStr = formatDateString(date);

	// Check for exception first
	const exception = findException(exceptions, dateStr);
	if (exception) {
		return exception.type === "modified";
	}

	// Fall back to regular schedule
	const dayName = getDayNameForDate(date);
	return schedule[dayName].isOpen;
}

/**
 * Get the hours for a specific date (considering exceptions and schedule)
 *
 * @param date - The date to get hours for
 * @param schedule - The weekly schedule
 * @param exceptions - Date exceptions
 * @returns { start, end } times or null if closed
 */
export function getHoursForDate(
	date: Date,
	schedule: WeeklySchedule,
	exceptions: DateException[],
): { start: string; end: string } | null {
	const dateStr = formatDateString(date);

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
	const dayName = getDayNameForDate(date);
	const daySchedule = schedule[dayName];

	if (!daySchedule.isOpen || !daySchedule.start || !daySchedule.end) {
		return null;
	}

	return { start: daySchedule.start, end: daySchedule.end };
}

/**
 * Format a date as YYYY-MM-DD string (local timezone)
 */
export function formatDateString(date: Date): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

/**
 * Parse a YYYY-MM-DD string to a Date object (local timezone)
 */
export function parseDateString(dateStr: string): Date {
	const [year, month, day] = dateStr.split("-").map(Number);
	return new Date(year, month - 1, day);
}

/**
 * Format time for display (e.g., "08:00" -> "8am", "14:30" -> "2:30pm")
 */
export function formatTimeDisplay(time: string): string {
	const [hours, minutes] = time.split(":").map(Number);
	const period = hours >= 12 ? "pm" : "am";
	const displayHours = hours % 12 || 12;
	const displayMinutes = minutes > 0 ? `:${String(minutes).padStart(2, "0")}` : "";
	return `${displayHours}${displayMinutes}${period}`;
}

/**
 * Format hours range for display (e.g., "8am - 6pm")
 */
export function formatHoursRange(start: string, end: string): string {
	return `${formatTimeDisplay(start)} - ${formatTimeDisplay(end)}`;
}

/**
 * Get a human-readable description of the working days
 * (e.g., "Monday - Friday" or "Mon, Wed, Fri")
 */
export function formatWorkingDaysFromSchedule(schedule: WeeklySchedule): string {
	const openDays: number[] = [];

	DAY_NAMES.forEach((day, index) => {
		if (schedule[day].isOpen) {
			openDays.push(index);
		}
	});

	if (openDays.length === 0) {
		return "Closed";
	}

	if (openDays.length === 7) {
		return "Every day";
	}

	// Check for consecutive range
	const isConsecutive =
		openDays.length > 1 && openDays.every((day, i) => i === 0 || day === openDays[i - 1] + 1);

	const dayLabels = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
	const fullDayLabels = [
		"Sunday",
		"Monday",
		"Tuesday",
		"Wednesday",
		"Thursday",
		"Friday",
		"Saturday",
	];

	if (isConsecutive && openDays.length >= 3) {
		return `${fullDayLabels[openDays[0]]} - ${fullDayLabels[openDays[openDays.length - 1]]}`;
	}

	return openDays.map((d) => dayLabels[d]).join(", ");
}
