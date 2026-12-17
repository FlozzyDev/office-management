import {
	type ResolvedStatus,
	type StatusDefaults,
	type UserDailyStatus,
	WEEKDAYS,
	type Weekday,
} from "@app/core-domain";
import type { Db } from "../db";
import { workspaceBookingDates } from "../repos/reservations-hooks-people";
import { userDailyStatusRepository } from "../repos/user-daily-status";
import { addDays } from "../lib/time";

const DATE = /^\d{4}-\d{2}-\d{2}$/;

export function isDate(value: string): boolean {
	if (!DATE.test(value)) return false;
	// Rejects dates such as 2026-02-31.
	return addDays(value, 0) === value;
}

/** Every date from start to end, both included. */
export function enumerateDates(start: string, end: string): string[] {
	const dates: string[] = [];
	for (let d = start; d <= end; d = addDays(d, 1)) dates.push(d);
	return dates;
}

export function weekdayOf(date: string): Weekday {
	const [y, m, d] = date.split("-").map(Number) as [number, number, number];
	return WEEKDAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()] as Weekday;
}

/**
 * A day's status, in priority order: a weekday marked disabled, a status the
 * user set, a desk booking, the weekday default, then "na".
 */
export function resolveOne(
	date: string,
	record: UserDailyStatus | undefined,
	hasBooking: boolean,
	defaults: StatusDefaults | undefined,
): ResolvedStatus {
	const weekdayDefault = defaults?.[weekdayOf(date)];
	if (weekdayDefault === "disabled")
		return { date, status: "disabled", source: "default", canEdit: false };
	if (record)
		return {
			date,
			status: record.status,
			source: record.source,
			canEdit: record.source === "manual",
		};
	if (hasBooking) return { date, status: "in_office", source: "auto", canEdit: true };
	if (weekdayDefault) return { date, status: weekdayDefault, source: "default", canEdit: true };
	return { date, status: "na", source: "auto", canEdit: true };
}

interface StatusUser {
	_id: string;
	statusDefaults?: StatusDefaults;
}

export async function resolveStatusForUsers(
	db: Db,
	users: StatusUser[],
	dates: string[],
): Promise<Map<string, ResolvedStatus[]>> {
	const results = new Map<string, ResolvedStatus[]>();
	if (users.length === 0 || dates.length === 0) {
		for (const user of users) results.set(user._id, []);
		return results;
	}
	const sorted = [...dates].sort();
	const start = sorted[0] as string;
	const end = sorted[sorted.length - 1] as string;
	const userIds = users.map((u) => u._id);

	const [records, bookings] = await Promise.all([
		userDailyStatusRepository.getByUsersAndDateRange(db, userIds, start, end),
		workspaceBookingDates(db, userIds, start, end),
	]);
	const recordsByUser = new Map<string, Map<string, UserDailyStatus>>();
	for (const record of records) {
		const byDate = recordsByUser.get(record.userId) ?? new Map<string, UserDailyStatus>();
		byDate.set(record.date, record);
		recordsByUser.set(record.userId, byDate);
	}

	for (const user of users) {
		const byDate = recordsByUser.get(user._id);
		const booked = bookings.get(user._id);
		results.set(
			user._id,
			dates.map((date) =>
				resolveOne(date, byDate?.get(date), booked?.has(date) ?? false, user.statusDefaults),
			),
		);
	}
	return results;
}

export async function resolveStatusBatch(
	db: Db,
	user: StatusUser,
	dates: string[],
): Promise<ResolvedStatus[]> {
	return (await resolveStatusForUsers(db, [user], dates)).get(user._id) ?? [];
}

export async function resolveStatus(
	db: Db,
	user: StatusUser,
	date: string,
): Promise<ResolvedStatus> {
	const [resolved] = await resolveStatusBatch(db, user, [date]);
	return resolved as ResolvedStatus;
}
