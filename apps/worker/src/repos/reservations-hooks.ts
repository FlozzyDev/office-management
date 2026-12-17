import { type SQL, and, eq, gt, gte, isNull, or } from "drizzle-orm";
import type { Db } from "../db";
import { reservations } from "../db/schema";
import { inList } from "../lib/sql";
import { addDays, todayIn } from "../lib/time";

export type SpaceCancellationReason = "space_deleted" | "place_deleted";

// Confirmed reservations that have not ended. A reservation without an end
// time is kept from yesterday's UTC date on, so "today" west of UTC is covered.
function futureConfirmed(spaceIds: string[], now: Date): SQL | undefined {
	return and(
		inList(reservations.spaceId, spaceIds),
		eq(reservations.status, "confirmed"),
		or(
			gt(reservations.endDatetime, now),
			and(
				isNull(reservations.endDatetime),
				gte(reservations.date, addDays(todayIn("UTC", now), -1)),
			),
		),
	);
}

/** The reservations `cancelReservationsForSpaces` would cancel. */
export async function futureReservationsForSpaces(db: Db, spaceIds: string[], now = new Date()) {
	if (spaceIds.length === 0) return [];
	return db
		.select({
			id: reservations.id,
			spaceId: reservations.spaceId,
			organizerUserId: reservations.organizerUserId,
			organizerEmail: reservations.organizerEmail,
			source: reservations.source,
		})
		.from(reservations)
		.where(futureConfirmed(spaceIds, now));
}

/** Cancels the future confirmed reservations of the spaces in one UPDATE. */
export async function cancelReservationsForSpaces(
	db: Db,
	spaceIds: string[],
	reason: SpaceCancellationReason,
	cancelledBy?: string,
	now = new Date(),
): Promise<number> {
	if (spaceIds.length === 0) return 0;
	const cancelled = await db
		.update(reservations)
		.set({
			status: "cancelled",
			cancelledAt: now,
			cancelledBy: cancelledBy ?? null,
			cancellationReason: reason,
		})
		.where(futureConfirmed(spaceIds, now))
		.returning({ id: reservations.id });
	return cancelled.length;
}
