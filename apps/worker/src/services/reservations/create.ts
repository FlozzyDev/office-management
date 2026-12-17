import type {
	Attendee,
	ConferenceData,
	Reservation,
	ShowAs,
	User,
	Visibility,
} from "@app/core-domain";
import type { Actor } from "../../auth/middleware";
import { hasPermission } from "../../auth/middleware";
import { newId } from "../../db/ids";
import { type AttendeeInsert, type ReservationInsert, floorRoom } from "../../do/floor-room";
import { addDays, todayIn } from "../../lib/time";
import { attendeeRows, reservationRepository } from "../../repos/reservations";
import type { BookingWindow } from "../../repos/reservations/capacity";
import { userRepository } from "../../repos/users";
import { emitReservationConfirmed } from "../notify";
import { refuseUnlessBooked } from "./conflict";
import { type Deps, isCalendarLinked, notifyLater, pushToCalendar } from "./effects";
import { fail } from "./errors";
import { type SpaceContext, bookingStart, loadSpaceContext, wallTime } from "./schedule";
import { cleanAttendees, loadBookableSpace, requireAccess } from "./shared";
import {
	allowanceFor,
	displayName,
	refuseNotAllowed,
	refuseOverAllowance,
	validateBookingMode,
	validateBookingWindow,
	validateDuration,
	validateNotPast,
	validateOrganizerIsActive,
	validateSiteWorkingDays,
} from "./validation";

export interface CreateInput {
	space_id: string;
	organizer_user_id?: string;
	title?: string;
	description?: string;
	is_all_day: boolean;
	date: string;
	start_datetime?: string;
	end_datetime?: string;
	show_as?: ShowAs;
	visibility?: Visibility;
	attendees?: Attendee[];
	conference_data?: ConferenceData;
}

export interface MultiDayInput {
	space_id: string;
	organizer_user_id?: string;
	title?: string;
	description?: string;
	is_all_day: boolean;
	dates: string[];
	start_time?: string;
	end_time?: string;
	attendees?: { email: string; display_name?: string; response_status?: string }[];
}

export const MAX_DAYS_PER_REQUEST = 62;

async function resolveOrganizer(deps: Deps, actor: Actor, organizerUserId?: string) {
	const id = organizerUserId ?? actor.user.id;
	const delegate = id !== actor.user.id;
	if (delegate && !hasPermission(actor, "book_for_others")) {
		fail(
			"DELEGATE_PERMISSION_DENIED",
			"You don't have the 'Book for Others' permission required to make reservations on behalf of other users",
			{ required_permission: "book_for_others", user_id: actor.user.id },
		);
	}
	const organizer = await userRepository.getById(deps.db, id);
	if (!organizer) {
		fail(
			"USER_NOT_FOUND",
			delegate
				? `Cannot book for user '${id}' - user not found`
				: "Your user account was not found",
			{ user_id: id },
		);
	}
	validateOrganizerIsActive(organizer);
	return { organizer, delegate };
}

interface Day {
	date: string;
	start?: Date;
	end?: Date;
}

function checkInFields(ctx: SpaceContext, day: Day, isAllDay: boolean) {
	const { policy } = ctx;
	const required = policy.check_in_required;
	let autoReleaseAt: Date | null = null;
	if (required && policy.auto_release_enabled && policy.auto_release_minutes) {
		const start = bookingStart(
			{ is_all_day: isAllDay, date: day.date, start_datetime: day.start },
			ctx,
		);
		autoReleaseAt = new Date(start.getTime() + policy.auto_release_minutes * 60_000);
	}
	return {
		checkInRequired: required,
		checkInStatus: required ? "pending" : "not_required",
		autoReleaseAt,
	};
}

/** The quota the floor enforces for this person and type, if they have one. */
function quotaFor(organizer: User, spaceTypeId: string) {
	const limit = allowanceFor(organizer, spaceTypeId);
	return limit === undefined ? undefined : { userId: organizer._id, spaceTypeId, limit };
}

