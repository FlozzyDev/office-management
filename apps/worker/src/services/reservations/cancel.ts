import type { CancellationReason, Reservation } from "@app/core-domain";
import type { Actor } from "../../auth/middleware";
import { reservationRepository } from "../../repos/reservations";
import { emitReservationCancelled } from "../notify";
import { type Deps, notifyLater, pushCancellations } from "./effects";
import { fail } from "./errors";
import { canManage, isOwn, loadReservation } from "./shared";

export async function cancelReservation(
	deps: Deps,
	actor: Actor,
	id: string,
	now: Date = new Date(),
): Promise<Reservation> {
	const reservation = await loadReservation(deps.db, id);
	const own = isOwn(actor, reservation);
	if (!own && !canManage(actor)) {
		fail(
			"CANCEL_PERMISSION_DENIED",
			`Only the organizer (${reservation.organizer.display_name || reservation.organizer.email}) or the creator can cancel this reservation`,
			{ organizer_email: reservation.organizer.email, user_id: actor.user.id },
		);
	}
	const alreadyCancelled: () => never = () =>
		fail("ALREADY_CANCELLED", "This reservation has already been cancelled", {
			field: "status",
			value: "cancelled",
		});
	if (reservation.status === "cancelled") alreadyCancelled();

	const reason: CancellationReason = own ? "manual" : "admin";
	const cancelled = await reservationRepository.cancel(deps.db, id, {
		cancelledBy: actor.user.id,
		reason,
		now,
	});
	if (!cancelled) alreadyCancelled();
	await pushCancellations(deps.env, [cancelled]);
	notifyLater(deps, (n) =>
		emitReservationCancelled(n, cancelled, { cancelledByUserId: actor.user.id, reason }),
	);
	return cancelled;
}

/** Cancels the live bookings among `ids` in one statement. */
export async function bulkCancel(
	deps: Deps,
	actor: Actor,
	ids: string[],
	now: Date = new Date(),
): Promise<Reservation[]> {
	const cancelled = await reservationRepository.bulkCancel(deps.db, ids, {
		cancelledBy: actor.user.id,
		reason: "admin",
		now,
	});
	await pushCancellations(deps.env, cancelled);
	for (const reservation of cancelled) {
		notifyLater(deps, (n) =>
			emitReservationCancelled(n, reservation, {
				cancelledByUserId: actor.user.id,
				reason: "admin",
			}),
		);
	}
	return cancelled;
}
