import {
	BOOKING_POLICY_DEFAULTS,
	DEFAULT_WORKING_HOURS_CONFIG,
	type Reservation,
	type Space,
	isWorkspaceCategory,
} from "@app/core-domain";
import type { Actor } from "../../auth/middleware";
import type { Db } from "../../db";
import { formatTime } from "../../lib/time";
import { placeRepository } from "../../repos/places";
import { reservationRepository } from "../../repos/reservations";
import { spaceRepository } from "../../repos/spaces";
import { userDailyStatusRepository } from "../../repos/user-daily-status";
import { emitCheckInSuccess } from "../notify";
import { type Deps, isCalendarLinked, notifyLater, pushToCalendar } from "./effects";
import { fail } from "./errors";
import { type SpaceContext, bookingEnd, bookingStart, loadSpaceContext } from "./schedule";
import { canManage, isOwn, loadReservation } from "./shared";

function isAttendee(actor: Actor, reservation: Reservation): boolean {
	return Boolean(reservation.attendees?.some((a) => a.user_id === actor.user.id));
}

function mayCheckIn(actor: Actor, reservation: Reservation): boolean {
	return isOwn(actor, reservation) || isAttendee(actor, reservation) || canManage(actor);
}

type TimeContext = Pick<SpaceContext, "hours" | "timezone"> & {
	windowMinutes: number;
	space: Space | null;
	categoryIsWorkspace: boolean;
};

/** The space may be gone; the booking's own floor still gives the timezone. */
async function timeContext(db: Db, reservation: Reservation): Promise<TimeContext> {
	const space = await spaceRepository.getById(db, reservation.space_id);
	if (space) {
		const ctx = await loadSpaceContext(db, space);
		return {
			hours: ctx.hours,
			timezone: ctx.timezone,
			windowMinutes: ctx.policy.check_in_window_minutes,
			space,
			categoryIsWorkspace: ctx.spaceType ? isWorkspaceCategory(ctx.spaceType.category) : false,
		};
	}
	return {
		hours: DEFAULT_WORKING_HOURS_CONFIG,
		timezone: await placeRepository.getTimezone(db, reservation.place_id),
		windowMinutes: BOOKING_POLICY_DEFAULTS.check_in_window_minutes,
		space: null,
		categoryIsWorkspace: false,
	};
}

function minutesAgo(instant: Date, now: Date): string {
	const minutes = Math.floor((now.getTime() - instant.getTime()) / 60_000);
	if (minutes < 60) return `${minutes} minute${minutes !== 1 ? "s" : ""} ago`;
	const hours = Math.floor(minutes / 60);
	if (hours < 24) return `${hours} hour${hours !== 1 ? "s" : ""} ago`;
	const days = Math.floor(hours / 24);
	return `${days} day${days !== 1 ? "s" : ""} ago`;
}

function refuseState(reservation: Reservation, timezone: string): void {
	if (reservation.check_in_status === "checked_in") {
		const at = reservation.checked_in_at;
		fail(
			"ALREADY_CHECKED_IN",
			`Already checked in at ${at ? formatTime(at, timezone) : "previously"}`,
			{ field: "check_in_status", value: "checked_in" },
		);
	}
	if (reservation.check_in_status === "checked_out") {
		fail("ALREADY_CHECKED_OUT", "Cannot check in after checking out", {
			field: "check_in_status",
			value: "checked_out",
		});
	}
	if (reservation.status === "cancelled") {
		fail(
			"RESERVATION_CANCELLED",
			reservation.check_in_status === "auto_released"
				? "This reservation was released because nobody checked in"
				: "Cannot check in to a cancelled reservation",
			{ field: "status", value: "cancelled" },
		);
	}
}

export async function checkIn(
	deps: Deps,
	actor: Actor,
	id: string,
	now: Date = new Date(),
): Promise<Reservation> {
	const reservation = await loadReservation(deps.db, id);
	if (!mayCheckIn(actor, reservation)) {
		fail(
			"CHECK_IN_PERMISSION_DENIED",
			"Only the organizer or an attendee can check in to this reservation",
			{ organizer_email: reservation.organizer.email, user_id: actor.user.id },
		);
	}
	const ctx = await timeContext(deps.db, reservation);
	refuseState(reservation, ctx.timezone);

	const start = bookingStart(reservation, ctx);
	const opens = new Date(start.getTime() - ctx.windowMinutes * 60_000);
	if (now < opens) {
		const wait = Math.ceil((opens.getTime() - now.getTime()) / 60_000);
		fail(
			"CHECK_IN_TOO_EARLY",
			`Check-in opens ${ctx.windowMinutes} minutes before the reservation starts. You can check in starting at ${formatTime(opens, ctx.timezone)} (in ${wait} minutes).`,
			{ limit: ctx.windowMinutes, value: opens.toISOString() },
		);
	}
	const end = bookingEnd(reservation, ctx.timezone);
	if (now > end) {
		fail(
			"CHECK_IN_TOO_LATE",
			`This reservation ended ${minutesAgo(end, now)}. You can no longer check in.`,
			{ reservation_end: end.toISOString(), time_ago: minutesAgo(end, now) },
		);
	}

	const checkedIn = await reservationRepository.checkIn(deps.db, id, now);
	if (!checkedIn) {
		// Lost a race: another check-in or the auto-release got there first.
		refuseState(await loadReservation(deps.db, id), ctx.timezone);
		fail("CHECK_IN_FAILED", "Failed to check in. Please try again.");
	}
	if (ctx.categoryIsWorkspace) {
		await userDailyStatusRepository.upsert(
			deps.db,
			checkedIn.organizer.user_id,
			checkedIn.date,
			"in_office",
			"check_in",
		);
	}
	notifyLater(deps, (n) => emitCheckInSuccess(n, checkedIn));
	return checkedIn;
}

export async function checkOut(
	deps: Deps,
	actor: Actor,
	id: string,
	now: Date = new Date(),
): Promise<Reservation> {
	const reservation = await loadReservation(deps.db, id);
	if (!mayCheckIn(actor, reservation)) {
		fail(
			"CHECK_OUT_PERMISSION_DENIED",
			"Only the organizer or an attendee can check out of this reservation",
			{ organizer_email: reservation.organizer.email, user_id: actor.user.id },
		);
	}
	const notCheckedIn: (status: string) => never = (status) =>
		fail(
			"NOT_CHECKED_IN",
			`You must be checked in before you can check out. Current status: ${status}`,
			{ field: "check_in_status", value: status },
		);
	if (reservation.check_in_status !== "checked_in") notCheckedIn(reservation.check_in_status);
	const ctx = await timeContext(deps.db, reservation);
	const end = bookingEnd(reservation, ctx.timezone);
	if (now > end) {
		fail(
			"RESERVATION_ALREADY_ENDED",
			"This reservation has already ended. You were automatically checked out.",
			{ reservation_end: end.toISOString(), time_ago: minutesAgo(end, now) },
		);
	}
	const checkedOut = await reservationRepository.checkOut(deps.db, id, now);
	if (!checkedOut) {
		notCheckedIn((await loadReservation(deps.db, id)).check_in_status);
	}
	if (!checkedOut.is_all_day && isCalendarLinked(ctx.space)) {
		await reservationRepository.setSyncStatus(deps.db, [id], "pending");
		await pushToCalendar(deps.env, [id], "update");
	}
	return checkedOut;
}
