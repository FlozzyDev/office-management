import { DurableObject } from "cloudflare:workers";
import { and, eq, ne, sql } from "drizzle-orm";
import { type Db, createDb } from "../db";
import { reservationAttendees, reservations, spaces } from "../db/schema";
import type { Env } from "../env";
import { inList } from "../lib/sql";
import {
	type BookingWindow,
	type SpaceCapacity,
	checkSpaceCapacity,
} from "../repos/reservations/capacity";
import {
	type MapCommitResult,
	type ShellMapImportResult,
	commitFloorMap,
	importShellMap,
} from "../services/floor-map";

export type ReservationInsert = typeof reservations.$inferInsert & { id: string };
export type AttendeeInsert = typeof reservationAttendees.$inferInsert;

export interface BookRequest {
	spaceId: string;
	windows: BookingWindow[];
	organizerUserId?: string;
	excludeReservationId?: string;
	/** Daily limit for one person and space type, counted on every floor. */
	quota?: { userId: string; spaceTypeId: string; limit: number };
	write:
		| { kind: "insert"; reservations: ReservationInsert[]; attendees?: AttendeeInsert[] }
		| {
				kind: "update";
				reservationId: string;
				set: Partial<typeof reservations.$inferInsert>;
				/** Replaces the attendee list when given. */
				attendees?: AttendeeInsert[];
		  };
}

export type BookResult =
	| { status: "booked"; ids: string[]; capacity: SpaceCapacity }
	| { status: "refused"; capacity: SpaceCapacity }
	| { status: "quota_exceeded"; date: string; current: number; limit: number }
	| { status: "space_unavailable" }
	/** The booking being changed was cancelled meanwhile. */
	| { status: "reservation_gone" };

export type MapSaveResult =
	| Exclude<MapCommitResult, { status: "saved" }>
	| Omit<Extract<MapCommitResult, { status: "saved" }>, "previous">;

/**
 * One object per floor. Every write that can take capacity on the floor goes
 * through `book`, `commitMap` or `importMap`, which run one at a time: check,
 * then write. Bookings live in D1; this object holds no data of its own.
 */
export class FloorRoom extends DurableObject<Env> {
	private tail: Promise<unknown> = Promise.resolve();

	// A Durable Object only holds other requests back during its own storage
	// calls. Awaiting D1 lets the next request start, so the check-then-write
	// section needs an explicit queue.
	private serialize<T>(task: () => Promise<T>): Promise<T> {
		const run = this.tail.then(task, task);
		this.tail = run.catch(() => undefined);
		return run;
	}

	book(request: BookRequest): Promise<BookResult> {
		return this.serialize(() => this.bookNow(createDb(this.env.DB), request));
	}

	/** Saves the floor's map. A save that deletes spaces cancels their bookings in the same batch. */
	commitMap(floorId: string, body: unknown, savedBy: string): Promise<MapSaveResult> {
		return this.serialize(async () => {
			const result = await commitFloorMap(createDb(this.env.DB), floorId, body, savedBy);
			if (result.status !== "saved") return result;
			const { previous: _previous, ...saved } = result;
			return saved;
		});
	}

	/** Replaces the floor with a map.json. */
	importMap(floorId: string, map: unknown, importedBy: string): Promise<ShellMapImportResult> {
		return this.serialize(() => importShellMap(createDb(this.env.DB), floorId, map, importedBy));
	}

