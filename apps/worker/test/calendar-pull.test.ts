import { describe, expect, it } from "vitest";
import { RESERVATION_PROPERTY } from "../src/calendar/events";
import type { GoogleEvent } from "../src/calendar/google-client";
import { CALENDAR_ORGANIZER_ID, pullCalendar } from "../src/calendar/pull";
import { reservationAttendees } from "../src/db/schema";
import { pollCalendars } from "../src/jobs/calendar";
import { cronTasks } from "../src/jobs/cron";
import { eq } from "drizzle-orm";
import {
	ROOM_CAL,
	googleEnv,
	insertBooking,
	linkRoom,
	reservationsIn,
	spaceRow,
	useFakeGoogle,
} from "./calendar-fixtures";
import { ROOM_TYPE, seedOffice, seedSpace, seedUser } from "./fixtures";
import { api, db } from "./helpers";

const fake = useFakeGoogle();
const NOW = new Date("2027-03-01T12:00:00Z");

function meeting(id: string, overrides: Partial<GoogleEvent> = {}): GoogleEvent {
	return {
		id,
		etag: `"${id}-1"`,
		status: "confirmed",
		iCalUID: `${id}@google.com`,
		summary: "Design review",
		start: { dateTime: "2027-03-10T10:00:00-05:00", timeZone: "America/New_York" },
		end: { dateTime: "2027-03-10T11:00:00-05:00", timeZone: "America/New_York" },
		organizer: { email: "alice@example.com", displayName: "Alice" },
		attendees: [
			{ email: "alice@example.com", organizer: true, responseStatus: "accepted" },
			{ email: "bob@example.com", displayName: "Bob", responseStatus: "needsAction" },
			{ email: ROOM_CAL, resource: true, responseStatus: "accepted" },
		],
		...overrides,
	};
}

async function linkedOffice(timezone = "America/New_York", token = "token-1") {
	const office = await seedOffice(timezone);
	await linkRoom(office.room._id, ROOM_CAL, token);
	return office;
}

