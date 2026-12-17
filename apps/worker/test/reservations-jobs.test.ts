import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { notifications, reservations, spaces, users } from "../src/db/schema";
import { cronTasks } from "../src/jobs/cron";
import "../src/jobs/reservations";
import { checkIn } from "../src/services/reservations/check-in";
import { createReservation } from "../src/services/reservations/create";
import {
	runAutoCheckout,
	runAutoRelease,
	runCheckInReminders,
} from "../src/services/reservations/jobs";
import { MEMBER, actorFor, bookingDeps, seedOffice } from "./fixtures";
import { db } from "./helpers";

const MINUTE = 60_000;

async function policy(spaceId: string, value: Record<string, unknown>) {
	await db.update(spaces).set({ bookingPolicy: value }).where(eq(spaces.id, spaceId));
}

const releaseAfter = (minutes: number) => ({
	check_in_required: true,
	auto_release_enabled: true,
	auto_release_minutes: minutes,
});

async function statusOf(id: string) {
	const [row] = await db.select().from(reservations).where(eq(reservations.id, id));
	return row;
}

describe("auto-release", () => {
	it("releases a desk nobody claimed, counted from the local opening time", async () => {
		for (const [tz, opening] of [
			["America/Los_Angeles", "2026-07-01T16:00:00Z"],
			["Pacific/Auckland", "2026-06-30T21:00:00Z"],
		] as const) {
			const office = await seedOffice(tz, { start: "09:00", end: "17:00" });
			await policy(office.desk._id, releaseAfter(30));
			const deps = bookingDeps();
			const booked = await createReservation(
				deps,
				await actorFor(MEMBER),
				{ space_id: office.desk._id, is_all_day: true, date: "2026-07-01" },
				new Date("2026-06-29T12:00:00Z"),
			);
			const opens = new Date(opening);
			expect(booked.auto_release_at?.toISOString()).toBe(
				new Date(opens.getTime() + 30 * MINUTE).toISOString(),
			);

			const early = await runAutoRelease(deps.env, db, new Date(opens.getTime() + 29 * MINUTE));
			expect(early.map((r) => r._id)).not.toContain(booked._id);
			const due = await runAutoRelease(deps.env, db, new Date(opens.getTime() + 31 * MINUTE));
			expect(due.map((r) => r._id)).toContain(booked._id);
			expect(await statusOf(booked._id)).toMatchObject({
				status: "cancelled",
				checkInStatus: "auto_released",
				cancellationReason: "failed_check_in",
			});
			const sent = await db
				.select()
				.from(notifications)
				.where(eq(notifications.referenceId, booked._id));
			expect(sent.some((n) => n.eventType === "reservation_released")).toBe(true);
		}
	});

	it("leaves checked-in and check-in-free bookings alone", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		await policy(office.room._id, releaseAfter(10));
		const deps = bookingDeps();
		const actor = await actorFor(MEMBER);
		const made = new Date("2026-07-01T08:00:00Z");
		const booking = (hour: number) =>
			createReservation(
				deps,
				actor,
				{
					space_id: office.room._id,
					is_all_day: false,
					date: "2026-07-01",
					start_datetime: `2026-07-01T${hour}:00:00Z`,
					end_datetime: `2026-07-01T${hour}:30:00Z`,
				},
				made,
			);
		const claimed = await booking(10);
		await checkIn(deps, actor, claimed._id, new Date("2026-07-01T10:01:00Z"));
		const free = await createReservation(
			deps,
			actor,
			{ space_id: office.desk._id, is_all_day: true, date: "2026-07-01" },
			made,
		);
		const released = await runAutoRelease(deps.env, db, new Date("2026-07-01T23:00:00Z"));
		expect(released).toHaveLength(0);
		expect((await statusOf(claimed._id))?.checkInStatus).toBe("checked_in");
		expect((await statusOf(free._id))?.status).toBe("confirmed");
		await deps.settle();
	});

	it("queues a calendar delete for released bookings on linked rooms", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		await policy(office.room._id, releaseAfter(10));
		await db
			.update(spaces)
			.set({ gcalEnabled: true, gcalCalendarId: "room@resource", gcalResourceId: "r" })
			.where(eq(spaces.id, office.room._id));
		const deps = bookingDeps();
		const booked = await createReservation(
			deps,
			await actorFor(MEMBER),
			{
				space_id: office.room._id,
				is_all_day: false,
				date: "2026-07-01",
				start_datetime: "2026-07-01T10:00:00Z",
				end_datetime: "2026-07-01T11:00:00Z",
			},
			new Date("2026-07-01T08:00:00Z"),
		);
		deps.jobs.length = 0;
		await runAutoRelease(deps.env, db, new Date("2026-07-01T10:15:00Z"));
		expect(deps.jobs).toEqual([
			{ type: "calendar.push", reservationId: booked._id, action: "delete" },
		]);
	});
});

