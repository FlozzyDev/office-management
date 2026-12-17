import { type FetchFn, GoogleApiError } from "./google-auth";

const BASE = "https://www.googleapis.com/calendar/v3";

export interface GoogleEventTime {
	date?: string;
	dateTime?: string;
	timeZone?: string;
}

export interface GoogleAttendee {
	email: string;
	displayName?: string;
	responseStatus?: "needsAction" | "declined" | "tentative" | "accepted";
	optional?: boolean;
	resource?: boolean;
	self?: boolean;
	organizer?: boolean;
}

export interface GoogleEvent {
	id: string;
	status?: "confirmed" | "tentative" | "cancelled";
	etag?: string;
	iCalUID?: string;
	summary?: string;
	description?: string;
	start?: GoogleEventTime;
	end?: GoogleEventTime;
	organizer?: { email?: string; displayName?: string; self?: boolean };
	creator?: { email?: string; displayName?: string };
	attendees?: GoogleAttendee[];
	hangoutLink?: string;
	transparency?: "opaque" | "transparent";
	visibility?: string;
	recurringEventId?: string;
	updated?: string;
	extendedProperties?: { private?: Record<string, string>; shared?: Record<string, string> };
}

export type GoogleEventInput = Omit<GoogleEvent, "id" | "etag"> & { id?: string };

/** The stored sync token is no longer valid; start again with a full listing. */
export class SyncTokenExpired extends Error {}

export interface EventChanges {
	events: GoogleEvent[];
	nextSyncToken: string | null;
}

export class GoogleCalendarClient {
	constructor(
		private readonly token: () => Promise<string>,
		private readonly fetchFn: FetchFn = fetch,
	) {}

	private async call<T>(
		method: string,
		path: string,
		opts: { query?: Record<string, string>; body?: unknown; headers?: Record<string, string> } = {},
	): Promise<T> {
		const url = new URL(BASE + path);
		for (const [k, v] of Object.entries(opts.query ?? {})) url.searchParams.set(k, v);
		const res = await this.fetchFn(url.toString(), {
			method,
			headers: {
				authorization: `Bearer ${await this.token()}`,
				...(opts.body === undefined ? {} : { "content-type": "application/json" }),
				...opts.headers,
			},
			body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
		});
		if (res.status === 204) return undefined as T;
		if (!res.ok) throw new GoogleApiError(res.status, await res.text());
		return (await res.json()) as T;
	}

	/**
	 * Lists changes to a calendar. With a sync token it returns only what
	 * changed since that token (including deletions). Without one it returns
	 * everything from `timeMin` on. Recurring meetings come back as their
	 * individual occurrences.
	 */
	async listChanges(
		calendarId: string,
		opts: { syncToken?: string | null; timeMin?: Date } = {},
	): Promise<EventChanges> {
		const events: GoogleEvent[] = [];
		let pageToken: string | undefined;
		let nextSyncToken: string | null = null;
		do {
			const query: Record<string, string> = {
				singleEvents: "true",
				showDeleted: "true",
				maxResults: "250",
			};
			if (opts.syncToken) query.syncToken = opts.syncToken;
			else if (opts.timeMin) query.timeMin = opts.timeMin.toISOString();
			if (pageToken) query.pageToken = pageToken;
			let page: { items?: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string };
			try {
				page = await this.call("GET", `/calendars/${encodeURIComponent(calendarId)}/events`, {
					query,
				});
			} catch (err) {
				if (err instanceof GoogleApiError && err.status === 410) throw new SyncTokenExpired();
				throw err;
			}
			events.push(...(page.items ?? []));
			pageToken = page.nextPageToken;
			nextSyncToken = page.nextSyncToken ?? nextSyncToken;
		} while (pageToken);
		return { events, nextSyncToken };
	}

	insertEvent(calendarId: string, event: GoogleEventInput): Promise<GoogleEvent> {
		return this.call("POST", `/calendars/${encodeURIComponent(calendarId)}/events`, {
			query: { sendUpdates: "none" },
			body: event,
		});
	}

	patchEvent(
		calendarId: string,
		eventId: string,
		patch: Partial<GoogleEventInput>,
	): Promise<GoogleEvent> {
		return this.call(
			"PATCH",
			`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
			{
				query: { sendUpdates: "none" },
				body: patch,
			},
		);
	}

	/** Deleting an event that is already gone counts as success. */
	async deleteEvent(calendarId: string, eventId: string): Promise<void> {
		try {
			await this.call(
				"DELETE",
				`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
				{
					query: { sendUpdates: "none" },
				},
			);
		} catch (err) {
			if (err instanceof GoogleApiError && (err.status === 404 || err.status === 410)) return;
			throw err;
		}
	}

	getEvent(calendarId: string, eventId: string): Promise<GoogleEvent> {
		return this.call(
			"GET",
			`/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
		);
	}
}
