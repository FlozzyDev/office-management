import { DAY_NAMES, type User, type WorkingHoursConfig } from "@app/core-domain";
import { addDays } from "../../lib/time";
import { fail } from "./errors";
import { type Policy, hoursOn, weekday } from "./schedule";

export function displayName(user: Pick<User, "name" | "firstName" | "lastName" | "email">): string {
	if (user.firstName && user.lastName) return `${user.firstName} ${user.lastName}`;
	return user.firstName || user.lastName || user.name || user.email.split("@")[0] || user.email;
}

function personName(user: Pick<User, "firstName" | "lastName" | "email">): string {
	return user.firstName ? `${user.firstName} ${user.lastName ?? ""}`.trim() : user.email;
}

export function validateOrganizerIsActive(organizer: User): void {
	if (organizer.status === "active") return;
	fail(
		"ORGANIZER_NOT_ACTIVE",
		`Reservations can't be made on behalf of ${personName(organizer)} (account is ${organizer.status})`,
		{ user_status: organizer.status },
	);
}

export function validateBookingMode(isAllDay: boolean, policy: Policy, spaceName: string): void {
	const mode = policy.allowed_booking_modes;
	if (isAllDay && mode === "timed_only") {
		fail(
			"INVALID_BOOKING_MODE",
			`'${spaceName}' only allows timed reservations (not all-day bookings)`,
			{ space_name: spaceName, field: "is_all_day", value: isAllDay },
		);
	}
	if (!isAllDay && mode === "all_day_only") {
		fail(
			"INVALID_BOOKING_MODE",
			`'${spaceName}' only allows all-day reservations (not timed bookings)`,
			{ space_name: spaceName, field: "is_all_day", value: isAllDay },
		);
	}
}

export function validateDuration(
	start: Date | undefined,
	end: Date | undefined,
	policy: Policy,
	spaceName: string,
): void {
	if (!start || !end) return;
	const minutes = (end.getTime() - start.getTime()) / 60_000;
	if (minutes <= 0) {
		fail("INVALID_INPUT", "The end time must be after the start time", {
			field: "end_datetime",
		});
	}
	const detail = (limit: number) => ({
		space_name: spaceName,
		field: "duration",
		value: minutes,
		limit,
		current: minutes,
	});
	if (policy.min_duration_minutes && minutes < policy.min_duration_minutes) {
		fail(
			"DURATION_TOO_SHORT",
			`'${spaceName}' requires a minimum booking of ${policy.min_duration_minutes} minutes (you requested ${Math.round(minutes)} minutes)`,
			detail(policy.min_duration_minutes),
		);
	}
	if (policy.max_duration_minutes && minutes > policy.max_duration_minutes) {
		fail(
			"DURATION_TOO_LONG",
			`'${spaceName}' has a maximum booking of ${policy.max_duration_minutes} minutes (you requested ${Math.round(minutes)} minutes)`,
			detail(policy.max_duration_minutes),
		);
	}
}

function daysBetween(from: string, to: string): number {
	return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}

/**
 * The booking window counts calendar days in the place's timezone: with a
 * window of N days, today and the next N days can be booked.
 */
export function validateBookingWindow(
	dates: string[],
	policy: Policy,
	spaceName: string,
	today: string,
): void {
	if (!policy.booking_window_enabled) return;
	const last = addDays(today, policy.booking_window_days);
	const outside = dates.filter((d) => d > last);
	if (outside.length === 0) return;
	const days = policy.booking_window_days;
	if (dates.length > 1) {
		fail(
			"TOO_FAR_IN_ADVANCE",
			days === 0
				? `${outside.length} date(s) are beyond same-day booking restriction`
				: `${outside.length} date(s) exceed the ${days}-day booking window`,
			{ space_name: spaceName, limit: days },
		);
	}
	const ahead = daysBetween(today, outside[0] as string);
	fail(
		"TOO_FAR_IN_ADVANCE",
		days === 0
			? `'${spaceName}' only allows same-day bookings`
			: `'${spaceName}' can only be booked ${days} day${days !== 1 ? "s" : ""} in advance (you're trying to book ${ahead} day${ahead !== 1 ? "s" : ""} ahead)`,
		{ space_name: spaceName, limit: days, current: ahead },
	);
}

/** No bookings for a date that is already over where the space is. */
export function validateNotPast(date: string, today: string): void {
	if (date >= today) return;
	fail("INVALID_DATE", "Reservations can't be made for a date in the past", {
		field: "date",
		value: date,
	});
}

const DAY_LABELS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];

export function validateSiteWorkingDays(config: WorkingHoursConfig, date: string): void {
	if (!config.schedule) return;
	if (hoursOn(config, date)) return;
	const exception = config.exceptions?.find((e) => e.date === date);
	if (exception?.type === "closed") {
		fail("SITE_CLOSED", `Office is closed: ${exception.description}`, {
			field: "date",
			value: exception.description,
			space_name: "Office",
		});
	}
	const label = DAY_LABELS[DAY_NAMES.indexOf(weekday(date))] as string;
	const openDays = DAY_NAMES.filter((d) => config.schedule?.[d]?.isOpen)
		.map((d) => DAY_LABELS[DAY_NAMES.indexOf(d)])
		.join(", ");
	fail("SITE_CLOSED", `Office is closed on ${label}s. Open days: ${openDays}`, {
		field: "date",
		value: label,
		space_name: "Office",
	});
}

/**
 * The organizer's daily allowance for a space type: absent is unlimited,
 * 0 forbids the type, N caps live bookings per day.
 */
export function allowanceFor(user: User, spaceTypeId: string): number | undefined {
	return user.booking_allowances?.[spaceTypeId];
}

export function refuseNotAllowed(spaceTypeName: string): never {
	fail(
		"BOOKING_NOT_ALLOWED",
		`You're not able to book ${spaceTypeName}s. Ask an admin if you think this is a mistake.`,
		{ space_type_name: spaceTypeName, limit: 0 },
	);
}

export function refuseOverAllowance(
	spaceTypeName: string,
	date: string,
	current: number,
	limit: number,
): never {
	fail(
		"DAILY_RESERVATION_LIMIT",
		`You already have ${current} ${spaceTypeName} reservation${current > 1 ? "s" : ""} on ${date} (your limit is ${limit} per day). Cancel one to book another.`,
		{ space_type_name: spaceTypeName, current, limit },
	);
}
