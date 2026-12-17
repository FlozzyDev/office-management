import { env } from "cloudflare:workers";
import { app } from "../src/app";
import { createDb } from "../src/db";
import type { Env } from "../src/env";

export const db = createDb(env.DB);

export const OWNER = "owner@example.com";

interface CallOptions {
	as?: string | null;
	method?: string;
	body?: unknown;
	headers?: Record<string, string>;
	env?: Partial<Env>;
}

/** Calls the API in dev-auth mode as the given user (the owner by default). */
export async function api(path: string, opts: CallOptions = {}): Promise<Response> {
	const headers: Record<string, string> = { ...opts.headers };
	let body: BodyInit | undefined;
	if (opts.body instanceof FormData || typeof opts.body === "string") {
		body = opts.body;
	} else if (opts.body !== undefined) {
		body = JSON.stringify(opts.body);
		headers["content-type"] = "application/json";
	}
	const bindings = {
		...env,
		DEV_AUTH_EMAIL: opts.as === null ? "" : (opts.as ?? OWNER),
		...opts.env,
	} as Env;
	const ctx = {
		waitUntil: (p: Promise<unknown>) => pending.push(p),
		passThroughOnException() {},
		props: {},
	};
	const res = await app.request(
		`http://localhost${path}`,
		{ method: opts.method ?? (opts.body === undefined ? "GET" : "POST"), headers, body },
		bindings,
		ctx as unknown as ExecutionContext,
	);
	await settle();
	return res;
}

const pending: Promise<unknown>[] = [];

/** Waits for work handed to `waitUntil` during the last calls. */
export async function settle(): Promise<void> {
	while (pending.length > 0) await pending.pop();
}

export async function json<T = any>(res: Response): Promise<T> {
	return (await res.json()) as T;
}
