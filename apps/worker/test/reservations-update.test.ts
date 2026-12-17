import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { newId } from "../src/db/ids";
import { reservations, spaces } from "../src/db/schema";
import { addDays, todayIn } from "../src/lib/time";
import { updateReservation } from "../src/services/reservations/update";
import {
	ADMIN_TZ,
	MEMBER,
	actorFor,
	bookDesk,
	bookRoom,
	bookingDeps,
	seedFloor,
	seedOffice,
	seedSpace,
	seedUser,
} from "./fixtures";
import { OWNER, api, db, json } from "./helpers";

const today = () => todayIn(ADMIN_TZ);
const HOUR = 3_600_000;

function put(id: string, body: object, as?: string) {
	return api(`/api/reservations/${id}`, { method: "PUT", body, as });
}

describe("editing a booking", () => {
	it("changes the title without touching the slot", async () => {
		const office = await seedOffice();
		const booked = await json(await bookDesk(office.desk._id, addDays(today(), 1), MEMBER));
		const res = await put(booked._id, { title: "Focus day" }, MEMBER);
		expect(res.status).toBe(200);
		const updated = await json(res);
		expect(updated.title).toBe("Focus day");
		expect(updated.sequence).toBe(1);
	});

	it("moves a meeting to a free time and refuses a taken one", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		const base = new Date(`${addDays(todayIn("UTC"), 2)}T09:00:00Z`);
		const date = todayIn("UTC", base);
		const mine = await json(await bookRoom(office.room._id, base, 60, date, MEMBER));
		await bookRoom(office.room._id, new Date(base.getTime() + 2 * HOUR), 60, date, OWNER);

		const later = new Date(base.getTime() + HOUR);
		const moved = await put(
			mine._id,
			{
				start_datetime: later.toISOString(),
				end_datetime: new Date(later.getTime() + HOUR).toISOString(),
			},
			MEMBER,
		);
		expect(moved.status).toBe(200);

		// Extending into the next meeting is refused.
		const extended = await put(
			mine._id,
			{ end_datetime: new Date(later.getTime() + 2 * HOUR).toISOString() },
			MEMBER,
		);
		expect(extended.status).toBe(409);
		expect((await json(extended)).error.code).toBe("CONFLICT");
	});

	it("moves a booking to a space on another floor", async () => {
		const office = await seedOffice();
		const floor2 = await seedFloor(office.building._id);
		const far = await seedSpace(floor2._id, { label: "D9" });
		const booked = await json(await bookDesk(office.desk._id, addDays(today(), 1), MEMBER));
		const res = await put(booked._id, { space_id: far._id }, MEMBER);
		expect(res.status).toBe(200);
		const moved = await json(res);
		expect(moved.space_id).toBe(far._id);
		expect(moved.place_id).toBe(floor2._id);
		// The old desk is free again.
		expect((await bookDesk(office.desk._id, addDays(today(), 1), OWNER)).status).toBe(201);
	});

	it("lets only one of two moves onto the same desk on another floor win", async () => {
		const office = await seedOffice();
		const floor2 = await seedFloor(office.building._id);
		const target = await seedSpace(floor2._id, { label: "D9" });
		const other = await seedSpace(office.floor._id, { label: "D2" });
		const date = addDays(today(), 1);
		const a = await json(await bookDesk(office.desk._id, date, MEMBER));
		const b = await json(await bookDesk(other._id, date, OWNER));
		const [one, two] = await Promise.all([
			put(a._id, { space_id: target._id }, MEMBER),
			put(b._id, { space_id: target._id }, OWNER),
		]);
		expect([one.status, two.status].sort()).toEqual([200, 409]);
		const onTarget = await db
			.select()
			.from(reservations)
			.where(eq(reservations.spaceId, target._id));
		expect(onTarget).toHaveLength(1);
	});

	it("refuses to edit a cancelled or finished booking", async () => {
		const office = await seedOffice();
		const booked = await json(await bookDesk(office.desk._id, addDays(today(), 1), MEMBER));
		await api(`/api/reservations/${booked._id}`, { method: "DELETE", as: MEMBER });
		const cancelled = await put(booked._id, { title: "x" }, MEMBER);
		expect(cancelled.status).toBe(422);
		expect((await json(cancelled)).error.code).toBe("CANNOT_EDIT_CANCELLED");

		const member = await seedUser(MEMBER);
		const id = newId();
		await db.insert(reservations).values({
			id,
			icalUid: "past",
			spaceId: office.desk._id,
			spaceTypeId: office.desk.space_type_id,
			placeId: office.floor._id,
			createdBy: member._id,
			title: "Old",
			isAllDay: true,
			date: addDays(today(), -2),
			status: "confirmed",
			organizerUserId: member._id,
			organizerEmail: MEMBER,
			checkInRequired: false,
			checkInStatus: "not_required",
		});
		const past = await put(id, { title: "y" }, MEMBER);
		expect(past.status).toBe(422);
		expect((await json(past)).error.code).toBe("CANNOT_EDIT_PAST");
	});

	it("moves auto-release with the booking", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		await db
			.update(spaces)
			.set({
				bookingPolicy: {
					check_in_required: true,
					auto_release_enabled: true,
					auto_release_minutes: 15,
				},
			})
			.where(eq(spaces.id, office.room._id));
		const start = new Date(`${addDays(todayIn("UTC"), 3)}T10:00:00Z`);
		const booked = await json(
			await bookRoom(office.room._id, start, 60, todayIn("UTC", start), MEMBER),
		);
		expect(booked.auto_release_at).toBe(new Date(start.getTime() + 15 * 60_000).toISOString());
		const later = new Date(start.getTime() + 2 * HOUR);
		const deps = bookingDeps();
		const moved = await updateReservation(deps, await actorFor(MEMBER), booked._id, {
			start_datetime: later.toISOString(),
			end_datetime: new Date(later.getTime() + HOUR).toISOString(),
		});
		expect(moved.auto_release_at?.toISOString()).toBe(
			new Date(later.getTime() + 15 * 60_000).toISOString(),
		);
		await deps.settle();
	});
});

