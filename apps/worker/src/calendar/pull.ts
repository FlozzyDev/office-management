import { type Db, createDb } from "../db";
import { newId } from "../db/ids";
import { type BookResult, type ReservationInsert, floorRoom } from "../do/floor-room";
import type { Env } from "../env";
import { addDays, dayBoundsIn, todayIn } from "../lib/time";
import { type LinkedSpace, calendarSyncRepository } from "../repos/calendar-sync";
import { placeRepository } from "../repos/places";
import { attendeeRows } from "../repos/reservations";
import { isUniqueViolation } from "../repos/spaces";
import { userRepository } from "../repos/users";
import { botCalendar, calendarConfigured } from "./bot";
import { eventOwner, fromGoogleEvent, ownReservationId, roomAttendee } from "./events";
import {
	type EventChanges,
	type GoogleCalendarClient,
	type GoogleEvent,
	SyncTokenExpired,
} from "./google-client";
import { declineForRoom } from "./push";

/**
 * The organizer id on bookings made in Google by someone with no account
 * here. Their email and name are kept on the booking.
 */
export const CALENDAR_ORGANIZER_ID = "system";

interface PullContext {
	env: Env;
	db: Db;
	client: GoogleCalendarClient;
	space: LinkedSpace;
	timezone: string;
	now: Date;
}

type Outcome = "own" | "skipped" | "unchanged" | "cancelled" | "booked" | "declined";

async function organizerFor(db: Db, event: GoogleEvent, roomEmail: string) {
	const owner = eventOwner(event, roomEmail);
	const [user] = owner
		? (await userRepository.getByEmails(db, [owner.email])).filter((u) => u.status === "active")
		: [];
	return {
		userId: user?._id,
		organizerUserId: user?._id ?? CALENDAR_ORGANIZER_ID,
		organizerEmail: user?.email ?? owner?.email ?? roomEmail,
		organizerDisplayName: user?.name ?? owner?.name ?? null,
	};
}

async function applyEvent(ctx: PullContext, event: GoogleEvent): Promise<Outcome> {
	const { db, space, now } = ctx;
	const calendarId = space.calendarId;
	if (ownReservationId(event)) return "own";

	const existing = await calendarSyncRepository.findByGoogleEventId(db, event.id);
	// A meeting that books two linked rooms has the same id on both calendars;
	// it is kept on the first room it was read from.
	if (existing && (existing.spaceId !== space.id || existing.source !== "google_calendar"))
		return "skipped";

	if (
		event.status === "cancelled" ||
		roomAttendee(event, calendarId)?.responseStatus === "declined"
	) {
		if (existing)
			await calendarSyncRepository.cancelFromCalendar(db, existing.id, event.etag ?? null, now);
		return "cancelled";
	}
	if (existing?.status === "cancelled") return "skipped";
	if (existing?.googleEtag && existing.googleEtag === event.etag) return "unchanged";

	const booking = fromGoogleEvent(event, ctx.timezone, calendarId);
	if (!booking) return "skipped";
	const organizer = await organizerFor(db, event, calendarId);
	const fields = {
		title: booking.title,
		description: booking.description,
		isAllDay: booking.isAllDay,
		date: booking.date,
		startDatetime: booking.start,
		endDatetime: booking.end,
		status: booking.status,
		showAs: booking.showAs,
		visibility: booking.visibility,
		organizerUserId: organizer.organizerUserId,
		organizerEmail: organizer.organizerEmail,
		organizerDisplayName: organizer.organizerDisplayName,
		googleEventId: event.id,
		googleCalendarId: calendarId,
		googleEtag: event.etag ?? null,
		googleLastSyncedAt: now,
		syncStatus: "synced",
		syncError: null,
	} satisfies Partial<ReservationInsert>;
	const windows = [
		{
			date: booking.date,
			isAllDay: booking.isAllDay,
			startDatetime: booking.start ?? undefined,
			endDatetime: booking.end ?? undefined,
		},
	];
	const room = floorRoom(ctx.env, space.placeId);

	let result: BookResult;
	try {
		if (existing) {
			result = await room.book({
				spaceId: space.id,
				windows,
				organizerUserId: organizer.userId,
				excludeReservationId: existing.id,
				write: {
					kind: "update",
					reservationId: existing.id,
					set: fields,
					attendees: attendeeRows(existing.id, booking.attendees),
				},
			});
		} else {
			const id = newId();
			result = await room.book({
				spaceId: space.id,
				windows,
				organizerUserId: organizer.userId,
				write: {
					kind: "insert",
					reservations: [
						{
							...fields,
							id,
							icalUid: event.iCalUID ?? `${event.id}@google.com`,
							spaceId: space.id,
							spaceTypeId: space.spaceTypeId,
							placeId: space.placeId,
							createdBy: organizer.organizerUserId,
							checkInRequired: false,
							checkInStatus: "not_required",
							source: "google_calendar",
						},
					],
					attendees: attendeeRows(id, booking.attendees),
				},
			});
		}
	} catch (err) {
		// Another pull of the same calendar stored this event first.
		if (isUniqueViolation(err)) return "skipped";
		throw err;
	}

	if (result.status === "booked") return "booked";
	if (result.status !== "refused") {
		console.warn(`calendar event ${event.id} not booked: ${result.status}`);
		return "skipped";
	}
	// The room is taken in the app at that time: the app booking wins.
	const declined = await declineForRoom(ctx.client, calendarId, event);
	if (existing)
		await calendarSyncRepository.cancelFromCalendar(db, existing.id, declined?.etag ?? null, now);
	console.warn(
		`declined calendar event ${event.id} for space ${space.id}: the room is booked at that time`,
	);
	return "declined";
}

