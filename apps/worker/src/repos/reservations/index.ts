import type { Attendee, CancellationReason, Reservation, SyncStatus } from "@app/core-domain";
import {
	type SQL,
	and,
	asc,
	between,
	desc,
	eq,
	gt,
	gte,
	inArray,
	isNull,
	lte,
	ne,
	or,
	sql,
} from "drizzle-orm";
import type { Db } from "../../db";
import { places, reservationAttendees, reservations, settings, spaces } from "../../db/schema";
import { inList } from "../../lib/sql";
import { addDays, todayIn } from "../../lib/time";

export type ReservationRow = typeof reservations.$inferSelect;
type AttendeeRow = typeof reservationAttendees.$inferSelect;

export function toReservation(row: ReservationRow, attendees: AttendeeRow[] = []): Reservation {
	return {
		_id: row.id,
		ical_uid: row.icalUid,
		space_id: row.spaceId,
		space_type_id: row.spaceTypeId,
		place_id: row.placeId,
		created_by: row.createdBy,
		title: row.title,
		description: row.description ?? undefined,
		is_all_day: row.isAllDay,
		date: row.date,
		start_datetime: row.startDatetime ?? undefined,
		end_datetime: row.endDatetime ?? undefined,
		status: row.status,
		show_as: row.showAs as Reservation["show_as"],
		visibility: row.visibility as Reservation["visibility"],
		organizer: {
			user_id: row.organizerUserId,
			email: row.organizerEmail,
			display_name: row.organizerDisplayName ?? undefined,
		},
		attendees: attendees.length
			? attendees
					.sort((a, b) => a.position - b.position)
					.map((a) => ({
						user_id: a.userId ?? undefined,
						email: a.email,
						display_name: a.displayName ?? undefined,
						response_status: a.responseStatus as Attendee["response_status"],
						optional: a.optional ?? undefined,
					}))
			: undefined,
		check_in_required: row.checkInRequired,
		check_in_status: row.checkInStatus as Reservation["check_in_status"],
		checked_in_at: row.checkedInAt ?? undefined,
		checked_out_at: row.checkedOutAt ?? undefined,
		auto_release_at: row.autoReleaseAt ?? undefined,
		cancellation:
			row.cancelledAt && row.cancellationReason
				? {
						cancelledAt: row.cancelledAt,
						cancelledBy: row.cancelledBy ?? "system",
						reason: row.cancellationReason as CancellationReason,
					}
				: undefined,
		conference_data: (row.conferenceData ?? undefined) as Reservation["conference_data"],
		source: row.source as Reservation["source"],
		sequence: row.sequence,
		external_ids: row.googleEventId ? { google_calendar_id: row.googleEventId } : undefined,
		sync_state:
			row.googleEtag || row.googleLastSyncedAt
				? {
						google: {
							etag: row.googleEtag ?? undefined,
							last_synced_at: row.googleLastSyncedAt ?? undefined,
						},
					}
				: undefined,
		sync_status: (row.syncStatus ?? undefined) as SyncStatus | undefined,
		sync_error: row.syncError ?? undefined,
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

export function attendeeRows(reservationId: string, attendees: Attendee[] = []) {
	return attendees.map((a, position) => ({
		reservationId,
		position,
		userId: a.user_id ?? null,
		email: a.email,
		displayName: a.display_name ?? null,
		responseStatus: a.response_status,
		optional: a.optional ?? null,
	}));
}

/** Rows to entities, with every attendee list loaded in one more query. */
async function hydrate(db: Db, rows: ReservationRow[]): Promise<Reservation[]> {
	if (rows.length === 0) return [];
	const attendees = await db
		.select()
		.from(reservationAttendees)
		.where(
			inList(
				reservationAttendees.reservationId,
				rows.map((r) => r.id),
			),
		);
	const byReservation = new Map<string, AttendeeRow[]>();
	for (const a of attendees) {
		const list = byReservation.get(a.reservationId) ?? [];
		list.push(a);
		byReservation.set(a.reservationId, list);
	}
	return rows.map((r) => toReservation(r, byReservation.get(r.id)));
}

const active = ne(reservations.status, "cancelled");

// A cancellation that has to reach Google: the space is linked to a calendar.
const syncOnCancel = sql<string>`CASE WHEN ${reservations.spaceId} IN (SELECT ${spaces.id} FROM ${spaces} WHERE ${spaces.gcalEnabled} = 1 AND ${spaces.gcalCalendarId} IS NOT NULL) THEN 'pending' ELSE ${reservations.syncStatus} END`;

function statusFilter(statuses?: string[]): SQL | undefined {
	if (!statuses || statuses.length === 0) return undefined;
	return inArray(reservations.status, statuses as ReservationRow["status"][]);
}

export interface AdminFilters {
	dateFrom?: string;
	dateTo?: string;
	statuses?: string[];
	floorIds?: string[];
	spaceTypeId?: string;
	userId?: string;
}

function adminWhere(filters: AdminFilters): SQL | undefined {
	return and(
		filters.dateFrom ? gte(reservations.date, filters.dateFrom) : undefined,
		filters.dateTo ? lte(reservations.date, filters.dateTo) : undefined,
		statusFilter(filters.statuses),
		filters.floorIds ? inList(reservations.placeId, filters.floorIds) : undefined,
		filters.spaceTypeId ? eq(reservations.spaceTypeId, filters.spaceTypeId) : undefined,
		filters.userId ? eq(reservations.organizerUserId, filters.userId) : undefined,
	);
}

export interface CancelInput {
	cancelledBy: string;
	reason: CancellationReason;
	now: Date;
}

function cancelSet({ cancelledBy, reason, now }: CancelInput) {
	return {
		status: "cancelled" as const,
		cancelledAt: now,
		cancelledBy,
		cancellationReason: reason,
		syncStatus: syncOnCancel,
		sequence: sql`${reservations.sequence} + 1`,
	};
}

export const reservationRepository = {
	async getById(db: Db, id: string): Promise<Reservation | null> {
		const [row] = await db.select().from(reservations).where(eq(reservations.id, id)).limit(1);
		return row ? ((await hydrate(db, [row]))[0] ?? null) : null;
	},

	async getByIds(db: Db, ids: string[]): Promise<Reservation[]> {
		if (ids.length === 0) return [];
		return hydrate(db, await db.select().from(reservations).where(inList(reservations.id, ids)));
	},

	/** Live bookings on a floor for one date: what the map shows. */
	async getByPlaceId(db: Db, placeId: string, date: string): Promise<Reservation[]> {
		const rows = await db
			.select()
			.from(reservations)
			.where(
				and(
					eq(reservations.placeId, placeId),
					eq(reservations.date, date),
					ne(reservations.status, "cancelled"),
				),
			)
			.orderBy(asc(reservations.startDatetime), asc(reservations.id));
		return hydrate(db, rows);
	},

	async getBySpaceId(
		db: Db,
		spaceId: string,
		options: { date?: string; dateRange?: { start: string; end: string } } = {},
	): Promise<Reservation[]> {
		const range = options.date ? { start: options.date, end: options.date } : options.dateRange;
		const rows = await db
			.select()
			.from(reservations)
			.where(
				and(
					eq(reservations.spaceId, spaceId),
					active,
					range ? between(reservations.date, range.start, range.end) : undefined,
				),
			)
			.orderBy(asc(reservations.date), asc(reservations.startDatetime), asc(reservations.id));
		return hydrate(db, rows);
	},

	/** A person's bookings as organizer. `upcoming` keeps those not yet over. */
	async getByUserId(
		db: Db,
		userId: string,
		options: {
			statuses?: string[];
			upcoming?: { now: Date; fromDate: string };
			past?: { now: Date; beforeDate: string };
			dateRange?: { start: string; end: string };
			limit?: number;
		} = {},
	): Promise<Reservation[]> {
		let timeFilter: SQL | undefined;
		if (options.dateRange) {
			timeFilter = between(reservations.date, options.dateRange.start, options.dateRange.end);
		} else if (options.upcoming) {
			timeFilter = or(
				and(eq(reservations.isAllDay, true), gte(reservations.date, options.upcoming.fromDate)),
				and(eq(reservations.isAllDay, false), gt(reservations.endDatetime, options.upcoming.now)),
			);
		} else if (options.past) {
			timeFilter = or(
				and(eq(reservations.isAllDay, true), lte(reservations.date, options.past.beforeDate)),
				and(eq(reservations.isAllDay, false), lte(reservations.endDatetime, options.past.now)),
			);
		}
		const query = db
			.select()
			.from(reservations)
			.where(
				and(
					eq(reservations.organizerUserId, userId),
					options.statuses?.length ? statusFilter(options.statuses) : active,
					timeFilter,
				),
			)
			.orderBy(
				options.past ? desc(reservations.date) : asc(reservations.date),
				options.past ? desc(reservations.startDatetime) : asc(reservations.startDatetime),
			);
		return hydrate(db, options.limit ? await query.limit(options.limit) : await query);
	},

	/** Admin list in date order, paged by the last (date, id) seen. */
	async adminQuery(
		db: Db,
		filters: AdminFilters,
		page: { limit: number; after?: { date: string; id: string }; descending?: boolean },
	): Promise<{ reservations: Reservation[]; hasMore: boolean }> {
		const after = page.after;
		const cmp = page.descending ? sql`<` : sql`>`;
		const rows = await db
			.select()
			.from(reservations)
			.where(
				and(
					adminWhere(filters),
					after
						? sql`(${reservations.date}, ${reservations.id}) ${cmp} (${after.date}, ${after.id})`
						: undefined,
				),
			)
			.orderBy(
				page.descending ? desc(reservations.date) : asc(reservations.date),
				page.descending ? desc(reservations.id) : asc(reservations.id),
			)
			.limit(page.limit + 1);
		const hasMore = rows.length > page.limit;
		return { reservations: await hydrate(db, rows.slice(0, page.limit)), hasMore };
	},

	async adminCount(db: Db, filters: AdminFilters): Promise<number> {
		const [row] = await db
			.select({ n: sql<number>`count(*)` })
			.from(reservations)
			.where(adminWhere(filters));
		return row?.n ?? 0;
	},

	async countByStatus(db: Db, dateFrom: string, dateTo: string): Promise<Record<string, number>> {
		const rows = await db
			.select({ status: reservations.status, n: sql<number>`count(*)` })
			.from(reservations)
			.where(between(reservations.date, dateFrom, dateTo))
			.groupBy(reservations.status);
		return Object.fromEntries(rows.map((r) => [r.status, r.n]));
	},

	/** Live bookings of one type a person holds on a date. */
	async countForAllowance(
		db: Db,
		userId: string,
		spaceTypeId: string,
		date: string,
		excludeId?: string,
	): Promise<number> {
		const [row] = await db
			.select({ n: sql<number>`count(*)` })
			.from(reservations)
			.where(
				and(
					eq(reservations.organizerUserId, userId),
					eq(reservations.spaceTypeId, spaceTypeId),
					eq(reservations.date, date),
					active,
					excludeId ? ne(reservations.id, excludeId) : undefined,
				),
			);
		return row?.n ?? 0;
	},

	/**
	 * Edits that take no capacity (title, notes, attendees). Refused once the
	 * booking is cancelled.
	 */
	async updateDetails(
		db: Db,
		id: string,
		set: Partial<typeof reservations.$inferInsert>,
		attendees?: Attendee[],
	): Promise<Reservation | null> {
		const update = db
			.update(reservations)
			.set({ ...set, sequence: sql`${reservations.sequence} + 1` })
			.where(and(eq(reservations.id, id), active))
			.returning({ id: reservations.id });
		if (attendees) {
			const [updated] = await db.batch([
				update,
				db.delete(reservationAttendees).where(eq(reservationAttendees.reservationId, id)),
				...attendeeRows(id, attendees).map((row) => db.insert(reservationAttendees).values(row)),
			]);
			if (updated.length === 0) return null;
		} else if ((await update).length === 0) {
			return null;
		}
		return this.getById(db, id);
	},

	async setSyncStatus(db: Db, ids: string[], status: SyncStatus): Promise<void> {
		if (ids.length === 0) return;
		await db.update(reservations).set({ syncStatus: status }).where(inList(reservations.id, ids));
	},

	/** Cancels if still live. Null when it was already cancelled or is missing. */
	async cancel(db: Db, id: string, input: CancelInput): Promise<Reservation | null> {
		const [row] = await db
			.update(reservations)
			.set(cancelSet(input))
			.where(and(eq(reservations.id, id), active))
			.returning();
		return row ? ((await hydrate(db, [row]))[0] ?? null) : null;
	},

	/** Cancels the live ones among `ids` in one statement and returns them. */
	async bulkCancel(db: Db, ids: string[], input: CancelInput): Promise<Reservation[]> {
		if (ids.length === 0) return [];
		const rows = await db
			.update(reservations)
			.set(cancelSet(input))
			.where(and(inList(reservations.id, ids), active))
			.returning();
		return hydrate(db, rows);
	},

	/** Removes cancelled bookings for good. Live ones are left alone. */
	async bulkDelete(db: Db, ids: string[]): Promise<number> {
		if (ids.length === 0) return 0;
		const rows = await db
			.delete(reservations)
			.where(and(inList(reservations.id, ids), eq(reservations.status, "cancelled")))
			.returning({ id: reservations.id });
		return rows.length;
	},

	/** Checks in if the booking is still live and not checked in yet. */
	async checkIn(db: Db, id: string, now: Date): Promise<Reservation | null> {
		const [row] = await db
			.update(reservations)
			.set({ checkInStatus: "checked_in", checkedInAt: now })
			.where(
				and(
					eq(reservations.id, id),
					eq(reservations.status, "confirmed"),
					inArray(reservations.checkInStatus, ["pending", "not_required"]),
				),
			)
			.returning();
		return row ? ((await hydrate(db, [row]))[0] ?? null) : null;
	},

	/** Checks out a checked-in booking. A timed one ends now, freeing the space. */
	async checkOut(db: Db, id: string, now: Date): Promise<Reservation | null> {
		const [row] = await db
			.update(reservations)
			.set({
				checkInStatus: "checked_out",
				checkedOutAt: now,
				endDatetime: sql`CASE WHEN ${reservations.isAllDay} = 1 THEN ${reservations.endDatetime} ELSE ${now.getTime()} END`,
			})
			.where(
				and(
					eq(reservations.id, id),
					eq(reservations.status, "confirmed"),
					eq(reservations.checkInStatus, "checked_in"),
				),
			)
			.returning();
		return row ? ((await hydrate(db, [row]))[0] ?? null) : null;
	},

	/** Releases every booking nobody checked in to by its release time. */
	async autoRelease(db: Db, now: Date): Promise<Reservation[]> {
		const rows = await db
			.update(reservations)
			.set({
				...cancelSet({ cancelledBy: "system", reason: "failed_check_in", now }),
				checkInStatus: "auto_released",
			})
			.where(
				and(
					eq(reservations.status, "confirmed"),
					eq(reservations.checkInStatus, "pending"),
					lte(reservations.autoReleaseAt, now),
				),
			)
			.returning();
		return hydrate(db, rows);
	},

	/**
	 * Checks out bookings that ended while checked in: timed ones at their end
	 * time, all-day ones once their date is over where their floor is.
	 */
	async autoCheckout(
		db: Db,
		now: Date,
		floorsByToday: { today: string; floorIds: string[] }[],
	): Promise<number> {
		const allDayOver = or(
			...floorsByToday.map(({ today, floorIds }) =>
				and(inList(reservations.placeId, floorIds), sql`${reservations.date} < ${today}`),
			),
		);
		const rows = await db
			.update(reservations)
			.set({
				checkInStatus: "checked_out",
				checkedOutAt: sql`coalesce(${reservations.endDatetime}, ${now.getTime()})`,
			})
			.where(
				and(
					eq(reservations.status, "confirmed"),
					eq(reservations.checkInStatus, "checked_in"),
					or(
						and(eq(reservations.isAllDay, false), lte(reservations.endDatetime, now)),
						allDayOver ? and(eq(reservations.isAllDay, true), allDayOver) : undefined,
					),
				),
			)
			.returning({ id: reservations.id });
		return rows.length;
	},

	/**
	 * Bookings that may need a check-in reminder soon: pending, not reminded,
	 * and either timed to start within `leadMinutes` or all day around today.
	 */
	async reminderCandidates(db: Db, now: Date, leadMinutes: number): Promise<Reservation[]> {
		const utcToday = todayIn("UTC", now);
		const from = addDays(utcToday, -1);
		const to = addDays(utcToday, 1);
		const rows = await db
			.select()
			.from(reservations)
			.where(
				and(
					eq(reservations.checkInStatus, "pending"),
					between(reservations.date, from, to),
					eq(reservations.status, "confirmed"),
					isNull(reservations.reminderSentAt),
					or(
						eq(reservations.isAllDay, true),
						and(
							gt(reservations.startDatetime, now),
							lte(reservations.startDatetime, new Date(now.getTime() + leadMinutes * 60_000)),
						),
					),
				),
			);
		return hydrate(db, rows);
	},

	/** Marks reminders sent. Returns the ids this call claimed. */
	async markReminded(db: Db, ids: string[], now: Date): Promise<string[]> {
		if (ids.length === 0) return [];
		const rows = await db
			.update(reservations)
			.set({ reminderSentAt: now })
			.where(and(inList(reservations.id, ids), isNull(reservations.reminderSentAt)))
			.returning({ id: reservations.id });
		return rows.map((r) => r.id);
	},

	/** Floors grouped by the timezone their dates are read in. */
	async floorTimezones(db: Db): Promise<Map<string, string[]>> {
		const [org] = await db.select({ timezone: settings.timezone }).from(settings).limit(1);
		const rows = await db
			.select({
				id: places.id,
				timezone: sql<string | null>`json_extract(${places.workingHoursConfig}, '$.timezone')`,
			})
			.from(places)
			.where(eq(places.type, "Floor"));
		const out = new Map<string, string[]>();
		for (const row of rows) {
			const tz = row.timezone || org?.timezone || "UTC";
			const list = out.get(tz) ?? [];
			list.push(row.id);
			out.set(tz, list);
		}
		return out;
	},
};
