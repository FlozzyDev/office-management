import { and, eq, gte, lte, sql } from "drizzle-orm";
import type { Db } from "../db";
import { reservations, spaceTypes } from "../db/schema";
import { inList } from "../lib/sql";

/**
 * The days on which each user has a live booking of a desk or spot, which is
 * what counts as "in the office". Keys are user ids, values are YYYY-MM-DD.
 */
export async function workspaceBookingDates(
	db: Db,
	userIds: string[],
	startDate: string,
	endDate: string,
): Promise<Map<string, Set<string>>> {
	const out = new Map<string, Set<string>>();
	if (userIds.length === 0) return out;
	const rows = await db
		.selectDistinct({ userId: reservations.organizerUserId, date: reservations.date })
		.from(reservations)
		.innerJoin(spaceTypes, eq(spaceTypes.id, reservations.spaceTypeId))
		.where(
			and(
				inList(reservations.organizerUserId, userIds),
				gte(reservations.date, startDate),
				lte(reservations.date, endDate),
				sql`${reservations.status} IN ('confirmed', 'tentative')`,
				sql`${spaceTypes.category} IN ('workspace', 'spot')`,
			),
		);
	for (const row of rows) {
		const dates = out.get(row.userId) ?? new Set<string>();
		dates.add(row.date);
		out.set(row.userId, dates);
	}
	return out;
}
