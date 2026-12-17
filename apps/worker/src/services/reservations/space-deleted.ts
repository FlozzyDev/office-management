import { reservationRepository } from "../../repos/reservations";
import { type NotifyDeps, emitSpaceDeleted } from "../notify";

/** Tells the people whose bookings went with deleted spaces, one notice per space. */
export async function notifySpaceDeleted(
	deps: NotifyDeps,
	spaces: { name: string; reservationIds: string[] }[],
): Promise<void> {
	for (const space of spaces) {
		if (space.reservationIds.length === 0) continue;
		const cancelled = (await reservationRepository.getByIds(deps.db, space.reservationIds)).filter(
			(r) => r.status === "cancelled",
		);
		if (cancelled.length > 0) await emitSpaceDeleted(deps, cancelled, space.name);
	}
}
