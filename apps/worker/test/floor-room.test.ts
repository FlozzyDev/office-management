import { env } from "cloudflare:workers";
import { and, eq, ne } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { SPACE_TYPE_IDS, ensureBaseData } from "../src/db/bootstrap";
import { newId } from "../src/db/ids";
import { places, reservations, spaces } from "../src/db/schema";
import { type BookRequest, type ReservationInsert, floorRoom } from "../src/do/floor-room";
import { db } from "./helpers";

const DATE = "2026-06-01";

async function floorWithDesk(slots = 1) {
	await ensureBaseData(db);
	const [floor] = await db
		.insert(places)
		.values({ type: "Floor", name: "1", orderKey: newId() })
		.returning();
	const [desk] = await db
		.insert(spaces)
		.values({
			placeId: floor!.id,
			spaceTypeId: SPACE_TYPE_IDS.desk,
			orderKey: "a0",
			label: "D1",
			slots,
		})
		.returning();
	return { floorId: floor!.id, spaceId: desk!.id };
}

function row(
	spaceId: string,
	floorId: string,
	user: string,
	over: Partial<ReservationInsert> = {},
): ReservationInsert {
	return {
		id: newId(),
		icalUid: crypto.randomUUID(),
		spaceId,
		spaceTypeId: SPACE_TYPE_IDS.desk,
		placeId: floorId,
		createdBy: user,
		title: "Desk",
		isAllDay: true,
		date: DATE,
		status: "confirmed",
		organizerUserId: user,
		organizerEmail: `${user}@example.com`,
		checkInRequired: false,
		checkInStatus: "not_required",
		...over,
	};
}

function allDay(
	spaceId: string,
	floorId: string,
	user: string,
	quota?: BookRequest["quota"],
): BookRequest {
	return {
		spaceId,
		windows: [{ date: DATE, isAllDay: true }],
		organizerUserId: user,
		quota,
		write: { kind: "insert", reservations: [row(spaceId, floorId, user)] },
	};
}

function timed(
	spaceId: string,
	floorId: string,
	user: string,
	from: string,
	to: string,
): BookRequest {
	const startDatetime = new Date(`${DATE}T${from}:00Z`);
	const endDatetime = new Date(`${DATE}T${to}:00Z`);
	return {
		spaceId,
		windows: [{ date: DATE, isAllDay: false, startDatetime, endDatetime }],
		organizerUserId: user,
		write: {
			kind: "insert",
			reservations: [row(spaceId, floorId, user, { isAllDay: false, startDatetime, endDatetime })],
		},
	};
}

async function active(spaceId: string) {
	return db
		.select()
		.from(reservations)
		.where(and(eq(reservations.spaceId, spaceId), ne(reservations.status, "cancelled")));
}

