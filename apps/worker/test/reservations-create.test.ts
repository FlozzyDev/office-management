import { BOOKING_POLICY_DEFAULTS, type BookingPolicyFields } from "@app/core-domain";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { reservations, spaces, users } from "../src/db/schema";
import { addDays, todayIn } from "../src/lib/time";
import { ReservationError } from "../src/services/reservations/errors";
import {
	validateBookingMode,
	validateBookingWindow,
	validateDuration,
} from "../src/services/reservations/validation";
import { ADMIN_TZ, DESK_TYPE, MEMBER, bookDesk, bookRoom, seedOffice, seedUser } from "./fixtures";
import { OWNER, api, db, json } from "./helpers";
import { spyEnv } from "./notification-fixtures";

const today = () => todayIn(ADMIN_TZ);

async function setPolicy(spaceId: string, policy: Partial<BookingPolicyFields>) {
	await db.update(spaces).set({ bookingPolicy: policy }).where(eq(spaces.id, spaceId));
}

function code(body: any): string | undefined {
	return body?.error?.code;
}

describe("creating a booking", () => {
	it("books a desk for the day with a default title", async () => {
		const office = await seedOffice();
		const date = addDays(today(), 3);
		const res = await bookDesk(office.desk._id, date, MEMBER);
		expect(res.status).toBe(201);
		const booked = await json(res);
		expect(booked).toMatchObject({
			space_id: office.desk._id,
			place_id: office.floor._id,
			date,
			is_all_day: true,
			status: "confirmed",
			source: "app",
			title: "Member's Reservation",
			check_in_status: "not_required",
			sync_status: "not_linked",
		});
		expect(booked._id).toMatch(/^[0-9a-f]{24}$/);
		expect(booked.organizer.email).toBe(MEMBER);
	});

	it("files a timed booking under the local date it starts on", async () => {
		const office = await seedOffice("Pacific/Auckland", { start: "00:00", end: "23:59" });
		// 20:00 UTC is 09:00 the next morning in Auckland.
		const start = new Date(`${addDays(todayIn("UTC"), 5)}T20:00:00Z`);
		const res = await bookRoom(office.room._id, start, 60, "1999-01-01");
		expect(res.status).toBe(201);
		expect((await json(res)).date).toBe(todayIn("Pacific/Auckland", start));
	});

	it("refuses a desk someone already holds, naming the booking", async () => {
		const office = await seedOffice();
		const date = addDays(today(), 2);
		await bookDesk(office.desk._id, date, OWNER, { title: "Owner day" });
		const res = await bookDesk(office.desk._id, date, MEMBER);
		expect(res.status).toBe(409);
		const body = await json(res);
		expect(code(body)).toBe("CONFLICT");
		expect(body.error.message).toContain("Owner day");
		expect(body.error.details.conflicting_title).toBe("Owner day");
	});

	it("reports a missing, switched off or unreservable space", async () => {
		const office = await seedOffice();
		const date = addDays(today(), 1);
		const missing = await bookDesk("aaaaaaaaaaaaaaaaaaaaaaaa", date);
		expect(missing.status).toBe(404);
		expect(code(await json(missing))).toBe("SPACE_NOT_FOUND");

		await db.update(spaces).set({ isActive: false }).where(eq(spaces.id, office.desk._id));
		const off = await bookDesk(office.desk._id, date);
		expect(off.status).toBe(422);
		expect(code(await json(off))).toBe("SPACE_NOT_ACTIVE");

		await db
			.update(spaces)
			.set({ isActive: true, isReservable: false })
			.where(eq(spaces.id, office.desk._id));
		const closed = await bookDesk(office.desk._id, date);
		expect(code(await json(closed))).toBe("SPACE_NOT_RESERVABLE");
	});

	it("applies the booking mode, duration and window of the space's policy", async () => {
		const office = await seedOffice();
		const date = addDays(today(), 1);
		await setPolicy(office.room._id, {
			allowed_booking_modes: "timed_only",
			min_duration_minutes: 30,
			max_duration_minutes: 120,
			booking_window_enabled: true,
			booking_window_days: 7,
		});
		const allDay = await bookDesk(office.room._id, date);
		expect(code(await json(allDay))).toBe("INVALID_BOOKING_MODE");

		const start = new Date(Date.now() + 26 * 3_600_000);
		const short = await bookRoom(office.room._id, start, 15, date);
		expect(short.status).toBe(422);
		expect(code(await json(short))).toBe("DURATION_TOO_SHORT");
		const long = await bookRoom(office.room._id, start, 180, date);
		expect(code(await json(long))).toBe("DURATION_TOO_LONG");

		const far = new Date(Date.now() + 10 * 86_400_000);
		const tooFar = await bookRoom(office.room._id, far, 60, date);
		expect(code(await json(tooFar))).toBe("TOO_FAR_IN_ADVANCE");
	});

	it("refuses days the office is closed", async () => {
		const office = await seedOffice();
		const date = addDays(today(), 4);
		await api(`/api/places/${office.site._id}/exceptions`, {
			body: { date, type: "closed", description: "Holiday" },
		});
		const res = await bookDesk(office.desk._id, date);
		expect(res.status).toBe(400);
		const body = await json(res);
		expect(code(body)).toBe("SITE_CLOSED");
		expect(body.error.message).toBe("Office is closed: Holiday");
	});

	it("refuses a date that is already over", async () => {
		const office = await seedOffice();
		const res = await bookDesk(office.desk._id, addDays(today(), -1));
		expect(code(await json(res))).toBe("INVALID_DATE");
	});

	it("enforces the organizer's daily allowance", async () => {
		const office = await seedOffice();
		const member = await seedUser(MEMBER);
		const second = await seedSpace2(office.floor._id);
		const date = addDays(today(), 2);

		await db
			.update(users)
			.set({ bookingAllowances: { [DESK_TYPE]: 0 } })
			.where(eq(users.id, member._id));
		const none = await bookDesk(office.desk._id, date, MEMBER);
		expect(none.status).toBe(422);
		expect(code(await json(none))).toBe("BOOKING_NOT_ALLOWED");

		await db
			.update(users)
			.set({ bookingAllowances: { [DESK_TYPE]: 1 } })
			.where(eq(users.id, member._id));
		expect((await bookDesk(office.desk._id, date, MEMBER)).status).toBe(201);
		const over = await bookDesk(second._id, date, MEMBER);
		expect(over.status).toBe(422);
		expect(code(await json(over))).toBe("DAILY_RESERVATION_LIMIT");
	});

	it("books for someone else only with book_for_others", async () => {
		const office = await seedOffice();
		const member = await seedUser(MEMBER);
		const owner = await seedUser(OWNER);
		const date = addDays(today(), 2);

		const denied = await bookDesk(office.desk._id, date, MEMBER, { organizer_user_id: owner._id });
		expect(denied.status).toBe(403);
		expect(code(await json(denied))).toBe("DELEGATE_PERMISSION_DENIED");

		const res = await bookDesk(office.desk._id, date, OWNER, { organizer_user_id: member._id });
		expect(res.status).toBe(201);
		const booked = await json(res);
		expect(booked.organizer.user_id).toBe(member._id);
		expect(booked.created_by).toBe(owner._id);
		expect(booked.created_by_user.email).toBe(OWNER);
	});

	it("refuses to book for a suspended person", async () => {
		const office = await seedOffice();
		const member = await seedUser(MEMBER);
		await db.update(users).set({ status: "suspended" }).where(eq(users.id, member._id));
		const res = await bookDesk(office.desk._id, addDays(today(), 2), OWNER, {
			organizer_user_id: member._id,
		});
		expect(res.status).toBe(403);
		expect(code(await json(res))).toBe("ORGANIZER_NOT_ACTIVE");
	});

	it("refuses a space restricted to other people", async () => {
		const office = await seedOffice();
		const owner = await seedUser(OWNER);
		await db
			.update(spaces)
			.set({
				restrictToAssignments: true,
				assignments: [
					{
						assignment_id: "a1",
						user_ids: [owner._id],
						user_group_ids: [],
						user_department_ids: [],
					},
				],
			})
			.where(eq(spaces.id, office.desk._id));
		const date = addDays(today(), 2);
		const res = await bookDesk(office.desk._id, date, MEMBER);
		expect(res.status).toBe(403);
		expect(code(await json(res))).toBe("ACCESS_DENIED");
		expect((await bookDesk(office.desk._id, date, OWNER)).status).toBe(201);
	});

	it("arms auto-release from the office's opening time for an all-day booking", async () => {
		const office = await seedOffice("America/Los_Angeles", { start: "09:00" });
		await setPolicy(office.desk._id, {
			check_in_required: true,
			auto_release_enabled: true,
			auto_release_minutes: 30,
		});
		const date = addDays(todayIn("America/Los_Angeles"), 3);
		const booked = await json(await bookDesk(office.desk._id, date));
		expect(booked.check_in_status).toBe("pending");
		// 09:30 in Los Angeles is 16:30 or 17:30 UTC, depending on daylight time.
		const release = new Date(booked.auto_release_at);
		const local = new Intl.DateTimeFormat("en-GB", {
			timeZone: "America/Los_Angeles",
			hour: "2-digit",
			minute: "2-digit",
		}).format(release);
		expect(local).toBe("09:30");
		expect(todayIn("America/Los_Angeles", release)).toBe(date);
	});

	it("marks a booking on a calendar-linked room for pushing", async () => {
		const office = await seedOffice();
		await db
			.update(spaces)
			.set({ gcalEnabled: true, gcalCalendarId: "room@resource", gcalResourceId: "r1" })
			.where(eq(spaces.id, office.room._id));
		const { env, jobs } = spyEnv();
		const start = new Date(Date.now() + 26 * 3_600_000);
		const res = await api("/api/reservations", {
			env: { JOBS: env.JOBS },
			body: {
				space_id: office.room._id,
				is_all_day: false,
				date: todayIn(ADMIN_TZ, start),
				start_datetime: start.toISOString(),
				end_datetime: new Date(start.getTime() + 3_600_000).toISOString(),
			},
		});
		const booked = await json(res);
		expect(booked.sync_status).toBe("pending");
		expect(jobs).toContainEqual({
			type: "calendar.push",
			reservationId: booked._id,
			action: "create",
		});
	});

	it("keeps attendees, without the organizer or duplicates", async () => {
		const office = await seedOffice();
		const start = new Date(Date.now() + 26 * 3_600_000);
		const booked = await json(
			await bookRoom(office.room._id, start, 60, todayIn(ADMIN_TZ, start), OWNER, {
				attendees: [
					{ email: OWNER, response_status: "accepted" },
					{ email: "a@example.com", response_status: "needs_action" },
					{ email: "A@example.com", response_status: "needs_action" },
					{ email: "b@example.com", response_status: "tentative" },
				],
			}),
		);
		expect(booked.attendees.map((a: any) => a.email)).toEqual(["a@example.com", "b@example.com"]);
	});
});

