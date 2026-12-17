import { generateQRToken } from "@app/core-domain";
import { and, eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { reservations, spaces, userDailyStatus } from "../src/db/schema";
import { addDays, todayIn } from "../src/lib/time";
import { checkIn, checkOut } from "../src/services/reservations/check-in";
import { createReservation } from "../src/services/reservations/create";
import { runAutoRelease } from "../src/services/reservations/jobs";
import {
	MEMBER,
	actorFor,
	bookDesk,
	bookRoom,
	bookingDeps,
	seedOffice,
	seedUser,
} from "./fixtures";
import { OWNER, api, db, json } from "./helpers";

const MINUTE = 60_000;
const SECRET = "test-qr-secret";

async function requireCheckIn(spaceId: string, releaseMinutes?: number) {
	await db
		.update(spaces)
		.set({
			bookingPolicy: {
				check_in_required: true,
				check_in_window_minutes: 30,
				...(releaseMinutes
					? { auto_release_enabled: true, auto_release_minutes: releaseMinutes }
					: {}),
			},
		})
		.where(eq(spaces.id, spaceId));
}

function qrToken(spaceId: string, version = 0) {
	return generateQRToken({ orgId: "office", resourceId: spaceId, version }, SECRET);
}

describe("checking in and out", () => {
	it("checks in during the window and marks the person in the office", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		const member = await seedUser(MEMBER);
		const date = todayIn("UTC");
		const booked = await json(await bookDesk(office.desk._id, date, MEMBER));
		const res = await api(`/api/reservations/${booked._id}/check-in`, { as: MEMBER, body: {} });
		expect(res.status).toBe(200);
		const body = await json(res);
		expect(body.success).toBe(true);
		expect(body.checked_in_at).toBeTruthy();
		const [status] = await db
			.select()
			.from(userDailyStatus)
			.where(and(eq(userDailyStatus.userId, member._id), eq(userDailyStatus.date, date)));
		expect(status).toMatchObject({ status: "in_office", source: "check_in" });

		const again = await api(`/api/reservations/${booked._id}/check-in`, { as: MEMBER, body: {} });
		expect(again.status).toBe(409);
		expect((await json(again)).error.code).toBe("ALREADY_CHECKED_IN");
	});

	it("refuses an early check-in with the opening time in the office's timezone", async () => {
		const office = await seedOffice("America/Los_Angeles", { start: "00:00", end: "23:59" });
		await requireCheckIn(office.room._id);
		const deps = bookingDeps();
		const actor = await actorFor(MEMBER);
		const now = new Date("2026-07-01T15:00:00Z"); // 08:00 in Los Angeles
		const booked = await createReservation(
			deps,
			actor,
			{
				space_id: office.room._id,
				is_all_day: false,
				date: "2026-07-01",
				start_datetime: "2026-07-01T17:00:00Z",
				end_datetime: "2026-07-01T18:00:00Z",
			},
			now,
		);
		const early = checkIn(deps, actor, booked._id, now);
		await expect(early).rejects.toMatchObject({ code: "CHECK_IN_TOO_EARLY" });
		await expect(early).rejects.toThrow(/9:30\sAM/);

		const late = checkIn(deps, actor, booked._id, new Date("2026-07-01T18:05:00Z"));
		await expect(late).rejects.toMatchObject({ code: "CHECK_IN_TOO_LATE" });

		const ok = await checkIn(deps, actor, booked._id, new Date("2026-07-01T16:45:00Z"));
		expect(ok.check_in_status).toBe("checked_in");
		await deps.settle();
	});

	it("ends a timed booking at check-out so the room is free again", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		const deps = bookingDeps();
		const actor = await actorFor(MEMBER);
		const now = new Date("2026-07-01T10:10:00Z");
		const booked = await createReservation(
			deps,
			actor,
			{
				space_id: office.room._id,
				is_all_day: false,
				date: "2026-07-01",
				start_datetime: "2026-07-01T10:00:00Z",
				end_datetime: "2026-07-01T12:00:00Z",
			},
			now,
		);
		await expect(checkOut(deps, actor, booked._id, now)).rejects.toMatchObject({
			code: "NOT_CHECKED_IN",
		});
		await checkIn(deps, actor, booked._id, now);
		const out = await checkOut(deps, actor, booked._id, new Date("2026-07-01T10:40:00Z"));
		expect(out.check_in_status).toBe("checked_out");
		expect(out.end_datetime?.toISOString()).toBe("2026-07-01T10:40:00.000Z");

		const next = await createReservation(
			deps,
			await actorFor(OWNER),
			{
				space_id: office.room._id,
				is_all_day: false,
				date: "2026-07-01",
				start_datetime: "2026-07-01T11:00:00Z",
				end_datetime: "2026-07-01T12:00:00Z",
			},
			new Date("2026-07-01T10:41:00Z"),
		);
		expect(next.status).toBe("confirmed");
		await deps.settle();
	});

	it("lets exactly one of a check-in and the auto-release win", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		await requireCheckIn(office.room._id, 10);
		const deps = bookingDeps();
		const actor = await actorFor(MEMBER);
		for (let i = 0; i < 6; i++) {
			const start = new Date(`2026-07-0${i + 1}T10:00:00Z`);
			const booked = await createReservation(
				deps,
				actor,
				{
					space_id: office.room._id,
					is_all_day: false,
					date: `2026-07-0${i + 1}`,
					start_datetime: start.toISOString(),
					end_datetime: new Date(start.getTime() + 60 * MINUTE).toISOString(),
				},
				new Date(start.getTime() - 60 * MINUTE),
			);
			const now = new Date(start.getTime() + 12 * MINUTE);
			const [checkedIn, released] = await Promise.allSettled([
				checkIn(deps, actor, booked._id, now),
				runAutoRelease(deps.env, db, now),
			]);
			const [row] = await db.select().from(reservations).where(eq(reservations.id, booked._id));
			if (checkedIn.status === "fulfilled") {
				expect(row).toMatchObject({ status: "confirmed", checkInStatus: "checked_in" });
				expect(released.status === "fulfilled" && released.value.map((r) => r._id)).not.toContain(
					booked._id,
				);
			} else {
				expect(row).toMatchObject({ status: "cancelled", checkInStatus: "auto_released" });
				expect(checkedIn.reason).toMatchObject({ code: "RESERVATION_CANCELLED" });
			}
		}
		await deps.settle();
	});

	it("keeps other people from checking in to your booking", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		const booked = await json(await bookDesk(office.desk._id, todayIn("UTC"), OWNER));
		const res = await api(`/api/reservations/${booked._id}/check-in`, { as: MEMBER, body: {} });
		expect(res.status).toBe(403);
		expect((await json(res)).error.code).toBe("CHECK_IN_PERMISSION_DENIED");
	});
});

