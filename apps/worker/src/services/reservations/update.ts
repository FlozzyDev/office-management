import type { Attendee, ConferenceData, Reservation, ShowAs, Visibility } from "@app/core-domain";
import { type Actor, hasPermission } from "../../auth/middleware";
import type { reservations } from "../../db/schema";
import { type BookRequest, floorRoom } from "../../do/floor-room";
import { forbidden } from "../../lib/errors";
import { formatDate, formatTime, todayIn } from "../../lib/time";
import { attendeeRows, reservationRepository } from "../../repos/reservations";
import { spaceRepository } from "../../repos/spaces";
import { userRepository } from "../../repos/users";
import { emitReservationReassigned, emitReservationUpdated } from "../notify";
import { refuseUnlessBooked } from "./conflict";
import {
	type CalendarAction,
	type Deps,
	isCalendarLinked,
	notifyLater,
	pushToCalendar,
} from "./effects";
import { fail } from "./errors";
import { type SpaceContext, bookingEnd, bookingStart, loadSpaceContext } from "./schedule";
import {
	canManage,
	cleanAttendees,
	isOwn,
	loadBookableSpace,
	loadReservation,
	requireAccess,
} from "./shared";
import {
	allowanceFor,
	displayName,
	refuseNotAllowed,
	validateBookingMode,
	validateBookingWindow,
	validateDuration,
	validateNotPast,
	validateOrganizerIsActive,
	validateSiteWorkingDays,
} from "./validation";

export interface UpdateInput {
	space_id?: string;
	title?: string;
	description?: string;
	is_all_day?: boolean;
	date?: string;
	start_datetime?: string;
	end_datetime?: string;
	show_as?: ShowAs;
	visibility?: Visibility;
	attendees?: Attendee[];
	conference_data?: ConferenceData | null;
}

type ReservationSet = Partial<typeof reservations.$inferInsert>;

/** What Google needs to hear when a booking moves between spaces. */
export function calendarActionForMove(
	fromLinked: boolean,
	toLinked: boolean,
): CalendarAction | null {
	if (toLinked) return fromLinked ? "update" : "create";
	return fromLinked ? "delete" : null;
}

async function currentSpaceLinked(deps: Deps, spaceId: string): Promise<boolean> {
	return isCalendarLinked(await spaceRepository.getById(deps.db, spaceId));
}

function timeAgo(instant: Date, now: Date): string {
	const minutes = Math.floor((now.getTime() - instant.getTime()) / 60_000);
	if (minutes < 60) return `${minutes} minute${minutes !== 1 ? "s" : ""} ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours} hour${hours !== 1 ? "s" : ""} ago`;
	const days = Math.floor(hours / 24);
	return `${days} day${days !== 1 ? "s" : ""} ago`;
}

export function rejectIfEnded(existing: Reservation, timezone: string, now: Date): void {
	const end = bookingEnd(existing, timezone);
	if (end >= now) return;
	const ago = timeAgo(end, now);
	fail(
		"CANNOT_EDIT_PAST",
		`Cannot edit a reservation that ended ${ago} (${formatDate(todayIn(timezone, end))} ${formatTime(end, timezone)})`,
		{ reservation_end: end.toISOString(), time_ago: ago },
	);
}

function checkInFieldsFor(ctx: SpaceContext, next: Reservation): ReservationSet {
	if (next.check_in_status !== "pending" && next.check_in_status !== "not_required") return {};
	const { policy } = ctx;
	const required = policy.check_in_required;
	let autoReleaseAt: Date | null = null;
	if (required && policy.auto_release_enabled && policy.auto_release_minutes) {
		autoReleaseAt = new Date(
			bookingStart(next, ctx).getTime() + policy.auto_release_minutes * 60_000,
		);
	}
	return {
		checkInRequired: required,
		checkInStatus: required ? "pending" : "not_required",
		autoReleaseAt,
	};
}

