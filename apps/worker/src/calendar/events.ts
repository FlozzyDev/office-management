import type { Attendee, Reservation } from "@app/core-domain";
import { addDays, todayIn } from "../lib/time";
import type { GoogleAttendee, GoogleEvent, GoogleEventInput } from "./google-client";

/** Marks events the app wrote, so reading them back is not taken for a new booking. */
export const RESERVATION_PROPERTY = "reservationId";

export function ownReservationId(event: GoogleEvent): string | undefined {
	return event.extendedProperties?.private?.[RESERVATION_PROPERTY];
}

const toGoogleResponse: Record<Attendee["response_status"], GoogleAttendee["responseStatus"]> = {
	needs_action: "needsAction",
	declined: "declined",
	tentative: "tentative",
	accepted: "accepted",
};

const fromGoogleResponse: Record<string, Attendee["response_status"]> = {
	needsAction: "needs_action",
	declined: "declined",
	tentative: "tentative",
	accepted: "accepted",
};

/**
 * The event for a booking. Bookings made in the app carry their id in a
 * private property; bookings that came from Google keep theirs untagged so
 * later changes in Google are still read.
 */
export function toGoogleEvent(
	reservation: Reservation,
	timezone: string,
	opts: { tag: boolean },
): GoogleEventInput {
	const event: GoogleEventInput = {
		summary: reservation.title,
		description: reservation.description ?? "",
		status: reservation.status === "tentative" ? "tentative" : "confirmed",
		transparency: reservation.show_as === "free" ? "transparent" : "opaque",
		visibility: reservation.visibility,
	};
	if (reservation.is_all_day || !reservation.start_datetime || !reservation.end_datetime) {
		event.start = { date: reservation.date };
		event.end = { date: addDays(reservation.date, 1) };
	} else {
		event.start = { dateTime: reservation.start_datetime.toISOString(), timeZone: timezone };
		event.end = { dateTime: reservation.end_datetime.toISOString(), timeZone: timezone };
	}

	const organizerEmail = reservation.organizer.email.toLowerCase();
	const attendees: GoogleAttendee[] = [];
	if (organizerEmail.includes("@")) {
		attendees.push({
			email: reservation.organizer.email,
			displayName: reservation.organizer.display_name,
			responseStatus: "accepted",
		});
	}
	for (const a of reservation.attendees ?? []) {
		if (a.email.toLowerCase() === organizerEmail) continue;
		attendees.push({
			email: a.email,
			displayName: a.display_name,
			responseStatus: toGoogleResponse[a.response_status] ?? "needsAction",
			optional: a.optional,
		});
	}
	if (attendees.length > 0) event.attendees = attendees;
	if (opts.tag) event.extendedProperties = { private: { [RESERVATION_PROPERTY]: reservation._id } };
	return event;
}

export interface InboundBooking {
	title: string;
	description: string | null;
	isAllDay: boolean;
	date: string;
	start: Date | null;
	end: Date | null;
	status: "confirmed" | "tentative";
	showAs: "free" | "busy";
	visibility: string;
	attendees: Attendee[];
}

function instant(value: string | undefined): Date | null {
	if (!value) return null;
	const date = new Date(value);
	return Number.isNaN(date.getTime()) ? null : date;
}

// Room calendars sometimes turn an all-day event into a timed one from
// midnight to midnight. A real meeting never starts and ends at midnight.
function isAllDay(event: GoogleEvent): boolean {
	if (event.start?.date) return true;
	const start = event.start?.dateTime;
	const end = event.end?.dateTime;
	if (!start || !end) return false;
	if (!/T00:00:00/.test(start) || !/T00:00:00/.test(end)) return false;
	const s = instant(start);
	const e = instant(end);
	return Boolean(s && e && e.getTime() >= s.getTime());
}

/** The booking an event asks for, or null when it has no usable time. */
export function fromGoogleEvent(
	event: GoogleEvent,
	timezone: string,
	roomEmail: string,
): InboundBooking | null {
	const allDay = isAllDay(event);
	let date: string;
	let start: Date | null = null;
	let end: Date | null = null;
	if (allDay) {
		date = event.start?.date ?? (event.start?.dateTime ?? "").slice(0, 10);
	} else {
		start = instant(event.start?.dateTime);
		end = instant(event.end?.dateTime);
		if (!start || !end || end <= start) return null;
		date = todayIn(timezone, start);
	}
	if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;

	const room = roomEmail.toLowerCase();
	const organizer = event.organizer?.email?.toLowerCase();
	const attendees: Attendee[] = [];
	for (const a of event.attendees ?? []) {
		const email = a.email?.toLowerCase();
		if (!email || email === room || email === organizer || a.resource) continue;
		attendees.push({
			email: a.email,
			display_name: a.displayName,
			response_status: fromGoogleResponse[a.responseStatus ?? "needsAction"] ?? "needs_action",
			optional: a.optional,
		});
	}

	return {
		title: event.summary || "(No title)",
		description: event.description ?? null,
		isAllDay: allDay,
		date,
		start,
		end,
		status: event.status === "tentative" ? "tentative" : "confirmed",
		showAs: event.transparency === "transparent" ? "free" : "busy",
		visibility: event.visibility ?? "default",
		attendees,
	};
}

/** The room's own entry in the attendee list, if it was invited. */
export function roomAttendee(event: GoogleEvent, roomEmail: string): GoogleAttendee | undefined {
	const room = roomEmail.toLowerCase();
	return event.attendees?.find((a) => a.email?.toLowerCase() === room);
}

/** Whoever booked the event: its organizer, or its creator when the room organizes it. */
export function eventOwner(
	event: GoogleEvent,
	roomEmail: string,
): { email: string; name?: string } | null {
	const room = roomEmail.toLowerCase();
	for (const person of [event.organizer, event.creator]) {
		const email = person?.email?.toLowerCase();
		if (email && email !== room) return { email, name: person?.displayName };
	}
	return null;
}