describe("QR check-in", () => {
	it("checks you in to your booking of the scanned space", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		await bookDesk(office.desk._id, todayIn("UTC"), MEMBER);
		const res = await api("/api/qr-checkin/verify", {
			as: MEMBER,
			body: { token: await qrToken(office.desk._id) },
		});
		expect(res.status).toBe(200);
		const body = await json(res);
		expect(body.success).toBe(true);
		expect(body.spaceInfo).toMatchObject({ spaceId: office.desk._id, floorName: "1" });
	});

	it("explains a scan with no booking, an old code and a bad token", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		const none = await api("/api/qr-checkin/verify", {
			as: MEMBER,
			body: { token: await qrToken(office.desk._id) },
		});
		expect(none.status).toBe(404);
		const noneBody = await json(none);
		expect(noneBody.error.code).toBe("QR_NO_RESERVATION");
		expect(noneBody.spaceInfo.spaceName).toBe("D1");

		await db.update(spaces).set({ qrVersion: 1 }).where(eq(spaces.id, office.desk._id));
		const old = await api("/api/qr-checkin/verify", {
			as: MEMBER,
			body: { token: await qrToken(office.desk._id, 0) },
		});
		expect(old.status).toBe(400);
		expect((await json(old)).error.code).toBe("QR_TOKEN_REVOKED");

		const bad = await api("/api/qr-checkin/verify", { as: MEMBER, body: { token: "nope" } });
		expect((await json(bad)).error.code).toBe("QR_TOKEN_INVALID");
	});

	it("asks which booking when there are several, then checks in the chosen one", async () => {
		const office = await seedOffice("UTC", { start: "00:00", end: "23:59" });
		const today = todayIn("UTC");
		const soon = new Date(Date.now() + 10 * MINUTE);
		const first = await json(await bookRoom(office.room._id, soon, 30, today, MEMBER));
		const later = new Date(soon.getTime() + 40 * MINUTE);
		if (todayIn("UTC", later) !== today) return;
		await bookRoom(office.room._id, later, 30, today, MEMBER);
		const token = await qrToken(office.room._id);
		const res = await api("/api/qr-checkin/verify", { as: MEMBER, body: { token } });
		const body = await json(res);
		expect(res.status).toBe(200);
		expect(body.error.code).toBe("QR_MULTIPLE_RESERVATIONS");
		expect(body.disambiguate).toHaveLength(2);
		const chosen = await api("/api/qr-checkin/verify-select", {
			as: MEMBER,
			body: { token, reservationId: first._id },
		});
		expect((await json(chosen)).success).toBe(true);
	});

	it("looks a space up by its printed code", async () => {
		const office = await seedOffice();
		const { shortCode } = await json(await api(`/api/qr-codes/space/${office.desk._id}`));
		const res = await api("/api/qr-checkin/short-code", { as: MEMBER, body: { shortCode } });
		const body = await json(res);
		expect(body.valid).toBe(true);
		const info = await json(
			await api("/api/qr-checkin/info", { as: MEMBER, body: { token: body.token } }),
		);
		expect(info.spaceInfo.spaceId).toBe(office.desk._id);
	});

	it("uses today at the space when the space is far from UTC", async () => {
		// A booking for the local today must be found whatever the UTC date is.
		for (const tz of ["Pacific/Auckland", "America/Los_Angeles"]) {
			const office = await seedOffice(tz, { start: "00:00", end: "23:59" });
			await bookDesk(office.desk._id, todayIn(tz), MEMBER);
			await bookDesk(office.desk._id, addDays(todayIn(tz), 1), MEMBER);
			const res = await api("/api/qr-checkin/verify", {
				as: MEMBER,
				body: { token: await qrToken(office.desk._id) },
			});
			expect((await json(res)).success).toBe(true);
		}
	});
});