export async function updateReservation(
	deps: Deps,
	actor: Actor,
	id: string,
	input: UpdateInput,
	now: Date = new Date(),
): Promise<Reservation> {
	const existing = await loadReservation(deps.db, id);
	const manager = canManage(actor);
	if (!isOwn(actor, existing) && !manager) {
		fail(
			"EDIT_PERMISSION_DENIED",
			`Only the organizer (${existing.organizer.display_name || existing.organizer.email}) or the creator can edit this reservation`,
			{ organizer_email: existing.organizer.email, user_id: actor.user.id },
		);
	}
	if (existing.status === "cancelled") {
		fail(
			"CANNOT_EDIT_CANCELLED",
			"Cannot edit a cancelled reservation. Create a new reservation instead.",
			{
				field: "status",
				value: "cancelled",
			},
		);
	}

	const changingSpace = input.space_id !== undefined && input.space_id !== existing.space_id;
	const changingTime =
		input.date !== undefined ||
		input.start_datetime !== undefined ||
		input.end_datetime !== undefined ||
		(input.is_all_day !== undefined && input.is_all_day !== existing.is_all_day);

	const fromSpace = await spaceRepository.getById(deps.db, existing.space_id);
	const fromCtx = fromSpace ? await loadSpaceContext(deps.db, fromSpace) : null;
	const fromTimezone = fromCtx?.timezone ?? "UTC";
	rejectIfEnded(existing, fromTimezone, now);

	const attendees = cleanAttendees(input.attendees, existing.organizer);
	const details: ReservationSet = {};
	if (input.title !== undefined) details.title = input.title;
	if (input.description !== undefined) details.description = input.description;
	if (input.show_as !== undefined) details.showAs = input.show_as;
	if (input.visibility !== undefined) details.visibility = input.visibility;
	if (input.conference_data !== undefined) details.conferenceData = input.conference_data;

	const fromLinked = isCalendarLinked(fromSpace);

	if (!changingSpace && !changingTime) {
		if (fromLinked) details.syncStatus = "pending";
		const updated = await reservationRepository.updateDetails(deps.db, id, details, attendees);
		if (!updated) {
			fail("CANNOT_EDIT_CANCELLED", "This reservation was cancelled while you were editing it.", {
				field: "status",
				value: "cancelled",
			});
		}
		if (fromLinked) await pushToCalendar(deps.env, [id], "update");
		notifyLater(deps, (n) => emitReservationUpdated(n, updated, existing));
		return updated;
	}

	if (!manager && !hasPermission(actor, "book_spaces")) throw forbidden();

	const space = changingSpace
		? await loadBookableSpace(deps.db, input.space_id as string)
		: await loadBookableSpace(deps.db, existing.space_id);
	const ctx = changingSpace || !fromCtx ? await loadSpaceContext(deps.db, space) : fromCtx;
	const isAllDay = input.is_all_day ?? existing.is_all_day;
	const start = isAllDay
		? undefined
		: input.start_datetime !== undefined
			? new Date(input.start_datetime)
			: existing.start_datetime;
	const end = isAllDay
		? undefined
		: input.end_datetime !== undefined
			? new Date(input.end_datetime)
			: existing.end_datetime;
	if (
		!isAllDay &&
		(!start || !end || Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()))
	) {
		fail("INVALID_INPUT", "Timed reservations require start_datetime and end_datetime", {
			field: "start_datetime/end_datetime",
		});
	}
	const date = start ? todayIn(ctx.timezone, start) : (input.date ?? existing.date);

	const organizer = await userRepository.getById(deps.db, existing.organizer.user_id);
	if (changingSpace && organizer) {
		await requireAccess(deps.db, organizer, space, [date], {
			delegate: organizer._id !== actor.user.id,
		});
	}
	validateBookingMode(isAllDay, ctx.policy, ctx.spaceName);
	if (!isAllDay) validateDuration(start, end, ctx.policy, ctx.spaceName);
	const today = todayIn(ctx.timezone, now);
	validateNotPast(date, today);
	validateBookingWindow([date], ctx.policy, ctx.spaceName, today);
	validateSiteWorkingDays(ctx.hours, date);

	const typeName = ctx.spaceType?.name ?? "space";
	const limit = organizer ? allowanceFor(organizer, space.space_type_id) : undefined;
	if (limit !== undefined && limit <= 0) refuseNotAllowed(typeName);

	const next: Reservation = {
		...existing,
		space_id: space._id,
		is_all_day: isAllDay,
		date,
		start_datetime: start,
		end_datetime: end,
	};
	const toLinked = isCalendarLinked(space);
	const action = calendarActionForMove(fromLinked, toLinked);
	const set: ReservationSet = {
		...details,
		spaceId: space._id,
		spaceTypeId: space.space_type_id,
		placeId: space.place_id,
		isAllDay,
		date,
		startDatetime: start ?? null,
		endDatetime: end ?? null,
		reminderSentAt: null,
		...checkInFieldsFor(ctx, next),
		syncStatus: toLinked || fromLinked ? "pending" : "not_linked",
	};

	const request: BookRequest = {
		spaceId: space._id,
		windows: [{ date, isAllDay, startDatetime: start, endDatetime: end }],
		organizerUserId: existing.organizer.user_id,
		excludeReservationId: id,
		quota:
			limit === undefined
				? undefined
				: { userId: existing.organizer.user_id, spaceTypeId: space.space_type_id, limit },
		write: {
			kind: "update",
			reservationId: id,
			set,
			attendees: attendees ? attendeeRows(id, attendees) : undefined,
		},
	};
	const result = await floorRoom(deps.env, space.place_id).book(request);
	refuseUnlessBooked(result, {
		spaceName: ctx.spaceName,
		timezone: ctx.timezone,
		spaceTypeName: typeName,
	});
	if (action) await pushToCalendar(deps.env, [id], action);
	const updated = await loadReservation(deps.db, id);
	notifyLater(deps, (n) => emitReservationUpdated(n, updated, existing));
	return updated;
}

