import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { newId } from "../src/db/ids";
import { reservations, spaces } from "../src/db/schema";
import { addDays, todayIn } from "../src/lib/time";
import {
	ADMIN_TZ,
	MEMBER,
	bookDesk,
	bookRoom,
	seedFloor,
	seedOffice,
	seedSpace,
	seedUser,
} from "./fixtures";
import { OWNER, api, db, json } from "./helpers";

const today = () => todayIn(ADMIN_TZ);
const HOUR = 3_600_000;

describe("bookings on the map", () => {
	it("lists one floor's live bookings for a date, with people filled in", async () => {
		const office = await seedOffice();
		const floor2 = await seedFloor(office.building._id);
		const far = await seedSpace(floor2._id, { label: "D9" });
		const date = addDays(today(), 1);
		const mine = await json(await bookDesk(office.desk._id, date, MEMBER));
		await bookDesk(far._id, date, MEMBER);
		await bookDesk(office.desk._id, addDays(date, 1), MEMBER);
		const gone = await json(
			await bookRoom(office.room._id, new Date(Date.now() + 26 * HOUR), 60, date),
		);
		await api(`/api/reservations/${gone._id}`, { method: "DELETE" });

		const res = await api(`/api/reservations/by-place/${office.floor._id}?date=${date}`, {
			as: MEMBER,
		});
		const list = await json(res);
		expect(list.map((r: any) => r._id)).toEqual([mine._id]);
		expect(list[0].organizer).toMatchObject({ email: MEMBER, display_name: "Member" });
		expect(list[0].organizer.avatar).toBeDefined();
	});

	it("needs a date", async () => {
		const office = await seedOffice();
		const res = await api(`/api/reservations/by-place/${office.floor._id}`);
		expect(res.status).toBe(400);
		expect((await json(res)).error.code).toBe("MISSING_PARAMETER");
	});

	it("gives a space's bookings, policy and open slots for a date or a time", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		await db.update(spaces).set({ slots: 3 }).where(eq(spaces.id, office.room._id));
		const start = new Date(`${addDays(todayIn("UTC"), 2)}T09:00:00Z`);
		const date = todayIn("UTC", start);
		await bookRoom(office.room._id, start, 60, date, MEMBER);
		await bookRoom(office.room._id, start, 60, date, OWNER);

		const all = await json(await api(`/api/reservations/by-space/${office.room._id}?date=${date}`));
		expect(all.reservations).toHaveLength(2);
		expect(all.policy.allowed_booking_modes).toBe("both");
		expect(all.slots).toEqual({ total: 3, used: 2, open: 1 });

		const later = new Date(start.getTime() + 2 * HOUR);
		const window = await json(
			await api(
				`/api/reservations/by-space/${office.room._id}?date=${date}&start_datetime=${later.toISOString()}&end_datetime=${new Date(later.getTime() + HOUR).toISOString()}`,
			),
		);
		expect(window.slots).toEqual({ total: 3, used: 0, open: 3 });
	});

	it("returns one booking by id, or the not-found error", async () => {
		const office = await seedOffice();
		const booked = await json(await bookDesk(office.desk._id, addDays(today(), 1)));
		expect((await json(await api(`/api/reservations/${booked._id}`, { as: MEMBER })))._id).toBe(
			booked._id,
		);
		const missing = await api(`/api/reservations/${newId()}`);
		expect(missing.status).toBe(404);
		expect((await json(missing)).error.code).toBe("RESERVATION_NOT_FOUND");
	});
});

