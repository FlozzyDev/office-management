import { generateQRToken } from "@app/core-domain";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { spaces } from "../src/db/schema";
import { createMultiDayReservation, createReservation } from "../src/services/reservations/create";
import { checkInViaQR } from "../src/services/reservations/qr-check-in";
import { allDayStart, bookingEnd, wallTime } from "../src/services/reservations/schedule";
import { MEMBER, actorFor, bookingDeps, seedOffice } from "./fixtures";
import { OWNER, db } from "./helpers";

const LA = "America/Los_Angeles";
const AKL = "Pacific/Auckland";
// 05:00 UTC on 1 July: still 30 June in Los Angeles, already 1 July in Auckland.
const NOW = new Date("2026-07-01T05:00:00Z");

function desk(spaceId: string, date: string) {
	return { space_id: spaceId, is_all_day: true, date };
}

describe("today is the date at the space", () => {
	it("accepts the local today and refuses the local yesterday", async () => {
		const la = await seedOffice(LA, { start: "00:00", end: "23:59" });
		const akl = await seedOffice(AKL, { start: "00:00", end: "23:59" });
		const deps = bookingDeps();
		const actor = await actorFor(MEMBER);

		expect((await createReservation(deps, actor, desk(la.desk._id, "2026-06-30"), NOW)).date).toBe(
			"2026-06-30",
		);
		await expect(
			createReservation(deps, actor, desk(akl.desk._id, "2026-06-30"), NOW),
		).rejects.toMatchObject({ code: "INVALID_DATE" });
		expect((await createReservation(deps, actor, desk(akl.desk._id, "2026-07-01"), NOW)).date).toBe(
			"2026-07-01",
		);
		await deps.settle();
	});

	it("counts the booking window from the local today", async () => {
		const la = await seedOffice(LA, { start: "00:00", end: "23:59" });
		const akl = await seedOffice(AKL, { start: "00:00", end: "23:59" });
		for (const office of [la, akl]) {
			await sameDayOnly(office.desk._id);
		}
		const deps = bookingDeps();
		const actor = await actorFor(MEMBER);
		await expect(
			createReservation(deps, actor, desk(la.desk._id, "2026-07-01"), NOW),
		).rejects.toMatchObject({ code: "TOO_FAR_IN_ADVANCE" });
		expect((await createReservation(deps, actor, desk(akl.desk._id, "2026-07-01"), NOW)).date).toBe(
			"2026-07-01",
		);
		await expect(
			createReservation(deps, actor, desk(akl.desk._id, "2026-07-02"), NOW),
		).rejects.toMatchObject({ code: "TOO_FAR_IN_ADVANCE" });
		await deps.settle();
	});

	it("finds the QR booking for the local today", async () => {
		for (const [tz, date] of [
			[LA, "2026-06-30"],
			[AKL, "2026-07-01"],
		] as const) {
			const office = await seedOffice(tz, { start: "00:00", end: "23:59" });
			const deps = bookingDeps();
			const actor = await actorFor(MEMBER);
			await createReservation(deps, actor, desk(office.desk._id, date), NOW);
			const token = await generateQRToken(
				{ orgId: "office", resourceId: office.desk._id, version: 0 },
				"test-qr-secret",
			);
			const result = await checkInViaQR(deps, actor, token, NOW);
			expect(result.success, tz).toBe(true);
			await deps.settle();
		}
	});
});

describe("local wall times", () => {
	it("books a multi-day meeting at the same local time across a daylight saving change", async () => {
		const office = await seedOffice(LA, { start: "00:00", end: "23:59" });
		const deps = bookingDeps();
		const made = await createMultiDayReservation(
			deps,
			await actorFor(MEMBER),
			{
				space_id: office.room._id,
				is_all_day: false,
				dates: ["2026-03-06", "2026-03-09"],
				start_time: "09:00:00.000",
				end_time: "10:00:00.000",
			},
			new Date("2026-03-01T00:00:00Z"),
		);
		expect(made.map((r) => r.start_datetime?.toISOString())).toEqual([
			"2026-03-06T17:00:00.000Z",
			"2026-03-09T16:00:00.000Z",
		]);
		expect(made.map((r) => r.date)).toEqual(["2026-03-06", "2026-03-09"]);
		await deps.settle();
	});

	it("reads a time ending in Z as UTC", () => {
		expect(wallTime("2026-07-01", "09:00:00.000Z", AKL).toISOString()).toBe(
			"2026-07-01T09:00:00.000Z",
		);
		expect(wallTime("2026-07-01", "09:00", AKL).toISOString()).toBe("2026-06-30T21:00:00.000Z");
	});

	it("starts an all-day booking at opening time and ends it at local midnight", () => {
		const hours = {
			timezone: AKL,
			inherits: false,
			exceptions: [
				{
					date: "2026-07-02",
					type: "modified" as const,
					description: "Late",
					start: "11:00",
					end: "15:00",
				},
			],
			schedule: {
				sunday: { isOpen: false },
				monday: { isOpen: true, start: "07:30", end: "17:00" },
				tuesday: { isOpen: true, start: "07:30", end: "17:00" },
				wednesday: { isOpen: true, start: "07:30", end: "17:00" },
				thursday: { isOpen: true, start: "07:30", end: "17:00" },
				friday: { isOpen: true, start: "07:30", end: "17:00" },
				saturday: { isOpen: false },
			},
		};
		expect(allDayStart(hours, AKL, "2026-07-01").toISOString()).toBe("2026-06-30T19:30:00.000Z");
		expect(allDayStart(hours, AKL, "2026-07-02").toISOString()).toBe("2026-07-01T23:00:00.000Z");
		// Closed days fall back to 08:00.
		expect(allDayStart(hours, AKL, "2026-07-05").toISOString()).toBe("2026-07-04T20:00:00.000Z");
		expect(bookingEnd({ is_all_day: true, date: "2026-07-01" }, LA).toISOString()).toBe(
			"2026-07-02T07:00:00.000Z",
		);
	});

	it("names conflicting times in the space's timezone", async () => {
		const office = await seedOffice(LA, { start: "00:00", end: "23:59" });
		const deps = bookingDeps();
		const room = (start: string, end: string) => ({
			space_id: office.room._id,
			is_all_day: false,
			date: "2026-07-01",
			start_datetime: start,
			end_datetime: end,
		});
		const made = new Date("2026-06-30T00:00:00Z");
		await createReservation(
			deps,
			await actorFor(OWNER),
			room("2026-07-01T16:00:00Z", "2026-07-01T17:00:00Z"),
			made,
		);
		await expect(
			createReservation(
				deps,
				await actorFor(MEMBER),
				room("2026-07-01T16:30:00Z", "2026-07-01T17:30:00Z"),
				made,
			),
		).rejects.toThrow(/9:00\sAM - 10:00\sAM on Wed, Jul 1, 2026/);
		await deps.settle();
	});
});

async function sameDayOnly(spaceId: string) {
	await db
		.update(spaces)
		.set({ bookingPolicy: { booking_window_enabled: true, booking_window_days: 0 } })
		.where(eq(spaces.id, spaceId));
}
