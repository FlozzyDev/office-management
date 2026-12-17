import { env } from "cloudflare:workers";
import { and, eq, ne } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { SPACE_TYPE_IDS } from "../src/db/bootstrap";
import { newId } from "../src/db/ids";
import { auditLogs, notifications, reservations, spaces } from "../src/db/schema";
import { floorRoom } from "../src/do/floor-room";
import { addDays, todayIn } from "../src/lib/time";
import { spaceRepository } from "../src/repos/spaces";
import { deleteSpaceCascade } from "../src/services/space-deletion";
import { ADMIN_TZ, MEMBER, bookDesk, seedOffice, seedUser } from "./fixtures";
import { OWNER, api, db, json } from "./helpers";
import { spyEnv } from "./notification-fixtures";

const today = () => todayIn(ADMIN_TZ);

function cancel(id: string, as?: string, extra: { env?: object } = {}) {
	return api(`/api/reservations/${id}`, { method: "DELETE", as, ...extra });
}

describe("cancelling", () => {
	it("cancels your own booking and frees the space", async () => {
		const office = await seedOffice();
		const date = addDays(today(), 1);
		const booked = await json(await bookDesk(office.desk._id, date, MEMBER));
		const res = await cancel(booked._id, MEMBER);
		expect(res.status).toBe(200);
		expect(await json(res)).toEqual({ success: true });
		const [row] = await db.select().from(reservations).where(eq(reservations.id, booked._id));
		expect(row).toMatchObject({ status: "cancelled", cancellationReason: "manual" });
		expect((await bookDesk(office.desk._id, date, OWNER)).status).toBe(201);
	});

	it("says so when the booking was already cancelled", async () => {
		const office = await seedOffice();
		const booked = await json(await bookDesk(office.desk._id, addDays(today(), 1), MEMBER));
		await cancel(booked._id, MEMBER);
		const again = await cancel(booked._id, MEMBER);
		expect(again.status).toBe(409);
		expect((await json(again)).error.code).toBe("ALREADY_CANCELLED");
	});

	it("lets exactly one of two simultaneous cancels win", async () => {
		const office = await seedOffice();
		const booked = await json(await bookDesk(office.desk._id, addDays(today(), 1), MEMBER));
		const results = await Promise.all([cancel(booked._id, MEMBER), cancel(booked._id, OWNER)]);
		expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
		const audits = await db.select().from(notifications);
		expect(audits.filter((n) => n.eventType === "reservation_cancelled")).toHaveLength(1);
	});

	it("records an admin cancelling someone else's booking", async () => {
		const office = await seedOffice();
		const booked = await json(await bookDesk(office.desk._id, addDays(today(), 1), MEMBER));
		expect((await cancel(booked._id, OWNER)).status).toBe(200);
		const [row] = await db.select().from(reservations).where(eq(reservations.id, booked._id));
		expect(row?.cancellationReason).toBe("admin");
		const [entry] = await db
			.select()
			.from(auditLogs)
			.where(eq(auditLogs.action, "reservation.cancelled"));
		expect(entry).toMatchObject({ resourceId: booked._id, reason: "admin" });
	});

	it("queues a calendar delete for a linked room", async () => {
		const office = await seedOffice();
		await db
			.update(spaces)
			.set({ gcalEnabled: true, gcalCalendarId: "room@resource", gcalResourceId: "r1" })
			.where(eq(spaces.id, office.desk._id));
		const booked = await json(await bookDesk(office.desk._id, addDays(today(), 1)));
		const { env: spied, jobs } = spyEnv();
		await cancel(booked._id, OWNER, { env: { JOBS: spied.JOBS } });
		expect(jobs).toEqual([{ type: "calendar.push", reservationId: booked._id, action: "delete" }]);
		const [row] = await db.select().from(reservations).where(eq(reservations.id, booked._id));
		expect(row?.syncStatus).toBe("pending");
	});
});

describe("admin bulk actions", () => {
	it("cancels many at once and skips ones already cancelled", async () => {
		const office = await seedOffice();
		const a = await json(await bookDesk(office.desk._id, addDays(today(), 1), MEMBER));
		const b = await json(await bookDesk(office.desk._id, addDays(today(), 2), MEMBER));
		await cancel(b._id, MEMBER);
		const res = await api("/api/admin/reservations/bulk-cancel", { body: { ids: [a._id, b._id] } });
		expect(await json(res)).toEqual({ cancelled: 1 });
	});

	it("caps a bulk cancel at 25", async () => {
		const ids = Array.from({ length: 26 }, () => newId());
		const res = await api("/api/admin/reservations/bulk-cancel", { body: { ids } });
		expect(res.status).toBe(400);
	});

	it("deletes only cancelled bookings for good", async () => {
		const office = await seedOffice();
		const live = await json(await bookDesk(office.desk._id, addDays(today(), 1)));
		const gone = await json(await bookDesk(office.desk._id, addDays(today(), 2)));
		await cancel(gone._id);
		const res = await api("/api/admin/reservations/bulk", {
			method: "DELETE",
			body: { ids: [live._id, gone._id] },
		});
		expect(await json(res)).toEqual({ deleted: 1 });
		expect(await db.select().from(reservations)).toHaveLength(1);
	});
});

describe("deleting a space", () => {
	it("cancels its bookings and tells the people who held them", async () => {
		const office = await seedOffice();
		const member = await seedUser(MEMBER);
		await bookDesk(office.desk._id, addDays(today(), 1), MEMBER);
		await bookDesk(office.desk._id, addDays(today(), 2), MEMBER);
		const res = await api(`/api/spaces/${office.desk._id}`, { method: "DELETE" });
		expect((await json(res)).cancelledReservations).toBe(2);
		const sent = await db
			.select()
			.from(notifications)
			.where(
				and(eq(notifications.userId, member._id), eq(notifications.eventType, "space_deleted")),
			);
		expect(sent.length).toBeGreaterThan(0);
	});

	it("never leaves a live booking on a space deleted while it was being booked", async () => {
		const office = await seedOffice();
		const member = await seedUser(MEMBER);
		const space = await spaceRepository.getById(db, office.desk._id);
		if (!space) throw new Error("space missing");
		const room = floorRoom(env, office.floor._id);
		const date = addDays(today(), 1);
		const attempts = Array.from({ length: 5 }, (_, i) =>
			room.book({
				spaceId: space._id,
				windows: [{ date: addDays(date, i), isAllDay: true }],
				write: {
					kind: "insert",
					reservations: [
						{
							id: newId(),
							icalUid: `race-${i}`,
							spaceId: space._id,
							spaceTypeId: SPACE_TYPE_IDS.desk,
							placeId: office.floor._id,
							createdBy: member._id,
							title: "Race",
							isAllDay: true,
							date: addDays(date, i),
							status: "confirmed",
							organizerUserId: member._id,
							organizerEmail: MEMBER,
							checkInRequired: false,
							checkInStatus: "not_required",
						},
					],
				},
			}),
		);
		const [results] = await Promise.all([
			Promise.all(attempts),
			deleteSpaceCascade(db, space, member._id),
		]);
		for (const r of results) expect(["booked", "space_unavailable"]).toContain(r.status);
		const live = await db
			.select()
			.from(reservations)
			.where(and(eq(reservations.spaceId, space._id), ne(reservations.status, "cancelled")));
		expect(live).toHaveLength(0);
		// Once deleted, the floor refuses it outright.
		const after = await room.book({
			spaceId: space._id,
			windows: [{ date, isAllDay: true }],
			write: { kind: "insert", reservations: [] },
		});
		expect(after.status).toBe("space_unavailable");
	});
});