describe("FloorRoom booking", () => {
	it("lets exactly one of 20 simultaneous bookings take a one-seat desk", async () => {
		const { floorId, spaceId } = await floorWithDesk();
		const room = floorRoom(env, floorId);
		const results = await Promise.all(
			Array.from({ length: 20 }, (_, i) => room.book(allDay(spaceId, floorId, `user${i}`))),
		);
		expect(results.filter((r) => r.status === "booked")).toHaveLength(1);
		expect(results.filter((r) => r.status === "refused")).toHaveLength(19);
		expect(await active(spaceId)).toHaveLength(1);
	});

	it("fills a three-slot space with exactly three of ten", async () => {
		const { floorId, spaceId } = await floorWithDesk(3);
		const room = floorRoom(env, floorId);
		const results = await Promise.all(
			Array.from({ length: 10 }, (_, i) => room.book(allDay(spaceId, floorId, `user${i}`))),
		);
		expect(results.filter((r) => r.status === "booked")).toHaveLength(3);
		expect(await active(spaceId)).toHaveLength(3);
	});

	it("allows back-to-back times and refuses overlapping ones", async () => {
		const { floorId, spaceId } = await floorWithDesk();
		const room = floorRoom(env, floorId);
		expect((await room.book(timed(spaceId, floorId, "a", "09:00", "10:00"))).status).toBe("booked");
		expect((await room.book(timed(spaceId, floorId, "b", "10:00", "11:00"))).status).toBe("booked");
		const clash = await room.book(timed(spaceId, floorId, "c", "09:30", "10:30"));
		expect(clash.status).toBe("refused");
		if (clash.status === "refused") expect(clash.capacity.blocked[0]?.bookings).toHaveLength(2);
	});

	it("refuses a timed booking on a day someone holds all day", async () => {
		const { floorId, spaceId } = await floorWithDesk();
		const room = floorRoom(env, floorId);
		await room.book(allDay(spaceId, floorId, "a"));
		expect((await room.book(timed(spaceId, floorId, "b", "09:00", "10:00"))).status).toBe(
			"refused",
		);
	});

	it("stops one person holding the same multi-slot space twice", async () => {
		const { floorId, spaceId } = await floorWithDesk(3);
		const room = floorRoom(env, floorId);
		await room.book(allDay(spaceId, floorId, "a"));
		const again = await room.book(allDay(spaceId, floorId, "a"));
		expect(again.status).toBe("refused");
		if (again.status === "refused") expect(again.capacity.heldByOrganizer).toBe(true);
	});

	it("ignores cancelled bookings", async () => {
		const { floorId, spaceId } = await floorWithDesk();
		const room = floorRoom(env, floorId);
		const first = await room.book(allDay(spaceId, floorId, "a"));
		if (first.status !== "booked") throw new Error("expected booked");
		await db
			.update(reservations)
			.set({ status: "cancelled" })
			.where(eq(reservations.id, first.ids[0]!));
		expect((await room.book(allDay(spaceId, floorId, "b"))).status).toBe("booked");
	});

	it("moves a booking without colliding with itself", async () => {
		const { floorId, spaceId } = await floorWithDesk();
		const room = floorRoom(env, floorId);
		const first = await room.book(timed(spaceId, floorId, "a", "09:00", "10:00"));
		if (first.status !== "booked") throw new Error("expected booked");
		const id = first.ids[0]!;
		const startDatetime = new Date(`${DATE}T09:30:00Z`);
		const endDatetime = new Date(`${DATE}T10:30:00Z`);
		const moved = await room.book({
			spaceId,
			windows: [{ date: DATE, isAllDay: false, startDatetime, endDatetime }],
			excludeReservationId: id,
			write: { kind: "update", reservationId: id, set: { startDatetime, endDatetime } },
		});
		expect(moved.status).toBe("booked");
		const [after] = await db.select().from(reservations).where(eq(reservations.id, id));
		expect(after?.startDatetime?.toISOString()).toBe(startDatetime.toISOString());
		expect(after?.sequence).toBe(1);
	});

	it("refuses a space that was switched off or deleted", async () => {
		const { floorId, spaceId } = await floorWithDesk();
		const room = floorRoom(env, floorId);
		await db.update(spaces).set({ isActive: false }).where(eq(spaces.id, spaceId));
		expect((await room.book(allDay(spaceId, floorId, "a"))).status).toBe("space_unavailable");
		await db
			.update(spaces)
			.set({ isActive: true, deletedAt: new Date() })
			.where(eq(spaces.id, spaceId));
		expect((await room.book(allDay(spaceId, floorId, "a"))).status).toBe("space_unavailable");
	});

	it("enforces a daily limit on one floor", async () => {
		const { floorId, spaceId } = await floorWithDesk();
		const [desk2] = await db
			.insert(spaces)
			.values({ placeId: floorId, spaceTypeId: SPACE_TYPE_IDS.desk, orderKey: "a1", label: "D2" })
			.returning();
		const room = floorRoom(env, floorId);
		const quota = { userId: "a", spaceTypeId: SPACE_TYPE_IDS.desk, limit: 1 };
		expect((await room.book(allDay(spaceId, floorId, "a", quota))).status).toBe("booked");
		const second = await room.book(allDay(desk2!.id, floorId, "a", quota));
		expect(second).toMatchObject({ status: "quota_exceeded", current: 1, limit: 1 });
	});

	it("keeps a daily limit when the same person books on two floors at once", async () => {
		const quota = { userId: "a", spaceTypeId: SPACE_TYPE_IDS.desk, limit: 1 };
		for (let round = 0; round < 5; round++) {
			const one = await floorWithDesk();
			const two = await floorWithDesk();
			const date = `2026-07-0${round + 1}`;
			const request = (f: { floorId: string; spaceId: string }): BookRequest => ({
				spaceId: f.spaceId,
				windows: [{ date, isAllDay: true }],
				organizerUserId: "a",
				quota,
				write: { kind: "insert", reservations: [row(f.spaceId, f.floorId, "a", { date })] },
			});
			const results = await Promise.all([
				floorRoom(env, one.floorId).book(request(one)),
				floorRoom(env, two.floorId).book(request(two)),
			]);
			expect(results.filter((r) => r.status === "booked")).toHaveLength(1);
			const kept = await db
				.select()
				.from(reservations)
				.where(and(eq(reservations.organizerUserId, "a"), eq(reservations.date, date)));
			expect(kept).toHaveLength(1);
		}
	});

	it("books several days in one request or none of them", async () => {
		const { floorId, spaceId } = await floorWithDesk();
		const room = floorRoom(env, floorId);
		await room.book({
			spaceId,
			windows: [{ date: "2026-06-03", isAllDay: true }],
			write: { kind: "insert", reservations: [row(spaceId, floorId, "b", { date: "2026-06-03" })] },
		});
		const dates = ["2026-06-02", "2026-06-03", "2026-06-04"];
		const result = await room.book({
			spaceId,
			windows: dates.map((date) => ({ date, isAllDay: true })),
			organizerUserId: "a",
			write: {
				kind: "insert",
				reservations: dates.map((date) => row(spaceId, floorId, "a", { date })),
			},
		});
		expect(result.status).toBe("refused");
		if (result.status === "refused")
			expect(result.capacity.blocked.map((w) => w.window.date)).toEqual(["2026-06-03"]);
		expect(
			await db.select().from(reservations).where(eq(reservations.organizerUserId, "a")),
		).toHaveLength(0);
	});
});
