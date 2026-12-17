import { createLocalJWKSet, exportJWK, exportPKCS8, generateKeyPair, jwtVerify } from "jose";
import { beforeEach, describe, expect, it } from "vitest";
import {
	GoogleApiError,
	clearTokenCache,
	getAccessToken,
	parseServiceAccountKey,
} from "../src/calendar/google-auth";
import { GoogleCalendarClient, SyncTokenExpired } from "../src/calendar/google-client";

interface Call {
	url: string;
	init?: RequestInit;
}

function fakeFetch(responses: (Response | ((call: Call) => Response))[]) {
	const calls: Call[] = [];
	const fn = async (url: string, init?: RequestInit) => {
		const call = { url, init };
		calls.push(call);
		const next = responses.shift();
		if (!next) throw new Error(`unexpected request to ${url}`);
		return typeof next === "function" ? next(call) : next;
	};
	return { fn, calls };
}

const json = (body: unknown, status = 200) =>
	new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

async function serviceAccount() {
	const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
	return {
		key: {
			client_email: "sync@project.iam.gserviceaccount.com",
			private_key: await exportPKCS8(privateKey),
		},
		jwks: createLocalJWKSet({ keys: [await exportJWK(publicKey)] }),
	};
}

describe("google service account auth", () => {
	beforeEach(() => clearTokenCache());

	it("signs a delegated assertion and caches the token", async () => {
		const { key, jwks } = await serviceAccount();
		const { fn, calls } = fakeFetch([json({ access_token: "tok-1", expires_in: 3600 })]);
		const now = Date.now();
		expect(await getAccessToken(key, "bot@example.com", fn, now)).toBe("tok-1");
		expect(await getAccessToken(key, "bot@example.com", fn, now + 30 * 60_000)).toBe("tok-1");
		expect(calls).toHaveLength(1);

		const body = new URLSearchParams(calls[0]!.init!.body as string);
		expect(body.get("grant_type")).toBe("urn:ietf:params:oauth:grant-type:jwt-bearer");
		const { payload } = await jwtVerify(body.get("assertion")!, jwks, {
			audience: "https://oauth2.googleapis.com/token",
		});
		expect(payload).toMatchObject({
			iss: "sync@project.iam.gserviceaccount.com",
			sub: "bot@example.com",
			scope: "https://www.googleapis.com/auth/calendar",
		});
	});

	it("asks for a new token shortly before the old one expires", async () => {
		const { key } = await serviceAccount();
		const { fn, calls } = fakeFetch([
			json({ access_token: "a", expires_in: 3600 }),
			json({ access_token: "b", expires_in: 3600 }),
		]);
		const now = Date.now();
		await getAccessToken(key, "bot@example.com", fn, now);
		expect(await getAccessToken(key, "bot@example.com", fn, now + 3600_000 - 30_000)).toBe("b");
		expect(calls).toHaveLength(2);
	});

	it("reports a refused token request", async () => {
		const { key } = await serviceAccount();
		const { fn } = fakeFetch([json({ error: "unauthorized_client" }, 401)]);
		await expect(getAccessToken(key, "bot@example.com", fn)).rejects.toBeInstanceOf(GoogleApiError);
	});

	it("rejects a key that is not a service account file", () => {
		expect(() => parseServiceAccountKey("nope")).toThrow();
		expect(() => parseServiceAccountKey("{}")).toThrow();
	});
});

describe("google calendar client", () => {
	const client = (fn: ReturnType<typeof fakeFetch>["fn"]) =>
		new GoogleCalendarClient(async () => "tok", fn);

	it("follows pages and returns the new sync token", async () => {
		const { fn, calls } = fakeFetch([
			json({ items: [{ id: "e1" }], nextPageToken: "p2" }),
			json({ items: [{ id: "e2", status: "cancelled" }], nextSyncToken: "sync-2" }),
		]);
		const out = await client(fn).listChanges("room@resource.calendar.google.com", {
			syncToken: "sync-1",
		});
		expect(out.events.map((e) => e.id)).toEqual(["e1", "e2"]);
		expect(out.nextSyncToken).toBe("sync-2");
		const first = new URL(calls[0]!.url);
		expect(first.pathname).toBe(
			"/calendar/v3/calendars/room%40resource.calendar.google.com/events",
		);
		expect(first.searchParams.get("syncToken")).toBe("sync-1");
		expect(first.searchParams.get("singleEvents")).toBe("true");
		expect(first.searchParams.get("showDeleted")).toBe("true");
		expect(new URL(calls[1]!.url).searchParams.get("pageToken")).toBe("p2");
		expect((calls[0]!.init!.headers as Record<string, string>).authorization).toBe("Bearer tok");
	});

	it("uses timeMin for a full listing", async () => {
		const { fn, calls } = fakeFetch([json({ items: [], nextSyncToken: "s" })]);
		await client(fn).listChanges("cal", { timeMin: new Date("2026-06-01T00:00:00Z") });
		const url = new URL(calls[0]!.url);
		expect(url.searchParams.get("timeMin")).toBe("2026-06-01T00:00:00.000Z");
		expect(url.searchParams.has("syncToken")).toBe(false);
	});

	it("signals an expired sync token", async () => {
		const { fn } = fakeFetch([json({ error: { code: 410 } }, 410)]);
		await expect(client(fn).listChanges("cal", { syncToken: "old" })).rejects.toBeInstanceOf(
			SyncTokenExpired,
		);
	});

	it("creates, patches and deletes without emailing guests", async () => {
		const { fn, calls } = fakeFetch([
			json({ id: "new", etag: "1" }),
			json({ id: "new", etag: "2" }),
			new Response(null, { status: 204 }),
		]);
		const c = client(fn);
		expect((await c.insertEvent("cal", { summary: "Standup" })).id).toBe("new");
		await c.patchEvent("cal", "new", { summary: "Standup 2" });
		await c.deleteEvent("cal", "new");
		expect(calls.map((x) => x.init!.method)).toEqual(["POST", "PATCH", "DELETE"]);
		for (const call of calls)
			expect(new URL(call.url).searchParams.get("sendUpdates")).toBe("none");
		expect(JSON.parse(calls[0]!.init!.body as string)).toEqual({ summary: "Standup" });
	});

	it("treats deleting a missing event as done", async () => {
		const { fn } = fakeFetch([json({}, 410)]);
		await expect(client(fn).deleteEvent("cal", "gone")).resolves.toBeUndefined();
	});

	it("marks rate limits and server errors as retryable", async () => {
		const { fn } = fakeFetch([json({}, 429), json({}, 503), json({}, 400)]);
		const c = client(fn);
		const errors: GoogleApiError[] = [];
		for (let i = 0; i < 3; i++) {
			await c.getEvent("cal", "e").catch((e) => errors.push(e));
		}
		expect(errors.map((e) => e.retryable)).toEqual([true, true, false]);
	});
});