async function checkAllowance(
	deps: Deps,
	organizer: User,
	ctx: SpaceContext,
	dates: string[],
): Promise<void> {
	const typeId = ctx.space.space_type_id;
	const limit = allowanceFor(organizer, typeId);
	if (limit === undefined) return;
	const typeName = ctx.spaceType?.name ?? "space";
	if (limit <= 0) refuseNotAllowed(typeName);
	for (const date of dates) {
		const count = await reservationRepository.countForAllowance(
			deps.db,
			organizer._id,
			typeId,
			date,
		);
		if (count >= limit) refuseOverAllowance(typeName, date, count, limit);
	}
}

function requireSpaceType(ctx: SpaceContext): void {
	if (ctx.spaceType) return;
	fail("SPACE_TYPE_NOT_FOUND", `Space type configuration not found for '${ctx.spaceName}'`, {
		space_name: ctx.spaceName,
		field: "space_type_id",
		value: ctx.space.space_type_id,
	});
}

interface BookArgs {
	ctx: SpaceContext;
	actor: Actor;
	organizer: User;
	days: Day[];
	isAllDay: boolean;
	title?: string;
	description?: string;
	attendees?: Attendee[];
	extra?: Partial<ReservationInsert>;
	multiDay: boolean;
}

async function book(deps: Deps, args: BookArgs): Promise<Reservation[]> {
	const { ctx, organizer, days, isAllDay } = args;
	const linked = isCalendarLinked(ctx.space);
	const name = displayName(organizer);
	const attendees = cleanAttendees(args.attendees, {
		user_id: organizer._id,
		email: organizer.email,
	});
	const rows: ReservationInsert[] = [];
	const attendeeInserts: AttendeeInsert[] = [];
	for (const day of days) {
		const id = newId();
		rows.push({
			id,
			icalUid: `${crypto.randomUUID()}@office`,
			spaceId: ctx.space._id,
			spaceTypeId: ctx.space.space_type_id,
			placeId: ctx.space.place_id,
			createdBy: args.actor.user.id,
			title: args.title || `${name}'s Reservation`,
			description: args.description ?? null,
			isAllDay,
			date: day.date,
			startDatetime: isAllDay ? null : (day.start ?? null),
			endDatetime: isAllDay ? null : (day.end ?? null),
			status: "confirmed",
			organizerUserId: organizer._id,
			organizerEmail: organizer.email,
			organizerDisplayName: name,
			...checkInFields(ctx, day, isAllDay),
			source: "app",
			syncStatus: linked ? "pending" : "not_linked",
			...args.extra,
		});
		attendeeInserts.push(...attendeeRows(id, attendees));
	}
	const windows: BookingWindow[] = days.map((day) => ({
		date: day.date,
		isAllDay,
		startDatetime: isAllDay ? undefined : day.start,
		endDatetime: isAllDay ? undefined : day.end,
	}));
	const result = await floorRoom(deps.env, ctx.space.place_id).book({
		spaceId: ctx.space._id,
		windows,
		organizerUserId: organizer._id,
		quota: quotaFor(organizer, ctx.space.space_type_id),
		write: { kind: "insert", reservations: rows, attendees: attendeeInserts },
	});
	refuseUnlessBooked(result, {
		spaceName: ctx.spaceName,
		timezone: ctx.timezone,
		spaceTypeName: ctx.spaceType?.name ?? "space",
		multiDay: args.multiDay,
	});
	if (linked) await pushToCalendar(deps.env, result.ids, "create");
	const created = await reservationRepository.getByIds(deps.db, result.ids);
	created.sort((a, b) => a.date.localeCompare(b.date));
	for (const reservation of created) {
		notifyLater(deps, (n) => emitReservationConfirmed(n, reservation));
	}
	return created;
}

function parseInstant(value: string | undefined, field: string): Date | undefined {
	if (value === undefined) return undefined;
	const date = new Date(value);
	if (Number.isNaN(date.getTime()))
		fail("INVALID_INPUT", `${field} must be an ISO datetime`, { field });
	return date;
}

