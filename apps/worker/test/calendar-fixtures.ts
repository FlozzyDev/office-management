import { eq } from "drizzle-orm";
import { exportPKCS8, generateKeyPair } from "jose";
import { afterEach, beforeAll, beforeEach, vi } from "vitest";
import { clearTokenCache } from "../src/calendar/google-auth";
import type { GoogleEvent } from "../src/calendar/google-client";
import { newId } from "../src/db/ids";
import { reservations, spaces } from "../src/db/schema";
import type { Env } from "../src/env";
import type { Job } from "../src/jobs/queue";
import { db } from "./helpers";
import { spyEnv } from "./notification-fixtures";

export const BOT = "booking-bot@example.com";
export const ROOM_CAL = "room-1@resource.calendar.google.com";

export interface GoogleCall {
	method: string;
	url: URL;
	body?: any;
}

type Scripted = { status: number; body?: unknown } | ((call: GoogleCall) => Response | undefined);

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

/**
 * A stand-in for the Google APIs: the token endpoint, room calendars that
 * keep their events, and scripted answers for listings and failures.
 */
export function fakeGoogle() {
	const calls: GoogleCall[] = [];
	const calendars = new Map<string, Map<string, GoogleEvent>>();
	const lists: (Scripted | { items: GoogleEvent[]; nextSyncToken?: string })[] = [];
	const failures: { method: string; path: RegExp; status: number; body?: string }[] = [];
	let resources: unknown[] = [];
	let etags = 0;

	const calendar = (id: string) => {
		let events = calendars.get(id);
		if (!events) {
			events = new Map();
			calendars.set(id, events);
		}
		return events;
	};

	async function handle(input: RequestInfo | URL, init?: RequestInit): Promise<Response> {
		const url = new URL(
			typeof input === "string" ? input : input instanceof URL ? input : input.url,
		);
		const method = init?.method ?? "GET";
		const body =
			typeof init?.body === "string" && url.hostname !== "oauth2.googleapis.com"
				? JSON.parse(init.body)
				: undefined;
		if (url.hostname === "oauth2.googleapis.com")
			return json({ access_token: "token", expires_in: 3600 });
		const call = { method, url, body };
		calls.push(call);

		const failure = failures.findIndex((f) => f.method === method && f.path.test(url.pathname));
		if (failure >= 0) {
			const [f] = failures.splice(failure, 1);
			return new Response(f?.body ?? "error", { status: f?.status });
		}

		if (url.hostname === "admin.googleapis.com") return json({ items: resources });

		const match = /^\/calendar\/v3\/calendars\/([^/]+)\/events(?:\/([^/]+))?$/.exec(url.pathname);
		if (!match) throw new Error(`unexpected request ${method} ${url}`);
		const events = calendar(decodeURIComponent(match[1] as string));
		const eventId = match[2] ? decodeURIComponent(match[2]) : undefined;

		if (method === "GET" && !eventId) {
			const next = lists.shift();
			if (!next) return json({ items: [], nextSyncToken: "token-empty" });
			if (typeof next === "function") return next(call) ?? json({ items: [] });
			if ("status" in next) return json(next.body ?? { error: "x" }, next.status);
			return json(next);
		}
		if (method === "POST") {
			if (body.id && events.has(body.id)) return json({ error: "duplicate" }, 409);
			const event = { ...body, id: body.id ?? newId(), etag: `"e${++etags}"` } as GoogleEvent;
			events.set(event.id, event);
			return json(event);
		}
		const existing = eventId ? events.get(eventId) : undefined;
		if (!existing) return json({ error: "not found" }, 404);
		if (method === "GET") return json(existing);
		if (method === "PATCH") {
			const event = { ...existing, ...body, etag: `"e${++etags}"` };
			events.set(existing.id, event);
			return json(event);
		}
		if (method === "DELETE") {
			events.set(existing.id, { ...existing, status: "cancelled", etag: `"e${++etags}"` });
			return new Response(null, { status: 204 });
		}
		throw new Error(`unexpected request ${method} ${url}`);
	}

	return {
		calls,
		lists,
		events: (calendarId: string) => calendar(calendarId),
		fail(method: string, path: RegExp, status: number, body?: string) {
			failures.push({ method, path, status, body });
		},
		setResources(items: unknown[]) {
			resources = items;
		},
		writes: () => calls.filter((c) => c.method !== "GET"),
		fetch: vi.fn(handle),
	};
}

export type FakeGoogle = ReturnType<typeof fakeGoogle>;

let saKey = "";

/** Installs a fresh fake Google for every test and returns a handle to it. */
export function useFakeGoogle(): { google: FakeGoogle } {
	const handle = {} as { google: FakeGoogle };
	beforeAll(async () => {
		if (saKey) return;
		const { privateKey } = await generateKeyPair("RS256", { extractable: true });
		saKey = JSON.stringify({
			client_email: "sync@project.iam.gserviceaccount.com",
			private_key: await exportPKCS8(privateKey),
		});
	});
	beforeEach(() => {
		clearTokenCache();
		handle.google = fakeGoogle();
		vi.stubGlobal("fetch", handle.google.fetch);
	});
	afterEach(() => {
		vi.unstubAllGlobals();
	});
	return handle;
}

export function googleEnv(extra: Partial<Env> = {}): { env: Env; jobs: Job[] } {
	return spyEnv({ GOOGLE_SA_KEY: saKey, GOOGLE_BOT_USER: BOT, ...extra });
}

export async function linkRoom(spaceId: string, calendarId = ROOM_CAL, syncToken?: string) {
	await db
		.update(spaces)
		.set({
			gcalEnabled: true,
			gcalResourceId: `res-${calendarId}`,
			gcalCalendarId: calendarId,
			gcalLastSyncToken: syncToken ?? null,
		})
		.where(eq(spaces.id, spaceId));
}

export async function spaceRow(id: string) {
	const [row] = await db.select().from(spaces).where(eq(spaces.id, id));
	return row as typeof spaces.$inferSelect;
}

export async function reservationRow(id: string) {
	const [row] = await db.select().from(reservations).where(eq(reservations.id, id));
	return row as typeof reservations.$inferSelect;
}

export async function reservationsIn(spaceId: string) {
	return db.select().from(reservations).where(eq(reservations.spaceId, spaceId));
}

/** A booking written straight to the database. */
export async function insertBooking(
	space: { _id: string; place_id: string; space_type_id: string },
	values: Partial<typeof reservations.$inferInsert> & { date: string },
) {
	const id = newId();
	await db.insert(reservations).values({
		id,
		icalUid: `${id}@office`,
		spaceId: space._id,
		spaceTypeId: space.space_type_id,
		placeId: space.place_id,
		createdBy: "u1",
		title: "Planning",
		isAllDay: false,
		status: "confirmed",
		organizerUserId: "u1",
		organizerEmail: "owner@example.com",
		organizerDisplayName: "Owner",
		checkInRequired: false,
		checkInStatus: "not_required",
		source: "app",
		syncStatus: "pending",
		...values,
	});
	return id;
}