describe("auto-checkout", () => {
	it("checks out timed bookings at their end and all-day ones after their local date", async () => {
		const office = await seedOffice("Pacific/Auckland", { start: "00:00", end: "23:59" });
		const deps = bookingDeps();
		const actor = await actorFor(MEMBER);
		const made = new Date("2026-06-30T12:00:00Z");
		const desk = await createReservation(
			deps,
			actor,
			{ space_id: office.desk._id, is_all_day: true, date: "2026-07-01" },
			made,
		);
		const room = await createReservation(
			deps,
			actor,
			{
				space_id: office.room._id,
				is_all_day: false,
				date: "2026-07-01",
				start_datetime: "2026-06-30T22:00:00Z",
				end_datetime: "2026-06-30T23:00:00Z",
			},
			made,
		);
		await checkIn(deps, actor, desk._id, new Date("2026-06-30T21:00:00Z"));
		await checkIn(deps, actor, room._id, new Date("2026-06-30T22:00:00Z"));

		// 11:30 UTC on 1 July is 23:30 on 1 July in Auckland: the desk day is not over.
		expect(await runAutoCheckout(db, new Date("2026-07-01T11:30:00Z"))).toBe(1);
		expect((await statusOf(room._id))?.checkedOutAt?.toISOString()).toBe(
			"2026-06-30T23:00:00.000Z",
		);
		expect((await statusOf(desk._id))?.checkInStatus).toBe("checked_in");
		expect(await runAutoCheckout(db, new Date("2026-07-01T12:30:00Z"))).toBe(1);
		expect((await statusOf(desk._id))?.checkInStatus).toBe("checked_out");
		await deps.settle();
	});
});

describe("check-in reminders", () => {
	it("reminds once, at the lead time the organizer chose", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		await policy(office.room._id, { check_in_required: true });
		const deps = bookingDeps();
		const actor = await actorFor(MEMBER);
		await db
			.update(users)
			.set({
				notificationPreferences: {
					eventPreferences: [],
					globalOptOut: false,
					reminderMinutes: "30",
				},
			})
			.where(eq(users.id, actor.user.id));
		const booked = await createReservation(
			deps,
			actor,
			{
				space_id: office.room._id,
				is_all_day: false,
				date: "2026-07-01",
				start_datetime: "2026-07-01T10:00:00Z",
				end_datetime: "2026-07-01T11:00:00Z",
			},
			new Date("2026-07-01T08:00:00Z"),
		);
		expect(await runCheckInReminders(deps.env, db, new Date("2026-07-01T09:20:00Z"))).toEqual([]);
		expect(await runCheckInReminders(deps.env, db, new Date("2026-07-01T09:31:00Z"))).toEqual([
			booked._id,
		]);
		expect(await runCheckInReminders(deps.env, db, new Date("2026-07-01T09:36:00Z"))).toEqual([]);
		const sent = await db
			.select()
			.from(notifications)
			.where(eq(notifications.eventType, "check_in_reminder"));
		expect(sent.filter((n) => n.channel === "in_app")).toHaveLength(1);
	});

	it("reminds about an all-day booking before the office opens", async () => {
		const office = await seedOffice("America/Los_Angeles", { start: "09:00", end: "17:00" });
		await policy(office.desk._id, { check_in_required: true });
		const deps = bookingDeps();
		const booked = await createReservation(
			deps,
			await actorFor(MEMBER),
			{ space_id: office.desk._id, is_all_day: true, date: "2026-07-01" },
			new Date("2026-06-29T12:00:00Z"),
		);
		// Opening is 16:00 UTC; the default lead is 15 minutes.
		expect(await runCheckInReminders(deps.env, db, new Date("2026-07-01T15:40:00Z"))).toEqual([]);
		expect(await runCheckInReminders(deps.env, db, new Date("2026-07-01T15:46:00Z"))).toEqual([
			booked._id,
		]);
	});

	it("does not remind about bookings without check-in", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		const deps = bookingDeps();
		await createReservation(
			deps,
			await actorFor(MEMBER),
			{
				space_id: office.room._id,
				is_all_day: false,
				date: "2026-07-01",
				start_datetime: "2026-07-01T10:00:00Z",
				end_datetime: "2026-07-01T11:00:00Z",
			},
			new Date("2026-07-01T08:00:00Z"),
		);
		expect(await runCheckInReminders(deps.env, db, new Date("2026-07-01T09:50:00Z"))).toEqual([]);
	});
});

describe("cron", () => {
	it("registers both tasks every five minutes", () => {
		const tasks = cronTasks().filter((t) => t.name.startsWith("reservations."));
		expect(tasks.map((t) => [t.name, t.everyMinutes])).toEqual([
			["reservations.auto-release", 5],
			["reservations.check-in-reminders", 5],
		]);
	});
});
