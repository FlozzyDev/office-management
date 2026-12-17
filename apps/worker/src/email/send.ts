import type { Env } from "../env";
import { DeliveryError, deliveryFetch, retryableStatus } from "../lib/delivery-error";

export interface EmailMessage {
	to: string;
	subject: string;
	html: string;
	text: string;
	/** Lets the provider drop a repeat of the same send. */
	idempotencyKey?: string;
}

const RESEND_URL = "https://api.resend.com/emails";

export function emailConfigured(env: Env): boolean {
	return Boolean(env.RESEND_API_KEY);
}

export async function sendEmail(env: Env, message: EmailMessage): Promise<void> {
	if (!env.RESEND_API_KEY) throw new DeliveryError("RESEND_API_KEY is not set", false);
	if (!env.EMAIL_FROM) throw new DeliveryError("EMAIL_FROM is not set", false);
	const headers: Record<string, string> = {
		authorization: `Bearer ${env.RESEND_API_KEY}`,
		"content-type": "application/json",
	};
	if (message.idempotencyKey) headers["idempotency-key"] = message.idempotencyKey;
	const res = await deliveryFetch(RESEND_URL, {
		method: "POST",
		headers,
		body: JSON.stringify({
			from: env.EMAIL_FROM,
			to: [message.to],
			subject: message.subject,
			html: message.html,
			text: message.text,
		}),
	});
	if (res.ok) return;
	const detail = (await res.text().catch(() => "")).slice(0, 300);
	throw new DeliveryError(`Resend ${res.status}: ${detail}`, retryableStatus(res.status));
}
