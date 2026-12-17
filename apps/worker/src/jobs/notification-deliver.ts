import { type Db, createDb } from "../db";
import { sendEmail } from "../email/send";
import { renderEmail } from "../email/templates";
import type { Env } from "../env";
import { DeliveryError } from "../lib/delivery-error";
import {
	type NotificationRow,
	type OrgForNotifications,
	notificationLookups,
	notificationRepository,
	notificationSettingsRepository,
} from "../repos/notifications";
import type { MessageContext } from "../services/notification-text";
import { DELIVER_JOB } from "../services/notify";
import { lookupByEmail, postMessage } from "../slack/client";
import { slackMessage } from "../slack/messages";
import { type Job, registerJobHandler } from "./queue";

type DeliverJob = Job & { type: typeof DELIVER_JOB; id: string };

function absoluteUrl(env: Env, url: string | null): string | null {
	if (!url) return null;
	return url.startsWith("/") ? `${(env.APP_URL ?? "").replace(/\/+$/, "")}${url}` : url;
}

async function deliverEmail(env: Env, row: NotificationRow, org: OrgForNotifications) {
	const email = renderEmail(row.eventType, {
		userName: row.userName,
		context: (row.context ?? {}) as unknown as MessageContext,
		brand: { orgName: org.name, logoUrl: absoluteUrl(env, org.logoUrl), appUrl: env.APP_URL },
	});
	if (!email) throw new DeliveryError(`No email template for ${row.eventType}`, false);
	await sendEmail(env, { to: row.userEmail, ...email, idempotencyKey: row.id });
}

async function deliverSlack(env: Env, db: Db, row: NotificationRow, org: OrgForNotifications) {
	let slackUserId = await notificationLookups.slackUserId(db, row.userId);
	if (!slackUserId) {
		slackUserId = await lookupByEmail(env, row.userEmail);
		if (!slackUserId) throw new DeliveryError("No Slack member with this email", false);
		await notificationLookups.setSlackUserId(db, row.userId, slackUserId);
	}
	const context = (row.context ?? {}) as unknown as MessageContext;
	await postMessage(env, slackUserId, slackMessage(row.eventType, context, org.name));
}

// The queue's max_retries (wrangler.jsonc) plus the first try.
export const MAX_ATTEMPTS = 6;

/**
 * Sends one queued notification. The claim lets only one consumer send it.
 * It throws only for failures worth retrying, so the queue redelivers those;
 * on the last attempt the row is marked failed instead.
 */
export async function deliverNotification(
	env: Env,
	id: string,
	opts: { lastAttempt?: boolean } = {},
): Promise<void> {
	const db = createDb(env.DB);
	const row = await notificationRepository.claim(db, id);
	if (!row) return;
	try {
		const org = await notificationSettingsRepository.getOrg(db);
		if (row.channel === "email") await deliverEmail(env, row, org);
		else if (row.channel === "slack") await deliverSlack(env, db, row, org);
	} catch (err) {
		const message = err instanceof Error ? err.message : String(err);
		if (opts.lastAttempt || (err instanceof DeliveryError && !err.retryable)) {
			await notificationRepository.markFailed(db, id, message);
			return;
		}
		await notificationRepository.release(db, id, message);
		throw err;
	}
	await notificationRepository.markSent(db, id);
}

registerJobHandler<DeliverJob>(DELIVER_JOB, (env, job, { attempts }) =>
	deliverNotification(env, job.id, { lastAttempt: attempts >= MAX_ATTEMPTS }),
);