	private async bookNow(db: Db, request: BookRequest): Promise<BookResult> {
		const [space] = await db
			.select({
				id: spaces.id,
				isActive: spaces.isActive,
				isReservable: spaces.isReservable,
				deletedAt: spaces.deletedAt,
			})
			.from(spaces)
			.where(eq(spaces.id, request.spaceId))
			.limit(1);
		// Re-read inside the queue: the space may have been removed or switched
		// off after the caller validated it.
		if (!space || space.deletedAt || !space.isActive || !space.isReservable)
			return { status: "space_unavailable" };

		const capacity = await checkSpaceCapacity(db, request.spaceId, {
			windows: request.windows,
			organizerUserId: request.organizerUserId,
			excludeReservationId: request.excludeReservationId,
		});
		if (!capacity.available) return { status: "refused", capacity };

		const dates = [...new Set(request.windows.map((w) => w.date))];
		const { write, quota } = request;
		const adding =
			write.kind === "insert"
				? countByDate(write.reservations.map((r) => r.date))
				: new Map<string, number>();

		if (quota) {
			const counts = await quotaCounts(db, quota, dates, request.excludeReservationId);
			for (const date of dates) {
				const current = counts.get(date) ?? 0;
				const more = write.kind === "insert" ? (adding.get(date) ?? 0) : 1;
				if (current + more > quota.limit)
					return { status: "quota_exceeded", date, current, limit: quota.limit };
			}
		}

		const written = await applyWrite(db, write, request.spaceId);
		if (written.status !== "written") return written;
		const { ids } = written;

		// The space may have been deleted while this request was writing. The
		// deletion marks the space before it cancels bookings, so a booking
		// that landed after the cancellation is caught here.
		if (write.kind === "insert" && (await spaceDeleted(db, request.spaceId))) {
			await db.delete(reservations).where(inList(reservations.id, ids));
			return { status: "space_unavailable" };
		}

		// Another floor may have booked for the same person at the same moment.
		// Rows are ranked in the order they were written; a row past the limit
		// loses, so exactly `limit` bookings survive however the requests race.
		if (quota && write.kind === "insert") {
			const mine = new Set(ids);
			const rows = await db
				.select({ id: reservations.id, date: reservations.date })
				.from(reservations)
				.where(
					and(
						eq(reservations.organizerUserId, quota.userId),
						eq(reservations.spaceTypeId, quota.spaceTypeId),
						ne(reservations.status, "cancelled"),
						inList(reservations.date, dates),
					),
				)
				.orderBy(sql`rowid`);
			const seen = new Map<string, number>();
			for (const row of rows) {
				const rank = (seen.get(row.date) ?? 0) + 1;
				seen.set(row.date, rank);
				if (rank > quota.limit && mine.has(row.id)) {
					await db.delete(reservations).where(inList(reservations.id, ids));
					return {
						status: "quota_exceeded",
						date: row.date,
						current: quota.limit,
						limit: quota.limit,
					};
				}
			}
		}
		return { status: "booked", ids, capacity };
	}
}

function countByDate(dates: string[]): Map<string, number> {
	const out = new Map<string, number>();
	for (const d of dates) out.set(d, (out.get(d) ?? 0) + 1);
	return out;
}

async function quotaCounts(
	db: Db,
	quota: { userId: string; spaceTypeId: string },
	dates: string[],
	excludeReservationId?: string,
): Promise<Map<string, number>> {
	const rows = await db
		.select({ date: reservations.date, n: sql<number>`count(*)` })
		.from(reservations)
		.where(
			and(
				eq(reservations.organizerUserId, quota.userId),
				eq(reservations.spaceTypeId, quota.spaceTypeId),
				ne(reservations.status, "cancelled"),
				inList(reservations.date, dates),
				excludeReservationId ? ne(reservations.id, excludeReservationId) : undefined,
			),
		)
		.groupBy(reservations.date);
	return new Map(rows.map((r) => [r.date, r.n]));
}

async function spaceDeleted(db: Db, spaceId: string): Promise<boolean> {
	const [row] = await db
		.select({ deletedAt: spaces.deletedAt })
		.from(spaces)
		.where(eq(spaces.id, spaceId))
		.limit(1);
	return !row || row.deletedAt !== null;
}

type Written =
	| { status: "written"; ids: string[] }
	| { status: "space_unavailable" }
	| { status: "reservation_gone" };

async function applyWrite(db: Db, write: BookRequest["write"], spaceId: string): Promise<Written> {
	if (write.kind === "insert") {
		const statements = [
			...write.reservations.map((row) => db.insert(reservations).values(row)),
			...(write.attendees ?? []).map((row) => db.insert(reservationAttendees).values(row)),
		];
		if (statements.length > 0)
			await db.batch(statements as [(typeof statements)[number], ...typeof statements]);
		return { status: "written", ids: write.reservations.map((r) => r.id) };
	}
	// One statement: the booking must still be live and the target space not
	// deleted, so a concurrent cancel or space deletion wins cleanly.
	const update = db
		.update(reservations)
		.set({ ...write.set, sequence: sql`${reservations.sequence} + 1` })
		.where(
			and(
				eq(reservations.id, write.reservationId),
				ne(reservations.status, "cancelled"),
				sql`EXISTS (SELECT 1 FROM ${spaces} WHERE ${spaces.id} = ${spaceId} AND ${spaces.deletedAt} IS NULL)`,
			),
		)
		.returning({ id: reservations.id });
	const updated = await update;
	if (updated.length > 0 && write.attendees) {
		await db.batch([
			db
				.delete(reservationAttendees)
				.where(eq(reservationAttendees.reservationId, write.reservationId)),
			...write.attendees.map((row) => db.insert(reservationAttendees).values(row)),
		]);
	}
	if (updated.length === 0) {
		return (await spaceDeleted(db, spaceId))
			? { status: "space_unavailable" }
			: { status: "reservation_gone" };
	}
	return { status: "written", ids: [write.reservationId] };
}

export function floorRoom(env: Env, floorId: string): DurableObjectStub<FloorRoom> {
	return env.FLOOR_ROOM.get(env.FLOOR_ROOM.idFromName(floorId));
}