describe("admin reassignment", () => {
	it("warns about access, then reassigns on override", async () => {
		const office = await seedOffice();
		const member = await seedUser(MEMBER);
		const owner = await seedUser(OWNER);
		const booked = await json(await bookDesk(office.desk._id, addDays(today(), 1), OWNER));
		await db
			.update(spaces)
			.set({
				restrictToAssignments: true,
				assignments: [
					{
						assignment_id: "a",
						user_ids: [owner._id],
						user_group_ids: [],
						user_department_ids: [],
					},
				],
			})
			.where(eq(spaces.id, office.desk._id));

		const check = await json(
			await api(`/api/admin/reservations/${booked._id}/validate-reassign-user`, {
				body: { user_id: member._id },
			}),
		);
		expect(check.valid).toBe(false);
		expect(check.warnings[0].code).toBe("no_space_access");

		const refused = await api(`/api/admin/reservations/${booked._id}/reassign-user`, {
			body: { user_id: member._id },
		});
		expect(refused.status).toBe(409);

		const done = await api(`/api/admin/reservations/${booked._id}/reassign-user`, {
			body: { user_id: member._id, override: true },
		});
		expect(done.status).toBe(200);
		const body = await json(done);
		expect(body.reservation.organizer.user_id).toBe(member._id);
		expect(body.warnings[0].code).toBe("no_space_access");
	});

	it("refuses to give someone a second hold on the same space", async () => {
		const office = await seedOffice();
		await db.update(spaces).set({ slots: 2 }).where(eq(spaces.id, office.desk._id));
		const member = await seedUser(MEMBER);
		const date = addDays(today(), 1);
		const ownerBooking = await json(await bookDesk(office.desk._id, date, OWNER));
		await bookDesk(office.desk._id, date, MEMBER);
		const res = await api(`/api/admin/reservations/${ownerBooking._id}/reassign-user`, {
			body: { user_id: member._id, override: true },
		});
		expect(res.status).toBe(400);
		expect((await json(res)).error).toContain("already has a booking");
	});

	it("moves bookings to another space and skips the ones that do not fit", async () => {
		const office = await seedOffice();
		const floor2 = await seedFloor(office.building._id);
		const target = await seedSpace(floor2._id, { label: "D9" });
		const other = await seedSpace(office.floor._id, { label: "D2" });
		const date = addDays(today(), 1);
		const a = await json(await bookDesk(office.desk._id, date, MEMBER));
		const b = await json(await bookDesk(other._id, date, OWNER));
		const res = await api("/api/admin/reservations/bulk/reassign-space", {
			method: "PATCH",
			body: { ids: [a._id, b._id, "bbbbbbbbbbbbbbbbbbbbbbbb"], space_id: target._id },
		});
		const body = await json(res);
		expect(body.updated).toBe(1);
		expect(body.skipped).toEqual(
			expect.arrayContaining([
				{ id: b._id, reason: "full" },
				{ id: "bbbbbbbbbbbbbbbbbbbbbbbb", reason: "not_found" },
			]),
		);
		const [moved] = await db.select().from(reservations).where(eq(reservations.id, a._id));
		expect(moved?.placeId).toBe(floor2._id);
	});
});