describe("pulling changes from Google", () => {
	it("books a new meeting in the room, matched to its organizer", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const alice = await seedUser("alice@example.com");
		google.lists.push({ items: [meeting("g1")], nextSyncToken: "token-2" });

		const result = await pullCalendar(googleEnv().env, office.room._id, NOW);
		expect(result?.outcomes).toEqual(["booked"]);
		expect(google.calls[0]?.url.searchParams.get("syncToken")).toBe("token-1");
		expect(google.calls[0]?.url.searchParams.get("singleEvents")).toBe("true");

		const [row] = await reservationsIn(office.room._id);
		expect(row).toMatchObject({
			source: "google_calendar",
			title: "Design review",
			date: "2027-03-10",
			isAllDay: false,
			startDatetime: new Date("2027-03-10T15:00:00Z"),
			endDatetime: new Date("2027-03-10T16:00:00Z"),
			organizerUserId: alice._id,
			organizerEmail: "alice@example.com",
			googleEventId: "g1",
			googleCalendarId: ROOM_CAL,
			googleEtag: '"g1-1"',
			syncStatus: "synced",
			status: "confirmed",
		});
		const attendees = await db
			.select()
			.from(reservationAttendees)
			.where(eq(reservationAttendees.reservationId, row?.id as string));
		expect(attendees.map((a) => a.email)).toEqual(["bob@example.com"]);
		expect(await spaceRow(office.room._id)).toMatchObject({
			gcalLastSyncToken: "token-2",
			gcalLastSyncAt: NOW,
			gcalLastSyncError: null,
		});
	});

	it("keeps the email of an organizer who has no account, without creating a user", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		google.lists.push({
			items: [meeting("g1", { organizer: { email: "visitor@partner.com", displayName: "Vic" } })],
			nextSyncToken: "token-2",
		});
		await pullCalendar(googleEnv().env, office.room._id, NOW);
		const [row] = await reservationsIn(office.room._id);
		expect(row).toMatchObject({
			organizerUserId: CALENDAR_ORGANIZER_ID,
			organizerEmail: "visitor@partner.com",
			organizerDisplayName: "Vic",
		});
		const reservation = await api(`/api/reservations/${row?.id}`);
		expect(reservation.status).toBe(200);
	});

	it("moves the booking when the meeting moves", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const { env } = googleEnv();
		google.lists.push({ items: [meeting("g1")], nextSyncToken: "token-2" });
		await pullCalendar(env, office.room._id, NOW);
		google.lists.push({
			items: [
				meeting("g1", {
					etag: '"g1-2"',
					summary: "Design review (moved)",
					start: { dateTime: "2027-03-11T13:00:00-05:00" },
					end: { dateTime: "2027-03-11T14:30:00-05:00" },
				}),
			],
			nextSyncToken: "token-3",
		});
		const result = await pullCalendar(env, office.room._id, NOW);
		expect(result?.outcomes).toEqual(["booked"]);
		const rows = await reservationsIn(office.room._id);
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			title: "Design review (moved)",
			date: "2027-03-11",
			startDatetime: new Date("2027-03-11T18:00:00Z"),
			endDatetime: new Date("2027-03-11T19:30:00Z"),
			googleEtag: '"g1-2"',
		});
	});

	it("skips an event it has already seen with the same etag", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const { env } = googleEnv();
		google.lists.push({ items: [meeting("g1")], nextSyncToken: "token-2" });
		await pullCalendar(env, office.room._id, NOW);
		google.lists.push({ items: [meeting("g1")], nextSyncToken: "token-3" });
		expect((await pullCalendar(env, office.room._id, NOW))?.outcomes).toEqual(["unchanged"]);
	});

	it("cancels the booking when the meeting is cancelled", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const { env } = googleEnv();
		google.lists.push({ items: [meeting("g1")], nextSyncToken: "token-2" });
		await pullCalendar(env, office.room._id, NOW);
		google.lists.push({ items: [{ id: "g1", status: "cancelled" }], nextSyncToken: "token-3" });
		await pullCalendar(env, office.room._id, NOW);
		const [row] = await reservationsIn(office.room._id);
		expect(row).toMatchObject({
			status: "cancelled",
			cancellationReason: "external_sync",
			syncStatus: "synced",
		});
	});

	it("ignores events the app wrote itself", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		google.lists.push({
			items: [
				meeting("abc", { extendedProperties: { private: { [RESERVATION_PROPERTY]: "r1" } } }),
			],
			nextSyncToken: "token-2",
		});
		const result = await pullCalendar(googleEnv().env, office.room._id, NOW);
		expect(result?.outcomes).toEqual(["own"]);
		expect(await reservationsIn(office.room._id)).toHaveLength(0);
		expect((await spaceRow(office.room._id)).gcalLastSyncToken).toBe("token-2");
	});

	it("declines a meeting that clashes with an app booking, and the app booking stays", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const appBooking = await insertBooking(office.room, {
			date: "2027-03-10",
			startDatetime: new Date("2027-03-10T15:30:00Z"),
			endDatetime: new Date("2027-03-10T16:30:00Z"),
		});
		const event = meeting("g1");
		google.events(ROOM_CAL).set("g1", event);
		google.lists.push({ items: [event], nextSyncToken: "token-2" });

		const result = await pullCalendar(googleEnv().env, office.room._id, NOW);
		expect(result?.outcomes).toEqual(["declined"]);
		const [patch] = google.writes();
		expect(patch?.method).toBe("PATCH");
		expect(patch?.url.pathname).toMatch(/\/events\/g1$/);
		expect(patch?.body.attendees.find((a: any) => a.email === ROOM_CAL).responseStatus).toBe(
			"declined",
		);
		const rows = await reservationsIn(office.room._id);
		expect(rows.map((r) => r.id)).toEqual([appBooking]);
		expect((await spaceRow(office.room._id)).gcalLastSyncToken).toBe("token-2");

		// The declined event comes back on the next pull and is left alone.
		google.lists.push({
			items: [google.events(ROOM_CAL).get("g1") as GoogleEvent],
			nextSyncToken: "token-3",
		});
		await pullCalendar(googleEnv().env, office.room._id, NOW);
		expect(await reservationsIn(office.room._id)).toHaveLength(1);
	});

	it("cancels and declines a meeting moved onto an app booking", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const { env } = googleEnv();
		google.lists.push({ items: [meeting("g1")], nextSyncToken: "token-2" });
		await pullCalendar(env, office.room._id, NOW);
		await insertBooking(office.room, {
			date: "2027-03-12",
			startDatetime: new Date("2027-03-12T15:00:00Z"),
			endDatetime: new Date("2027-03-12T16:00:00Z"),
		});
		const moved = meeting("g1", {
			etag: '"g1-2"',
			start: { dateTime: "2027-03-12T10:00:00-05:00" },
			end: { dateTime: "2027-03-12T11:00:00-05:00" },
		});
		google.events(ROOM_CAL).set("g1", moved);
		google.lists.push({ items: [moved], nextSyncToken: "token-3" });
		expect((await pullCalendar(env, office.room._id, NOW))?.outcomes).toEqual(["declined"]);
		const google1 = (await reservationsIn(office.room._id)).find((r) => r.googleEventId === "g1");
		expect(google1).toMatchObject({ status: "cancelled", date: "2027-03-10" });
	});

	it("starts again with a full listing when the sync token has expired", async () => {
		const { google } = fake;
		const office = await linkedOffice("America/New_York", "stale");
		google.lists.push({ status: 410, body: { error: "gone" } });
		google.lists.push({ items: [meeting("g1")], nextSyncToken: "fresh" });

		const result = await pullCalendar(googleEnv().env, office.room._id, NOW);
		expect(result?.outcomes).toEqual(["booked"]);
		const [first, second] = google.calls;
		expect(first?.url.searchParams.get("syncToken")).toBe("stale");
		expect(second?.url.searchParams.get("syncToken")).toBeNull();
		// From the start of yesterday in the room's timezone.
		expect(second?.url.searchParams.get("timeMin")).toBe("2027-02-28T05:00:00.000Z");
		expect((await spaceRow(office.room._id)).gcalLastSyncToken).toBe("fresh");
	});

	it("does a full listing on the first pull", async () => {
		const { google } = fake;
		const office = await seedOffice("UTC");
		await linkRoom(office.room._id);
		google.lists.push({ items: [], nextSyncToken: "first" });
		await pullCalendar(googleEnv().env, office.room._id, NOW);
		expect(google.calls[0]?.url.searchParams.get("timeMin")).toBe("2027-02-28T00:00:00.000Z");
		expect((await spaceRow(office.room._id)).gcalLastSyncToken).toBe("first");
	});

	it("keeps the old token when an event in the batch fails", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		await insertBooking(office.room, {
			date: "2027-03-10",
			startDatetime: new Date("2027-03-10T15:00:00Z"),
			endDatetime: new Date("2027-03-10T16:00:00Z"),
		});
		google.events(ROOM_CAL).set("g1", meeting("g1"));
		google.fail("PATCH", /\/events\/g1$/, 500, "backend error");
		google.lists.push({
			items: [
				meeting("g1"),
				meeting("g2", { start: { date: "2027-03-20" }, end: { date: "2027-03-21" } }),
			],
			nextSyncToken: "token-2",
		});

		const result = await pullCalendar(googleEnv().env, office.room._id, NOW);
		expect(result).toMatchObject({ processed: 2, failed: 1 });
		const space = await spaceRow(office.room._id);
		expect(space.gcalLastSyncToken).toBe("token-1");
		expect(space.gcalLastSyncError).toContain("1 of 2 events");
		expect(space.gcalLastSyncAt).toBeNull();
	});

	it("records a listing failure on the space", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		google.lists.push({ status: 403, body: { error: "forbidden" } });
		expect(await pullCalendar(googleEnv().env, office.room._id, NOW)).toBeNull();
		const space = await spaceRow(office.room._id);
		expect(space.gcalLastSyncToken).toBe("token-1");
		expect(space.gcalLastSyncError).toContain("forbidden");
	});

	it("reads all-day and timed meetings in the room's timezone", async () => {
		const { google } = fake;
		const office = await linkedOffice("Pacific/Auckland");
		google.lists.push({
			items: [
				meeting("allday", { start: { date: "2027-03-15" }, end: { date: "2027-03-16" } }),
				meeting("evening", {
					start: { dateTime: "2027-03-10T20:00:00Z" },
					end: { dateTime: "2027-03-10T21:00:00Z" },
				}),
			],
			nextSyncToken: "token-2",
		});
		await pullCalendar(googleEnv().env, office.room._id, NOW);
		const rows = await reservationsIn(office.room._id);
		const allDay = rows.find((r) => r.googleEventId === "allday");
		const evening = rows.find((r) => r.googleEventId === "evening");
		expect(allDay).toMatchObject({ isAllDay: true, date: "2027-03-15", startDatetime: null });
		// 20:00 UTC on the 10th is 09:00 on the 11th in Auckland.
		expect(evening).toMatchObject({ isAllDay: false, date: "2027-03-11" });
	});

	it("leaves a meeting that booked two linked rooms on the first one", async () => {
		const { google } = fake;
		const office = await linkedOffice();
		const other = await seedSpace(office.floor._id, { space_type_id: ROOM_TYPE, label: "R2" });
		const otherCal = "room-2@resource.calendar.google.com";
		await linkRoom(other._id, otherCal, "t");
		const { env } = googleEnv();
		google.lists.push({ items: [meeting("g1")], nextSyncToken: "token-2" });
		await pullCalendar(env, office.room._id, NOW);
		google.lists.push({ items: [meeting("g1")], nextSyncToken: "t2" });
		expect((await pullCalendar(env, other._id, NOW))?.outcomes).toEqual(["skipped"]);
	});
});

describe("polling", () => {
	it("queues one pull per linked room every five minutes", async () => {
		const office = await linkedOffice();
		const other = await seedSpace(office.floor._id, { space_type_id: ROOM_TYPE, label: "R2" });
		await linkRoom(other._id, "room-2@resource.calendar.google.com");
		await seedSpace(office.floor._id, { space_type_id: ROOM_TYPE, label: "R3" });

		const { env, jobs } = googleEnv();
		await pollCalendars(env, db);
		expect(jobs).toEqual(
			expect.arrayContaining([
				{ type: "calendar.pull", spaceId: office.room._id },
				{ type: "calendar.pull", spaceId: other._id },
			]),
		);
		expect(jobs).toHaveLength(2);
		expect(cronTasks().find((t) => t.name === "calendar.poll")?.everyMinutes).toBe(5);
	});

	it("queues nothing when Google Calendar is not configured", async () => {
		await linkedOffice();
		const { env, jobs } = googleEnv({ GOOGLE_BOT_USER: undefined });
		await pollCalendars(env, db);
		expect(jobs).toHaveLength(0);
	});
});