describe("multi-day booking", () => {
	it("books every date in one go", async () => {
		const office = await seedOffice();
		const dates = [1, 2, 3].map((n) => addDays(today(), n));
		const res = await api("/api/reservations/multi-day", {
			as: MEMBER,
			body: { space_id: office.desk._id, is_all_day: true, dates },
		});
		expect(res.status).toBe(201);
		const body = await json(res);
		expect(body.reservations.map((r: any) => r.date)).toEqual(dates);
	});

	it("books none of the dates when one is taken, and names it", async () => {
		const office = await seedOffice();
		const dates = [1, 2, 3].map((n) => addDays(today(), n));
		await bookDesk(office.desk._id, dates[1] as string, OWNER);
		const res = await api("/api/reservations/multi-day", {
			as: MEMBER,
			body: { space_id: office.desk._id, is_all_day: true, dates },
		});
		expect(res.status).toBe(409);
		const body = await json(res);
		expect(code(body)).toBe("CONFLICT");
		expect(body.conflicting_dates).toEqual([dates[1]]);
		const member = await seedUser(MEMBER);
		expect(
			await db.select().from(reservations).where(eq(reservations.organizerUserId, member._id)),
		).toHaveLength(0);
	});

	it("checks the window and closed days on every date", async () => {
		const office = await seedOffice();
		await setPolicy(office.desk._id, { booking_window_enabled: true, booking_window_days: 3 });
		const res = await api("/api/reservations/multi-day", {
			body: {
				space_id: office.desk._id,
				is_all_day: true,
				dates: [addDays(today(), 1), addDays(today(), 9)],
			},
		});
		expect(code(await json(res))).toBe("TOO_FAR_IN_ADVANCE");
	});

	it("needs times for a timed booking", async () => {
		const office = await seedOffice();
		const res = await api("/api/reservations/multi-day", {
			body: { space_id: office.room._id, is_all_day: false, dates: [addDays(today(), 1)] },
		});
		expect(res.status).toBe(400);
		expect(code(await json(res))).toBe("INVALID_INPUT");
	});
});

