import { createDb } from "../db";
import type { Env } from "../env";
import { placeRepository } from "../repos/places";
import { type ReservationRow, calendarSyncRepository } from "../repos/calendar-sync";
import { reservationRepository } from "../repos/reservations";
import { CalendarNotConfigured, botCalendar } from "./bot";
import { roomAttendee, toGoogleEvent } from "./events";
import { GoogleApiError } from "./google-auth";
import type { GoogleCalendarClient, GoogleEvent, GoogleEventInput } from "./google-client";

const gone = (err: unknown) =>
	err instanceof GoogleApiError && (err.status === 404 || err.status === 410);

/**
 * Takes the room off an event booked in Google: declines for the room when
 * it was invited, otherwise removes the event from the room calendar.
 */
export async function declineForRoom(
	client: GoogleCalendarClient,
	calendarId: string,
	event: GoogleEvent,
): Promise<GoogleEvent | null> {
	const room = calendarId.toLowerCase();
	if (roomAttendee(event, calendarId)) {
		return client.patchEvent(calendarId, event.id, {
			attendees: (event.attendees ?? []).map((a) =>
				a.email?.toLowerCase() === room ? { ...a, responseStatus: "declined" } : a,
			),
		});
	}
	await client.deleteEvent(calendarId, event.id);
	return null;
}

async function removeEvent(client: GoogleCalendarClient, calendarId: string, row: ReservationRow) {
	const eventId = row.googleEventId as string;
	if (row.source !== "google_calendar") return client.deleteEvent(calendarId, eventId);
	let event: GoogleEvent;
	try {
		event = await client.getEvent(calendarId, eventId);
	} catch (err) {
		if (gone(err)) return;
		throw err;
	}
	if (event.status === "cancelled") return;
	await declineForRoom(client, calendarId, event);
}

// The reservation id is a valid Google event id, so a retried insert finds
// the event the first try made instead of writing a second one.
async function insertEvent(
	client: GoogleCalendarClient,
	calendarId: string,
	id: string,
	body: GoogleEventInput,
): Promise<GoogleEvent> {
	try {
		return await client.insertEvent(calendarId, { ...body, id });
	} catch (err) {
		if (err instanceof GoogleApiError && err.status === 409)
			return client.patchEvent(calendarId, id, body);
		throw err;
	}
}

async function writeEvent(
	client: GoogleCalendarClient,
	calendarId: string,
	row: ReservationRow,
	eventId: string | null,
	body: GoogleEventInput,
): Promise<GoogleEvent> {
	if (!eventId) return insertEvent(client, calendarId, row.id, body);
	try {
		return await client.patchEvent(calendarId, eventId, body);
	} catch (err) {
		if (!gone(err) || row.source === "google_calendar") throw err;
		return insertEvent(client, calendarId, row.id, body);
	}
}

function forGoogleBooking(body: GoogleEventInput): GoogleEventInput {
	// The meeting belongs to its organizer: change when and what, never who.
	const { summary, description, start, end } = body;
	return { summary, description, start, end };
}

/**
 * Brings Google in line with one reservation: writes it to its room's
 * calendar, moves it when the room changed, takes it off when it was
 * cancelled or its room is no longer linked. It works from the current
 * state of the booking, so the queued action is only a hint.
 */
export async function pushReservation(
	env: Env,
	reservationId: string,
	opts: { lastAttempt?: boolean; now?: Date } = {},
): Promise<void> {
	const db = createDb(env.DB);
	const now = opts.now ?? new Date();
	const row = await calendarSyncRepository.getReservation(db, reservationId);
	if (!row) return;
	try {
		const space =
			row.status === "cancelled"
				? null
				: await calendarSyncRepository.getLinkedSpace(db, row.spaceId);
		const target = space?.calendarId ?? null;
		const current = row.googleEventId ? (row.googleCalendarId ?? target) : null;
		if (!target && !current) {
			if (row.status === "cancelled") await calendarSyncRepository.markRemoved(db, row.id, now);
			else await calendarSyncRepository.markSynced(db, row.id, null, now);
			return;
		}
		const client = botCalendar(env);
		let eventId = row.googleEventId;
		if (current && current !== target) {
			await removeEvent(client, current, row);
			eventId = null;
		}
		if (!target) {
			if (row.status === "cancelled") await calendarSyncRepository.markRemoved(db, row.id, now);
			else await calendarSyncRepository.markSynced(db, row.id, null, now);
			return;
		}
		const reservation = await reservationRepository.getById(db, row.id);
		if (!reservation) return;
		const timezone = await placeRepository.getTimezone(db, row.placeId);
		const fromGoogle = row.source === "google_calendar";
		const body = toGoogleEvent(reservation, timezone, { tag: !fromGoogle });
		const saved = await writeEvent(
			client,
			target,
			row,
			eventId,
			fromGoogle && eventId ? forGoogleBooking(body) : body,
		);
		await calendarSyncRepository.markSynced(
			db,
			row.id,
			{ calendarId: target, eventId: saved.id, etag: saved.etag ?? null },
			now,
		);
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		const fatal =
			err instanceof CalendarNotConfigured || (err instanceof GoogleApiError && !err.retryable);
		if (fatal || opts.lastAttempt) {
			console.error(`calendar push for ${row.id} failed`, message);
			await calendarSyncRepository.markFailed(db, row.id, message);
			return;
		}
		throw err;
	}
}