describe("my bookings", () => {
	it("splits upcoming from past and adds where each one is", async () => {
		const office = await seedOffice();
		const member = await seedUser(MEMBER);
		const upcoming = await json(await bookDesk(office.desk._id, addDays(today(), 1), MEMBER));
		const pastId = newId();
		await db.insert(reservations).values({
			id: pastId,
			icalUid: "p",
			spaceId: office.desk._id,
			spaceTypeId: office.desk.space_type_id,
			placeId: office.floor._id,
			createdBy: member._id,
			title: "Earlier",
			isAllDay: true,
			date: addDays(today(), -3),
			status: "confirmed",
			organizerUserId: member._id,
			organizerEmail: MEMBER,
			checkInRequired: false,
			checkInStatus: "not_required",
		});
		await bookDesk(office.desk._id, addDays(today(), 2), OWNER);

		const next = await json(await api("/api/reservations/my?upcoming=true", { as: MEMBER }));
		expect(next.map((r: any) => r._id)).toEqual([upcoming._id]);
		expect(next[0]).toMatchObject({
			place_name: "1",
			space_label: "D1",
			check_in_window_minutes: 60,
		});
		const past = await json(await api("/api/reservations/my?past=true", { as: MEMBER }));
		expect(past.map((r: any) => r._id)).toEqual([pastId]);
		const all = await json(await api("/api/reservations/my", { as: MEMBER }));
		expect(all).toHaveLength(2);
	});

	it("filters by status", async () => {
		const office = await seedOffice();
		const a = await json(await bookDesk(office.desk._id, addDays(today(), 1), MEMBER));
		await bookDesk(office.desk._id, addDays(today(), 2), MEMBER);
		await api(`/api/reservations/${a._id}`, { method: "DELETE", as: MEMBER });
		const cancelled = await json(
			await api("/api/reservations/my?status=cancelled", { as: MEMBER }),
		);
		expect(cancelled.map((r: any) => r._id)).toEqual([a._id]);
	});
});

describe("admin list", () => {
	it("filters by place, person and status, and pages in date order", async () => {
		const office = await seedOffice();
		const floor2 = await seedFloor(office.building._id);
		const far = await seedSpace(floor2._id, { label: "D9" });
		const member = await seedUser(MEMBER);
		const dates = [1, 2, 3, 4].map((n) => addDays(today(), n));
		for (const date of dates) await bookDesk(office.desk._id, date, MEMBER);
		await bookDesk(far._id, dates[0] as string, OWNER);

		const page1 = await json(await api("/api/admin/reservations?limit=2"));
		expect(page1.total).toBe(5);
		expect(page1.hasMore).toBe(true);
		expect(page1.reservations.map((r: any) => r.date)).toEqual([dates[0], dates[0]]);
		const page2 = await json(
			await api(`/api/admin/reservations?limit=2&cursor=${encodeURIComponent(page1.nextCursor)}`),
		);
		expect(page2.reservations.map((r: any) => r.date)).toEqual([dates[1], dates[2]]);
		const page3 = await json(
			await api(`/api/admin/reservations?limit=2&cursor=${encodeURIComponent(page2.nextCursor)}`),
		);
		expect(page3.reservations).toHaveLength(1);
		expect(page3.nextCursor).toBeNull();

		const onFloor2 = await json(await api(`/api/admin/reservations?place_id=${floor2._id}`));
		expect(onFloor2.total).toBe(1);
		const inBuilding = await json(
			await api(`/api/admin/reservations?place_id=${office.building._id}`),
		);
		expect(inBuilding.total).toBe(5);
		const inSite = await json(await api(`/api/admin/reservations?place_id=${office.site._id}`));
		expect(inSite.total).toBe(5);
		const byMember = await json(await api(`/api/admin/reservations?user_id=${member._id}`));
		expect(byMember.total).toBe(4);
		const ranged = await json(
			await api(
				`/api/admin/reservations?date_from=${dates[1]}&date_to=${dates[2]}&status=confirmed`,
			),
		);
		expect(ranged.total).toBe(2);
	});

	it("counts by status and offers filter options", async () => {
		const office = await seedOffice();
		const a = await json(await bookDesk(office.desk._id, addDays(today(), 1)));
		await bookDesk(office.desk._id, addDays(today(), 2));
		await api(`/api/reservations/${a._id}`, { method: "DELETE" });
		const stats = await json(
			await api(
				`/api/admin/reservations/stats?date_from=${addDays(today(), 1)}&date_to=${addDays(today(), 2)}`,
			),
		);
		expect(stats).toEqual({ confirmed: 1, tentative: 0, cancelled: 1, total: 2 });
		const options = await json(await api("/api/admin/reservations/filter-options"));
		expect(options.floors).toEqual([{ _id: office.floor._id, name: "1" }]);
		expect(options.spaceTypes.length).toBeGreaterThan(0);
		const found = await json(await api("/api/admin/reservations/users/search?q=own"));
		expect(found.users.map((u: any) => u.email)).toContain(OWNER);
	});
});
