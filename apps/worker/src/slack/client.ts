import type { Env } from "../env";
import { DeliveryError, deliveryFetch, retryableStatus } from "../lib/delivery-error";

export type SlackBlock = Record<string, unknown>;

const API = "https://slack.com/api";
const RETRYABLE = new Set([
	"ratelimited",
	"rate_limited",
	"internal_error",
	"fatal_error",
	"service_unavailable",
	"request_timeout",
]);

export class SlackError extends DeliveryError {
	constructor(
		readonly code: string,
		retryable: boolean,
	) {
		super(`Slack: ${code}`, retryable);
	}
}

export function slackConfigured(env: Env): boolean {
	return Boolean(env.SLACK_BOT_TOKEN);
}

async function call<T>(env: Env, method: string, init: RequestInit, query = ""): Promise<T> {
	if (!env.SLACK_BOT_TOKEN) throw new DeliveryError("SLACK_BOT_TOKEN is not set", false);
	const res = await deliveryFetch(`${API}/${method}${query}`, {
		...init,
		headers: { ...init.headers, authorization: `Bearer ${env.SLACK_BOT_TOKEN}` },
	});
	if (!res.ok) throw new SlackError(`http_${res.status}`, retryableStatus(res.status));
	const data = (await res.json()) as { ok: boolean; error?: string } & T;
	if (!data.ok) {
		const code = data.error ?? "unknown_error";
		throw new SlackError(code, RETRYABLE.has(code));
	}
	return data;
}

/** The Slack member id for an email, or null when the workspace has no such member. */
export async function lookupByEmail(env: Env, email: string): Promise<string | null> {
	try {
		const data = await call<{ user?: { id?: string } }>(
			env,
			"users.lookupByEmail",
			{ method: "GET" },
			`?email=${encodeURIComponent(email)}`,
		);
		return data.user?.id ?? null;
	} catch (err) {
		if (err instanceof SlackError && err.code === "users_not_found") return null;
		throw err;
	}
}

/** Posts to a channel. A member id as the channel sends a direct message. */
export async function postMessage(
	env: Env,
	channel: string,
	message: { text: string; blocks?: SlackBlock[] },
): Promise<string | undefined> {
	const data = await call<{ ts?: string }>(env, "chat.postMessage", {
		method: "POST",
		headers: { "content-type": "application/json; charset=utf-8" },
		body: JSON.stringify({ channel, text: message.text, blocks: message.blocks }),
	});
	return data.ts;
}