async function seedSpace2(floorId: string) {
	return json(
		await api("/api/spaces", {
			body: { place_id: floorId, space_type_id: DESK_TYPE, label: "D2" },
		}),
	);
}

// Rules carried over from the earlier service tests.
describe("booking rules", () => {
	const policy = (over: Partial<BookingPolicyFields> = {}) => ({
		...BOOKING_POLICY_DEFAULTS,
		...over,
	});
	const refused = (fn: () => void) => {
		try {
			fn();
		} catch (err) {
			return err instanceof ReservationError ? err.code : "other";
		}
		return null;
	};
	const at = (iso: string) => new Date(iso);

	it("checks the booking mode", () => {
		expect(refused(() => validateBookingMode(true, policy(), "D1"))).toBeNull();
		expect(refused(() => validateBookingMode(false, policy(), "D1"))).toBeNull();
		const allDayOnly = policy({ allowed_booking_modes: "all_day_only" });
		expect(refused(() => validateBookingMode(true, allDayOnly, "D1"))).toBeNull();
		expect(refused(() => validateBookingMode(false, allDayOnly, "D1"))).toBe(
			"INVALID_BOOKING_MODE",
		);
		const timedOnly = policy({ allowed_booking_modes: "timed_only" });
		expect(refused(() => validateBookingMode(false, timedOnly, "R1"))).toBeNull();
		expect(refused(() => validateBookingMode(true, timedOnly, "R1"))).toBe("INVALID_BOOKING_MODE");
	});

	it("checks the duration, limits included", () => {
		const p = policy({ min_duration_minutes: 30, max_duration_minutes: 120 });
		const start = at("2026-06-01T09:00:00Z");
		const plus = (m: number) => new Date(start.getTime() + m * 60_000);
		expect(refused(() => validateDuration(start, plus(60), p, "R1"))).toBeNull();
		expect(refused(() => validateDuration(start, plus(30), p, "R1"))).toBeNull();
		expect(refused(() => validateDuration(start, plus(120), p, "R1"))).toBeNull();
		expect(refused(() => validateDuration(start, plus(15), p, "R1"))).toBe("DURATION_TOO_SHORT");
		expect(refused(() => validateDuration(start, plus(180), p, "R1"))).toBe("DURATION_TOO_LONG");
		expect(refused(() => validateDuration(undefined, undefined, p, "D1"))).toBeNull();
	});

	it("checks the booking window in calendar days", () => {
		const p = policy({ booking_window_enabled: true, booking_window_days: 7 });
		expect(refused(() => validateBookingWindow(["2026-06-08"], p, "D1", "2026-06-01"))).toBeNull();
		expect(refused(() => validateBookingWindow(["2026-06-09"], p, "D1", "2026-06-01"))).toBe(
			"TOO_FAR_IN_ADVANCE",
		);
		const sameDay = policy({ booking_window_enabled: true, booking_window_days: 0 });
		expect(
			refused(() => validateBookingWindow(["2026-06-01"], sameDay, "D1", "2026-06-01")),
		).toBeNull();
		expect(refused(() => validateBookingWindow(["2026-06-02"], sameDay, "D1", "2026-06-01"))).toBe(
			"TOO_FAR_IN_ADVANCE",
		);
		const off = policy({ booking_window_days: 1 });
		expect(
			refused(() => validateBookingWindow(["2027-01-01"], off, "D1", "2026-06-01")),
		).toBeNull();
	});

	it("fits the usual desk, meeting room and phone booth policies", () => {
		const desk = policy({ allowed_booking_modes: "all_day_only", check_in_required: true });
		expect(refused(() => validateBookingMode(true, desk, "D1"))).toBeNull();
		expect(refused(() => validateBookingMode(false, desk, "D1"))).toBe("INVALID_BOOKING_MODE");

		const room = policy({
			allowed_booking_modes: "timed_only",
			min_duration_minutes: 15,
			max_duration_minutes: 120,
		});
		const start = at("2026-06-01T14:00:00Z");
		expect(
			refused(() => validateDuration(start, at("2026-06-01T15:00:00Z"), room, "R1")),
		).toBeNull();
		expect(refused(() => validateDuration(start, at("2026-06-01T17:00:00Z"), room, "R1"))).toBe(
			"DURATION_TOO_LONG",
		);

		const booth = policy({
			min_duration_minutes: 15,
			max_duration_minutes: 60,
			booking_window_enabled: true,
			booking_window_days: 1,
		});
		expect(
			refused(() => validateDuration(start, at("2026-06-01T14:30:00Z"), booth, "P1")),
		).toBeNull();
		expect(
			refused(() => validateBookingWindow(["2026-06-02"], booth, "P1", "2026-06-01")),
		).toBeNull();
		expect(refused(() => validateBookingWindow(["2026-06-05"], booth, "P1", "2026-06-01"))).toBe(
			"TOO_FAR_IN_ADVANCE",
		);
	});
});