export async function createReservation(
	deps: Deps,
	actor: Actor,
	input: CreateInput,
	now: Date = new Date(),
): Promise<Reservation> {
	const { organizer, delegate } = await resolveOrganizer(deps, actor, input.organizer_user_id);
	const space = await loadBookableSpace(deps.db, input.space_id);
	const ctx = await loadSpaceContext(deps.db, space);
	requireSpaceType(ctx);

	const start = input.is_all_day ? undefined : parseInstant(input.start_datetime, "start_datetime");
	const end = input.is_all_day ? undefined : parseInstant(input.end_datetime, "end_datetime");
	if (!input.is_all_day && (!start || !end)) {
		fail("INVALID_INPUT", "Timed reservations require start_datetime and end_datetime", {
			field: "start_datetime/end_datetime",
		});
	}
	// A timed booking belongs to the local date it starts on.
	const date = start ? todayIn(ctx.timezone, start) : input.date;

	await requireAccess(deps.db, organizer, space, [date], { delegate });
	validateBookingMode(input.is_all_day, ctx.policy, ctx.spaceName);
	if (!input.is_all_day) validateDuration(start, end, ctx.policy, ctx.spaceName);
	const today = todayIn(ctx.timezone, now);
	validateNotPast(date, today);
	validateBookingWindow([date], ctx.policy, ctx.spaceName, today);
	validateSiteWorkingDays(ctx.hours, date);
	await checkAllowance(deps, organizer, ctx, [date]);

	const [created] = await book(deps, {
		ctx,
		actor,
		organizer,
		days: [{ date, start, end }],
		isAllDay: input.is_all_day,
		title: input.title,
		description: input.description,
		attendees: input.attendees,
		extra: {
			showAs: input.show_as ?? "busy",
			visibility: input.visibility ?? "default",
			conferenceData: input.conference_data ?? null,
		},
		multiDay: false,
	});
	return created as Reservation;
}

export async function createMultiDayReservation(
	deps: Deps,
	actor: Actor,
	input: MultiDayInput,
	now: Date = new Date(),
): Promise<Reservation[]> {
	const dates = [...new Set(input.dates)].sort();
	if (dates.length === 0) {
		fail("INVALID_INPUT", "At least one date must be provided", {
			field: "dates",
			value: input.dates,
		});
	}
	if (dates.length > MAX_DAYS_PER_REQUEST) {
		fail("INVALID_INPUT", `At most ${MAX_DAYS_PER_REQUEST} dates can be booked at once`, {
			field: "dates",
		});
	}
	if (!input.is_all_day && (!input.start_time || !input.end_time)) {
		fail("INVALID_INPUT", "Timed reservations require start_time and end_time", {
			field: "start_time/end_time",
		});
	}

	const space = await loadBookableSpace(deps.db, input.space_id);
	const { organizer, delegate } = await resolveOrganizer(deps, actor, input.organizer_user_id);
	const ctx = await loadSpaceContext(deps.db, space);
	requireSpaceType(ctx);
	validateBookingMode(input.is_all_day, ctx.policy, ctx.spaceName);

	// The times are wall-clock times at the space, the same on every date.
	const days: Day[] = dates.map((date) => {
		if (input.is_all_day) return { date };
		const start = wallTime(date, input.start_time as string, ctx.timezone);
		let end = wallTime(date, input.end_time as string, ctx.timezone);
		if (end <= start) end = wallTime(addDays(date, 1), input.end_time as string, ctx.timezone);
		return { date, start, end };
	});

	const today = todayIn(ctx.timezone, now);
	for (const day of days) {
		validateNotPast(day.date, today);
		validateSiteWorkingDays(ctx.hours, day.date);
	}
	await requireAccess(deps.db, organizer, space, dates, { delegate });
	if (!input.is_all_day) validateDuration(days[0]?.start, days[0]?.end, ctx.policy, ctx.spaceName);
	validateBookingWindow(dates, ctx.policy, ctx.spaceName, today);
	await checkAllowance(deps, organizer, ctx, dates);

	return book(deps, {
		ctx,
		actor,
		organizer,
		days,
		isAllDay: input.is_all_day,
		title: input.title,
		description: input.description,
		attendees: input.attendees?.map((a) => ({
			email: a.email,
			display_name: a.display_name,
			response_status: (["needs_action", "declined", "tentative", "accepted"].includes(
				a.response_status ?? "",
			)
				? a.response_status
				: "needs_action") as Attendee["response_status"],
		})),
		multiDay: true,
	});
}
