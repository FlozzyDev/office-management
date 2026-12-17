import type { Attendee, Reservation, Space, User } from "@app/core-domain";
import type { Actor } from "../../auth/middleware";
import { hasPermission } from "../../auth/middleware";
import type { Db } from "../../db";
import { reservationRepository } from "../../repos/reservations";
import { spaceRepository } from "../../repos/spaces";
import { userRepository } from "../../repos/users";
import { resolveUserAccessContext } from "../../repos/space-access";
import { spaceGroupRepository } from "../../repos/space-groups";
import { evaluateSpaceAccess } from "../access-control";
import { fail } from "./errors";
import { displayName } from "./validation";

export function canManage(actor: Actor): boolean {
	return hasPermission(actor, "manage_reservations");
}

export function isOwn(actor: Actor, reservation: Reservation): boolean {
	const me = actor.user.id;
	return reservation.organizer.user_id === me || reservation.created_by === me;
}

export async function loadReservation(db: Db, id: string): Promise<Reservation> {
	const reservation = await reservationRepository.getById(db, id);
	if (!reservation) {
		fail("RESERVATION_NOT_FOUND", `Reservation '${id}' not found`, {
			field: "reservationId",
			value: id,
		});
	}
	return reservation;
}

/** A space that exists and can take bookings right now. */
export async function loadBookableSpace(db: Db, spaceId: string): Promise<Space> {
	const space = await spaceRepository.getById(db, spaceId);
	if (!space) {
		fail("SPACE_NOT_FOUND", `Space with ID '${spaceId}' not found`, {
			field: "space_id",
			value: spaceId,
		});
	}
	const name = space.name ?? space.label;
	if (!space.is_reservable) {
		fail("SPACE_NOT_RESERVABLE", `'${name}' is not available for reservations`, {
			space_name: name,
		});
	}
	if (!space.is_active) {
		fail("SPACE_NOT_ACTIVE", `'${name}' is currently inactive and cannot be booked`, {
			space_name: name,
		});
	}
	return space;
}

/** Access is judged on the calendar date, as assignments are. */
export function accessDate(date: string): Date {
	return new Date(`${date}T00:00:00Z`);
}

/**
 * Checks the organizer may book the space on each date. The person's groups
 * and the space's group are read once for all dates.
 */
export async function requireAccess(
	db: Db,
	organizer: User,
	space: Space,
	dates: string[],
	opts: { delegate: boolean },
): Promise<void> {
	const [context, group] = await Promise.all([
		resolveUserAccessContext(db, organizer._id),
		space.groupId ? spaceGroupRepository.getById(db, space.groupId) : null,
	]);
	for (const date of dates) {
		const result = evaluateSpaceAccess(space, group, context, accessDate(date));
		if (!result.allowed) await refuseAccess(db, organizer, space, result.reason, opts.delegate);
	}
}

async function refuseAccess(
	db: Db,
	organizer: User,
	space: Space,
	reason: string | undefined,
	delegate: boolean,
): Promise<never> {
	const spaceName = space.name ?? space.label;
	const details: Record<string, unknown> = { user_id: organizer._id, space_name: spaceName };
	if (space.space_owner?.user_id) {
		const owner = await userRepository.getById(db, space.space_owner.user_id);
		if (owner) {
			details.space_owner_name = displayName(owner);
			details.space_owner_email = owner.email;
		}
	}
	const why = reason || "Access denied";
	fail(
		"ACCESS_DENIED",
		delegate
			? `${displayName(organizer)} doesn't have access to '${spaceName}': ${why}`
			: `You don't have access to '${spaceName}': ${why}`,
		details,
	);
}

/** The organizer is tracked on its own; attendees are unique by email. */
export function cleanAttendees(
	attendees: Attendee[] | undefined,
	organizer: { user_id: string; email: string },
): Attendee[] | undefined {
	if (!attendees) return undefined;
	const seen = new Set<string>();
	return attendees.filter((a) => {
		if (a.email === organizer.email || (a.user_id && a.user_id === organizer.user_id)) return false;
		const key = a.email.toLowerCase();
		if (seen.has(key)) return false;
		seen.add(key);
		return true;
	});
}