export interface ValidationWarning {
	code: string;
	message: string;
}

export async function validateUserReassignment(
	deps: Deps,
	reservationId: string,
	newUserId: string,
): Promise<{ valid: boolean; warnings: ValidationWarning[] }> {
	const { db } = deps;
	const reservation = await reservationRepository.getById(db, reservationId);
	if (!reservation) {
		return { valid: false, warnings: [{ code: "not_found", message: "Reservation not found" }] };
	}
	const space = await spaceRepository.getById(db, reservation.space_id);
	if (!space) {
		return { valid: false, warnings: [{ code: "space_not_found", message: "Space not found" }] };
	}
	const user = await userRepository.getById(db, newUserId);
	if (!user) {
		return { valid: false, warnings: [{ code: "user_not_found", message: "User not found" }] };
	}
	try {
		validateOrganizerIsActive(user);
	} catch (err) {
		return {
			valid: false,
			warnings: [{ code: "organizer_not_active", message: (err as Error).message }],
		};
	}

	const warnings: ValidationWarning[] = [];
	const name = user.name || user.firstName || user.email;
	try {
		await requireAccess(db, user, space, [reservation.date], { delegate: true });
	} catch (err) {
		let message = (err as Error).message;
		if (space.space_owner?.user_id && space.space_owner.user_id !== user._id) {
			const owner = await userRepository.getById(db, space.space_owner.user_id);
			const ownerName = owner?.name || owner?.firstName || owner?.email || "another user";
			message = `This desk is assigned to ${ownerName}. ${name} is not the owner.`;
		}
		warnings.push({ code: "no_space_access", message });
	}

	const ctx = await loadSpaceContext(db, space);
	const typeName = ctx.spaceType?.name || "this space type";
	const allowance = allowanceFor(user, reservation.space_type_id);
	if (allowance !== undefined) {
		if (allowance <= 0) {
			warnings.push({
				code: "booking_not_allowed",
				message: `${name} is not able to book ${typeName}s`,
			});
		} else {
			const count = await reservationRepository.countForAllowance(
				db,
				user._id,
				reservation.space_type_id,
				reservation.date,
				reservation._id,
			);
			if (count >= allowance) {
				warnings.push({
					code: "daily_quota_exceeded",
					message: `${name} already has ${count} ${typeName} reservation${count > 1 ? "s" : ""} on this day (their limit is ${allowance} per day)`,
				});
			}
		}
	}
	return { valid: warnings.length === 0, warnings };
}

export type ReassignUserResult =
	| { kind: "warnings"; warnings: ValidationWarning[] }
	| { kind: "error"; error: string }
	| { kind: "done"; reservation: Reservation; warnings: ValidationWarning[] };

