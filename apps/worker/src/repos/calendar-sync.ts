import { and, eq, gte, isNotNull, isNull, ne, sql } from "drizzle-orm";
import type { Db } from "../db";
import { reservations, spaces } from "../db/schema";
import { inList } from "../lib/sql";

export type ReservationRow = typeof reservations.$inferSelect;

export interface LinkedSpace {
	id: string;
	placeId: string;
	spaceTypeId: string;
	calendarId: string;
	syncToken: string | null;
}

const linked = and(
	eq(spaces.gcalEnabled, true),
	isNotNull(spaces.gcalCalendarId),
	isNull(spaces.deletedAt),
);

function toLinked(row: typeof spaces.$inferSelect): LinkedSpace | null {
	if (!row.gcalEnabled || !row.gcalCalendarId || row.deletedAt) return null;
	return {
		id: row.id,
		placeId: row.placeId,
		spaceTypeId: row.spaceTypeId,
		calendarId: row.gcalCalendarId,
		syncToken: row.gcalLastSyncToken,
	};
}

export const calendarSyncRepository = {
	async linkedSpaceIds(db: Db): Promise<string[]> {
		const rows = await db.select({ id: spaces.id }).from(spaces).where(linked);
		return rows.map((r) => r.id);
	},

	async getLinkedSpace(db: Db, spaceId: string): Promise<LinkedSpace | null> {
		const [row] = await db.select().from(spaces).where(eq(spaces.id, spaceId)).limit(1);
		return row ? toLinked(row) : null;
	},

	/** Calendar id to linked space, for marking which room calendars are taken. */
	async linkedCalendars(db: Db): Promise<Map<string, { id: string; name: string }>> {
		const rows = await db
			.select({
				id: spaces.id,
				calendarId: spaces.gcalCalendarId,
				name: spaces.name,
				label: spaces.label,
			})
			.from(spaces)
			.where(and(isNotNull(spaces.gcalCalendarId), isNull(spaces.deletedAt)));
		const out = new Map<string, { id: string; name: string }>();
		for (const r of rows)
			if (r.calendarId) out.set(r.calendarId, { id: r.id, name: r.label || r.name || "" });
		return out;
	},

	async link(db: Db, spaceId: string, resourceId: string, calendarId: string): Promise<void> {
		await db
			.update(spaces)
			.set({
				gcalEnabled: true,
				gcalResourceId: resourceId,
				gcalCalendarId: calendarId,
				gcalLastSyncAt: null,
				gcalLastSyncToken: null,
				gcalLastSyncError: null,
			})
			.where(eq(spaces.id, spaceId));
	},

	async unlink(db: Db, spaceId: string): Promise<void> {
		await db
			.update(spaces)
			.set({
				gcalEnabled: null,
				gcalResourceId: null,
				gcalCalendarId: null,
				gcalLastSyncAt: null,
				gcalLastSyncToken: null,
				gcalLastSyncError: null,
			})
			.where(eq(spaces.id, spaceId));
	},

	/** Saved only while the space is still linked to the same calendar. */
	async saveSyncResult(
		db: Db,
		space: Pick<LinkedSpace, "id" | "calendarId">,
		result: { syncToken: string | null; at: Date } | { error: string },
	): Promise<void> {
		const set =
			"error" in result
				? { gcalLastSyncError: result.error }
				: {
						gcalLastSyncToken: result.syncToken,
						gcalLastSyncAt: result.at,
						gcalLastSyncError: null,
					};
		await db
			.update(spaces)
			.set(set)
			.where(and(eq(spaces.id, space.id), eq(spaces.gcalCalendarId, space.calendarId)));
	},

	async getReservation(db: Db, id: string): Promise<ReservationRow | null> {
		const [row] = await db.select().from(reservations).where(eq(reservations.id, id)).limit(1);
		return row ?? null;
	},

	async findByGoogleEventId(db: Db, googleEventId: string): Promise<ReservationRow | null> {
		const [row] = await db
			.select()
			.from(reservations)
			.where(eq(reservations.googleEventId, googleEventId))
			.limit(1);
		return row ?? null;
	},

	/** Live app bookings in a space from `fromDate` on, to write to a newly linked calendar. */
	async upcomingAppBookings(db: Db, spaceId: string, fromDate: string): Promise<string[]> {
		const rows = await db
			.select({ id: reservations.id })
			.from(reservations)
			.where(
				and(
					eq(reservations.spaceId, spaceId),
					ne(reservations.status, "cancelled"),
					ne(reservations.source, "google_calendar"),
					gte(reservations.date, fromDate),
				),
			);
		return rows.map((r) => r.id);
	},

	async markPending(db: Db, ids: string[]): Promise<void> {
		if (ids.length === 0) return;
		await db
			.update(reservations)
			.set({ syncStatus: "pending", syncError: null })
			.where(inList(reservations.id, ids));
	},

	async markSynced(
		db: Db,
		id: string,
		event: { calendarId: string; eventId: string; etag: string | null } | null,
		now: Date,
	): Promise<void> {
		await db
			.update(reservations)
			.set(
				event
					? {
							googleCalendarId: event.calendarId,
							googleEventId: event.eventId,
							googleEtag: event.etag,
							googleLastSyncedAt: now,
							syncStatus: "synced",
							syncError: null,
						}
					: {
							googleCalendarId: null,
							googleEventId: null,
							googleEtag: null,
							googleLastSyncedAt: now,
							syncStatus: "not_linked",
							syncError: null,
						},
			)
			.where(eq(reservations.id, id));
	},

	async markRemoved(db: Db, id: string, now: Date): Promise<void> {
		await db
			.update(reservations)
			.set({ googleLastSyncedAt: now, syncStatus: "synced", syncError: null })
			.where(eq(reservations.id, id));
	},

	async markFailed(db: Db, id: string, error: string): Promise<void> {
		await db
			.update(reservations)
			.set({ syncStatus: "failed", syncError: error.slice(0, 1000) })
			.where(eq(reservations.id, id));
	},

	/** Cancels a calendar booking that was cancelled or declined in Google, if still live. */
	async cancelFromCalendar(db: Db, id: string, etag: string | null, now: Date): Promise<boolean> {
		const rows = await db
			.update(reservations)
			.set({
				status: "cancelled",
				cancelledAt: now,
				cancelledBy: "system",
				cancellationReason: "external_sync",
				googleEtag: etag,
				googleLastSyncedAt: now,
				syncStatus: "synced",
				sequence: sql`${reservations.sequence} + 1`,
			})
			.where(and(eq(reservations.id, id), ne(reservations.status, "cancelled")))
			.returning({ id: reservations.id });
		return rows.length > 0;
	},
};
