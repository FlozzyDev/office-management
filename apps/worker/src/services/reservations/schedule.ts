import {
	type BookingPolicyFields,
	DAY_NAMES,
	type DayName,
	type Space,
	type SpaceType,
	type WorkingHoursConfig,
} from "@app/core-domain";
import { parseDateTimeInTimezone } from "@app/map-core";
import type { Db } from "../../db";
import { dayBoundsIn } from "../../lib/time";
import { placeRepository } from "../../repos/places";
import { spaceTypeRepository } from "../../repos/space-types";
import { resolveBookingPolicy } from "../policy";

export type Policy = Required<BookingPolicyFields>;

/** What every booking rule needs to know about a space, read once. */
export interface SpaceContext {
	space: Space;
	spaceType: SpaceType | null;
	spaceName: string;
	timezone: string;
	policy: Policy;
	hours: WorkingHoursConfig;
}

export async function loadSpaceContext(db: Db, space: Space): Promise<SpaceContext> {
	const [spaceType, timezone, policy, { config }] = await Promise.all([
		spaceTypeRepository.getById(db, space.space_type_id),
		placeRepository.getTimezone(db, space.place_id),
		resolveBookingPolicy(db, space._id),
		placeRepository.getEffectiveWorkingHours(db, space.place_id),
	]);
	return {
		space,
		spaceType,
		spaceName: space.name ?? space.label,
		timezone,
		policy,
		hours: config,
	};
}

export function weekday(date: string): DayName {
	return DAY_NAMES[new Date(`${date}T00:00:00Z`).getUTCDay()] as DayName;
}

/** Opening hours on a date, or null when the office is closed that day. */
export function hoursOn(
	config: WorkingHoursConfig,
	date: string,
): { start?: string; end?: string } | null {
	const exception = config.exceptions?.find((e) => e.date === date);
	if (exception?.type === "closed") return null;
	if (exception?.type === "modified") return { start: exception.start, end: exception.end };
	if (!config.schedule) return {};
	const day = config.schedule[weekday(date)];
	return day?.isOpen ? { start: day.start, end: day.end } : null;
}

export const DEFAULT_DAY_START = "08:00";

/** When an all-day booking starts: the office's opening time that day, local. */
export function allDayStart(config: WorkingHoursConfig, timezone: string, date: string): Date {
	const start = hoursOn(config, date)?.start ?? DEFAULT_DAY_START;
	return parseDateTimeInTimezone(date, start, timezone);
}

interface Timing {
	is_all_day: boolean;
	date: string;
	start_datetime?: Date;
	end_datetime?: Date;
}

export function bookingStart(r: Timing, ctx: Pick<SpaceContext, "hours" | "timezone">): Date {
	if (!r.is_all_day && r.start_datetime) return r.start_datetime;
	return allDayStart(ctx.hours, ctx.timezone, r.date);
}

/** A timed booking ends at its end time; an all-day one at local midnight. */
export function bookingEnd(r: Timing, timezone: string): Date {
	if (!r.is_all_day && r.end_datetime) return r.end_datetime;
	return dayBoundsIn(timezone, r.date).end;
}

/** Wall time "HH:mm[:ss[.sss]]" on a date in the place's timezone; a trailing Z means UTC. */
export function wallTime(date: string, time: string, timezone: string): Date {
	if (time.endsWith("Z")) return new Date(`${date}T${time}`);
	return parseDateTimeInTimezone(date, time.slice(0, 5), timezone);
}