async function listChanges(
	client: GoogleCalendarClient,
	space: LinkedSpace,
	timeMin: Date,
): Promise<EventChanges> {
	if (!space.syncToken) return client.listChanges(space.calendarId, { timeMin });
	try {
		return await client.listChanges(space.calendarId, { syncToken: space.syncToken });
	} catch (err) {
		if (err instanceof SyncTokenExpired) return client.listChanges(space.calendarId, { timeMin });
		throw err;
	}
}

export interface PullResult {
	processed: number;
	failed: number;
	outcomes: Outcome[];
}

/**
 * Reads what changed on a room's calendar since the last pull and applies it.
 * The sync token moves on only when every event was applied or deliberately
 * skipped; otherwise the next pull reads the same changes again.
 */
export async function pullCalendar(
	env: Env,
	spaceId: string,
	now: Date = new Date(),
): Promise<PullResult | null> {
	const db = createDb(env.DB);
	const space = await calendarSyncRepository.getLinkedSpace(db, spaceId);
	if (!space) return null;
	if (!calendarConfigured(env)) {
		await calendarSyncRepository.saveSyncResult(db, space, {
			error: "Google Calendar is not configured",
		});
		return null;
	}
	const timezone = await placeRepository.getTimezone(db, space.placeId);
	const timeMin = dayBoundsIn(timezone, addDays(todayIn(timezone, now), -1)).start;

	let client: GoogleCalendarClient;
	let changes: EventChanges;
	try {
		client = botCalendar(env);
		changes = await listChanges(client, space, timeMin);
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		console.error(`calendar pull for space ${space.id} failed`, message);
		await calendarSyncRepository.saveSyncResult(db, space, { error: message });
		return null;
	}

	const ctx: PullContext = { env, db, client, space, timezone, now };
	const outcomes: Outcome[] = [];
	let failed = 0;
	let firstError: string | undefined;
	for (const event of changes.events) {
		try {
			outcomes.push(await applyEvent(ctx, event));
		} catch (err) {
			failed++;
			const message = err instanceof Error ? err.message : String(err);
			firstError ??= message;
			console.error(`calendar event ${event.id} failed`, message);
		}
	}

	if (failed > 0) {
		await calendarSyncRepository.saveSyncResult(db, space, {
			error: `${failed} of ${changes.events.length} events could not be synced: ${firstError}`,
		});
	} else {
		await calendarSyncRepository.saveSyncResult(db, space, {
			syncToken: changes.nextSyncToken,
			at: now,
		});
	}
	return { processed: changes.events.length, failed, outcomes };
}
