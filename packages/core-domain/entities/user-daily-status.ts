import { z } from "zod";
import type { WeeklySchedule } from "./working-hours";

/**
 * Daily Status Types
 *
 * Represents the user's work status for a specific day:
 * - in_office: Working on-site (green)
 * - remote: Working from home (blue)
 * - ooo: Out of office/PTO (orange)
 * - na: Not working/weekend (gray)
 * - disabled: Day is hidden from dashboard (not shown)
 */
export const DailyStatusTypeSchema = z.enum(["in_office", "remote", "ooo", "na", "disabled"]);
export type DailyStatusType = z.infer<typeof DailyStatusTypeSchema>;

/**
 * Daily Status Source
 *
 * Indicates how the status was determined:
 * - manual: User explicitly set this status
 * - check_in: Auto-set when user checked into a workspace
 * - auto: Derived from reservation existence
 * - default: From user's weekday default settings
 */
export const DailyStatusSourceSchema = z.enum(["manual", "check_in", "auto", "default"]);
export type DailyStatusSource = z.infer<typeof DailyStatusSourceSchema>;

/**
 * User Daily Status Schema
 *
 * Tracks a user's work status for a specific day.
 * Used for dashboard display and analytics.
 */
export const UserDailyStatusSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),

	/** User ID this status belongs to */
	userId: z.string(),

	/** Date in ISO format (YYYY-MM-DD) */
	date: z.string(),

	/** The status for this day */
	status: DailyStatusTypeSchema,

	/** How this status was determined */
	source: DailyStatusSourceSchema,

	/** When this record was created */
	createdAt: z.date(),

	/** When this record was last updated */
	updatedAt: z.date(),
});
export type UserDailyStatus = z.infer<typeof UserDailyStatusSchema>;

/**
 * Create User Daily Status Schema
 *
 * For creating/upserting status records.
 */
export const CreateUserDailyStatusSchema = UserDailyStatusSchema.omit({
	_id: true,
	createdAt: true,
	updatedAt: true,
});
export type CreateUserDailyStatusInput = z.infer<typeof CreateUserDailyStatusSchema>;

/**
 * Status Defaults Schema
 *
 * User's default status for each day of the week.
 * Used when no explicit status is set.
 */
export const StatusDefaultsSchema = z.object({
	sunday: DailyStatusTypeSchema.optional(),
	monday: DailyStatusTypeSchema.optional(),
	tuesday: DailyStatusTypeSchema.optional(),
	wednesday: DailyStatusTypeSchema.optional(),
	thursday: DailyStatusTypeSchema.optional(),
	friday: DailyStatusTypeSchema.optional(),
	saturday: DailyStatusTypeSchema.optional(),
});
export type StatusDefaults = z.infer<typeof StatusDefaultsSchema>;

/**
 * Resolved Status Response
 *
 * Response format for status queries that includes
 * both the effective status and its source.
 */
export const ResolvedStatusSchema = z.object({
	/** Date in ISO format (YYYY-MM-DD) */
	date: z.string(),

	/** The effective status for this day */
	status: DailyStatusTypeSchema,

	/** How this status was determined */
	source: DailyStatusSourceSchema,

	/** Whether this status can be edited (manual statuses can be cleared) */
	canEdit: z.boolean(),
});
export type ResolvedStatus = z.infer<typeof ResolvedStatusSchema>;

/**
 * Status display information for UI
 */
export const STATUS_DISPLAY = {
	in_office: {
		label: "In Office",
		color: "green",
		bgClass: "bg-green-100 dark:bg-green-900/30",
		textClass: "text-green-700 dark:text-green-400",
		dotClass: "bg-green-500",
	},
	remote: {
		label: "Remote",
		color: "blue",
		bgClass: "bg-blue-100 dark:bg-blue-900/30",
		textClass: "text-blue-700 dark:text-blue-400",
		dotClass: "bg-blue-500",
	},
	ooo: {
		label: "OOO",
		color: "orange",
		bgClass: "bg-orange-100 dark:bg-orange-900/30",
		textClass: "text-orange-700 dark:text-orange-400",
		dotClass: "bg-orange-500",
	},
	na: {
		label: "N/A",
		color: "gray",
		bgClass: "bg-gray-100 dark:bg-gray-800/50",
		textClass: "text-gray-500 dark:text-gray-400",
		dotClass: "bg-gray-400",
	},
	disabled: {
		label: "Disabled",
		color: "slate",
		bgClass: "bg-slate-100 dark:bg-slate-800/50",
		textClass: "text-slate-400 dark:text-slate-500",
		dotClass: "bg-slate-300",
	},
} as const;

/**
 * Weekday names for status defaults
 */
export const WEEKDAYS = [
	"sunday",
	"monday",
	"tuesday",
	"wednesday",
	"thursday",
	"friday",
	"saturday",
] as const;
export type Weekday = (typeof WEEKDAYS)[number];

/**
 * Get weekday name from date
 *
 * IMPORTANT: When passed a string like "2026-02-02", this parses it as a LOCAL date,
 * not UTC. This prevents off-by-one errors where UTC midnight is still the previous
 * day in negative UTC offset timezones (e.g., US timezones).
 */
export function getWeekdayFromDate(date: Date | string): Weekday {
	let d: Date;
	if (typeof date === "string") {
		// Parse YYYY-MM-DD as local date, not UTC
		// new Date("2026-02-02") parses as UTC midnight, which is wrong for local timezone use
		const [year, month, day] = date.split("-").map(Number);
		d = new Date(year, month - 1, day);
	} else {
		d = date;
	}
	return WEEKDAYS[d.getDay()];
}

/**
 * Generate StatusDefaults from a site's weekly schedule.
 * Days where the site is closed become "disabled"; open days are left undefined (no default).
 */
export function generateStatusDefaultsFromSchedule(schedule: WeeklySchedule): StatusDefaults {
	const days = [
		"sunday",
		"monday",
		"tuesday",
		"wednesday",
		"thursday",
		"friday",
		"saturday",
	] as const;
	const defaults: StatusDefaults = {};
	for (const day of days) {
		if (!schedule[day].isOpen) {
			defaults[day] = "disabled";
		}
	}
	return defaults;
}