/** Hands a booking to someone else. The floor checks they do not already hold the space then. */
export async function reassignUser(
	deps: Deps,
	reservationId: string,
	newUserId: string,
	override: boolean,
): Promise<ReassignUserResult> {
	const validation = await validateUserReassignment(deps, reservationId, newUserId);
	if (!validation.valid && !override) return { kind: "warnings", warnings: validation.warnings };

	const reservation = await reservationRepository.getById(deps.db, reservationId);
	if (!reservation) return { kind: "error", error: "Reservation not found" };
	if (reservation.status === "cancelled") {
		return { kind: "error", error: "Cannot reassign a cancelled reservation" };
	}
	const user = await userRepository.getById(deps.db, newUserId);
	if (!user || user.status !== "active") return { kind: "error", error: "User not found" };
	const name = displayName(user);
	const limit = allowanceFor(user, reservation.space_type_id);

	const result = await floorRoom(deps.env, reservation.place_id).book({
		spaceId: reservation.space_id,
		windows: [
			{
				date: reservation.date,
				isAllDay: reservation.is_all_day,
				startDatetime: reservation.start_datetime,
				endDatetime: reservation.end_datetime,
			},
		],
		organizerUserId: newUserId,
		excludeReservationId: reservationId,
		quota:
			override || limit === undefined
				? undefined
				: { userId: newUserId, spaceTypeId: reservation.space_type_id, limit },
		write: {
			kind: "update",
			reservationId,
			set: {
				organizerUserId: newUserId,
				organizerEmail: user.email,
				organizerDisplayName: name,
				reminderSentAt: null,
			},
		},
	});
	if (result.status === "refused") {
		return { kind: "error", error: `${name} already has a booking for this space at that time` };
	}
	if (result.status === "quota_exceeded") {
		return { kind: "error", error: `${name} is over their daily limit for this space type` };
	}
	if (result.status !== "booked") return { kind: "error", error: "Failed to update reservation" };

	if (await currentSpaceLinked(deps, reservation.space_id)) {
		await reservationRepository.setSyncStatus(deps.db, [reservationId], "pending");
		await pushToCalendar(deps.env, [reservationId], "update");
	}
	const updated = await loadReservation(deps.db, reservationId);
	notifyLater(deps, (n) => emitReservationReassigned(n, updated, reservation.organizer.user_id));
	return { kind: "done", reservation: updated, warnings: validation.warnings };
}

export interface BulkReassignSpaceResult {
	updated: number;
	skipped: { id: string; reason: "not_found" | "full" | "busy" }[];
}

/**
 * Moves bookings onto another space, each through the target floor so the
 * space never holds more than it has slots. The ones that do not fit stay.
 */
export async function bulkReassignSpace(
	deps: Deps,
	ids: string[],
	spaceId: string,
): Promise<BulkReassignSpaceResult> {
	const target = await spaceRepository.getById(deps.db, spaceId);
	const out: BulkReassignSpaceResult = { updated: 0, skipped: [] };
	if (!target) return { updated: 0, skipped: ids.map((id) => ({ id, reason: "not_found" })) };
	const toLinked = isCalendarLinked(target);
	const existing = await reservationRepository.getByIds(deps.db, ids);
	const byId = new Map(existing.map((r) => [r._id, r]));
	const sources = await spaceRepository.getByIds(deps.db, [
		...new Set(existing.map((r) => r.space_id)),
	]);
	const linkedSources = new Set(sources.filter(isCalendarLinked).map((s) => s._id));
	const ctx = await loadSpaceContext(deps.db, target);
	const room = floorRoom(deps.env, target.place_id);

	for (const id of ids) {
		const reservation = byId.get(id);
		if (!reservation || reservation.status === "cancelled") {
			out.skipped.push({ id, reason: "not_found" });
			continue;
		}
		if (reservation.space_id === spaceId) continue;
		const fromLinked = linkedSources.has(reservation.space_id);
		const result = await room.book({
			spaceId,
			windows: [
				{
					date: reservation.date,
					isAllDay: reservation.is_all_day,
					startDatetime: reservation.start_datetime,
					endDatetime: reservation.end_datetime,
				},
			],
			organizerUserId: reservation.organizer.user_id,
			excludeReservationId: id,
			write: {
				kind: "update",
				reservationId: id,
				set: {
					spaceId,
					spaceTypeId: target.space_type_id,
					placeId: target.place_id,
					...checkInFieldsFor(ctx, { ...reservation, space_id: spaceId }),
					syncStatus: toLinked || fromLinked ? "pending" : "not_linked",
				},
			},
		});
		if (result.status === "booked") {
			out.updated++;
			const action = calendarActionForMove(fromLinked, toLinked);
			if (action) await pushToCalendar(deps.env, [id], action);
			const moved = await reservationRepository.getById(deps.db, id);
			if (moved) notifyLater(deps, (n) => emitReservationUpdated(n, moved, reservation));
		} else if (result.status === "reservation_gone" || result.status === "space_unavailable") {
			out.skipped.push({ id, reason: "not_found" });
		} else {
			out.skipped.push({ id, reason: "full" });
		}
	}
	return out;
}
