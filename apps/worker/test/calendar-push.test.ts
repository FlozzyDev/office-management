import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { RESERVATION_PROPERTY } from "../src/calendar/events";
import { pushReservation } from "../src/calendar/push";
import { reservationAttendees, reservations } from "../src/db/schema";
import "../src/jobs/calendar";
import { type Job, handleQueue } from "../src/jobs/queue";
import {
	ROOM_CAL,
	googleEnv,
	insertBooking,
	linkRoom,
	reservationRow,
	useFakeGoogle,
} from "./calendar-fixtures";
import { ROOM_TYPE, seedOffice, seedSpace } from "./fixtures";
import { db } from "./helpers";

const fake = useFakeGoogle();
const TZ = "America/New_York";
const START = new Date("2027-03-10T14:00:00Z");
const END = new Date("2027-03-10T15:00:00Z");

async function linkedOffice() {
	const office = await seedOffice(TZ);
	await linkRoom(office.room._id);
	return office;
}

function timed(extra: Partial<typeof reservations.$inferInsert> = {}) {
	return { date: "2027-03-10", startDatetime: START, endDatetime: END, ...extra };
}

describe("pushing bookings to Google", () => {
	it("creates a timed event on the room calendar, tagged with the booking", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const id = await insertBooking(office.room, timed());
		await db.insert(reservationAttendees).values({
			reservationId: id,
			position: 0,
			email: "guest@example.com",
			displayName: "Guest",
			responseStatus: "tentative",
		});
		const { env } = googleEnv();
		await pushReservation(env, id);

		const [insert] = google.writes();
		expect(insert?.method).toBe("POST");
		expect(insert?.url.pathname).toContain(encodeURIComponent(ROOM_CAL));
		expect(insert?.url.searchParams.get("sendUpdates")).toBe("none");
		expect(insert?.body).toMatchObject({
			id,
			summary: "Planning",
			start: { dateTime: START.toISOString(), timeZone: TZ },
			end: { dateTime: END.toISOString(), timeZone: TZ },
			attendees: [
				{ email: "owner@example.com", responseStatus: "accepted" },
				{ email: "guest@example.com", displayName: "Guest", responseStatus: "tentative" },
			],
			extendedProperties: { private: { [RESERVATION_PROPERTY]: id } },
		});
		const row = await reservationRow(id);
		expect(row).toMatchObject({
			googleEventId: id,
			googleCalendarId: ROOM_CAL,
			googleEtag: google.events(ROOM_CAL).get(id)?.etag,
			syncStatus: "synced",
			syncError: null,
		});
		expect(row.googleLastSyncedAt).toBeInstanceOf(Date);
	});

	it("writes an all-day booking as a date with an exclusive end", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const id = await insertBooking(office.room, { date: "2027-03-10", isAllDay: true });
		await pushReservation(googleEnv().env, id);
		expect(google.writes()[0]?.body).toMatchObject({
			start: { date: "2027-03-10" },
			end: { date: "2027-03-11" },
		});
	});

	it("patches the event when the booking changes", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const id = await insertBooking(office.room, timed());
		const { env } = googleEnv();
		await pushReservation(env, id);
		const later = new Date("2027-03-10T16:00:00Z");
		await db
			.update(reservations)
			.set({ title: "Moved", startDatetime: later, endDatetime: new Date("2027-03-10T17:00:00Z") })
			.where(eq(reservations.id, id));
		await pushReservation(env, id);

		const patch = google.writes()[1];
		expect(patch?.method).toBe("PATCH");
		expect(patch?.url.pathname).toMatch(new RegExp(`/events/${id}$`));
		expect(patch?.body).toMatchObject({
			summary: "Moved",
			start: { dateTime: later.toISOString() },
		});
		const row = await reservationRow(id);
		expect(row.syncStatus).toBe("synced");
		expect(row.googleEtag).toBe(google.events(ROOM_CAL).get(id)?.etag);
	});

	it("deletes the event when the booking is cancelled", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const id = await insertBooking(office.room, timed());
		const { env } = googleEnv();
		await pushReservation(env, id);
		await db
			.update(reservations)
			.set({ status: "cancelled", syncStatus: "pending" })
			.where(eq(reservations.id, id));
		await pushReservation(env, id);

		expect(google.writes().map((c) => c.method)).toEqual(["POST", "DELETE"]);
		expect(google.events(ROOM_CAL).get(id)?.status).toBe("cancelled");
		expect((await reservationRow(id)).syncStatus).toBe("synced");
	});

	it("moves the event when the booking moves to another linked room", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const other = await seedSpace(office.floor._id, { space_type_id: ROOM_TYPE, label: "R2" });
		const otherCal = "room-2@resource.calendar.google.com";
		await linkRoom(other._id, otherCal);
		const id = await insertBooking(office.room, timed());
		const { env } = googleEnv();
		await pushReservation(env, id);
		await db.update(reservations).set({ spaceId: other._id }).where(eq(reservations.id, id));
		await pushReservation(env, id);

		expect(google.events(ROOM_CAL).get(id)?.status).toBe("cancelled");
		expect(google.events(otherCal).get(id)?.summary).toBe("Planning");
		expect(await reservationRow(id)).toMatchObject({
			googleCalendarId: otherCal,
			syncStatus: "synced",
		});
	});

	it("takes the room off a booking that came from Google instead of deleting the meeting", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		google.events(ROOM_CAL).set("g1", {
			id: "g1",
			etag: '"g"',
			status: "confirmed",
			attendees: [
				{ email: "alice@example.com", responseStatus: "accepted" },
				{ email: ROOM_CAL, resource: true, responseStatus: "accepted" },
			],
		});
		const id = await insertBooking(office.room, {
			...timed(),
			source: "google_calendar",
			status: "cancelled",
			googleEventId: "g1",
			googleCalendarId: ROOM_CAL,
		});
		await pushReservation(googleEnv().env, id);

		const [patch] = google.writes();
		expect(patch?.method).toBe("PATCH");
		expect(patch?.body.attendees).toEqual([
			{ email: "alice@example.com", responseStatus: "accepted" },
			{ email: ROOM_CAL, resource: true, responseStatus: "declined" },
		]);
		expect((await reservationRow(id)).syncStatus).toBe("synced");
	});

	it("leaves a retryable failure to the queue until the last attempt", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const id = await insertBooking(office.room, timed());
		const { env } = googleEnv();

		google.fail("POST", /\/events$/, 503, "backend error");
		await expect(pushReservation(env, id)).rejects.toThrow("backend error");
		expect((await reservationRow(id)).syncStatus).toBe("pending");

		google.fail("POST", /\/events$/, 429, "rate limited");
		await pushReservation(env, id, { lastAttempt: true });
		expect(await reservationRow(id)).toMatchObject({
			syncStatus: "failed",
			syncError: "rate limited",
		});
	});

	it("marks a fatal failure at once without retrying", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const id = await insertBooking(office.room, timed());
		google.fail("POST", /\/events$/, 403, "forbidden: no access to calendar");
		await pushReservation(googleEnv().env, id);
		expect(await reservationRow(id)).toMatchObject({
			syncStatus: "failed",
			syncError: "forbidden: no access to calendar",
		});
	});

	it("marks the booking failed when the credentials are missing", async () => {
		const office = await linkedOffice();
		const id = await insertBooking(office.room, timed());
		await pushReservation(googleEnv({ GOOGLE_SA_KEY: undefined }).env, id);
		expect((await reservationRow(id)).syncStatus).toBe("failed");
	});

	it("runs from the queue and gives up after the last delivery", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const id = await insertBooking(office.room, timed());
		google.fail("POST", /\/events$/, 500, "boom");
		const acked: string[] = [];
		const retried: string[] = [];
		const message = (attempts: number) => ({
			body: { type: "calendar.push", reservationId: id, action: "create" },
			attempts,
			ack: () => acked.push(String(attempts)),
			retry: () => retried.push(String(attempts)),
		});
		const { env } = googleEnv();
		await handleQueue({ messages: [message(1)] } as unknown as MessageBatch<Job>, env);
		expect(retried).toEqual(["1"]);
		google.fail("POST", /\/events$/, 500, "boom");
		await handleQueue({ messages: [message(6)] } as unknown as MessageBatch<Job>, env);
		expect(acked).toEqual(["6"]);
		expect((await reservationRow(id)).syncStatus).toBe("failed");
	});
});
