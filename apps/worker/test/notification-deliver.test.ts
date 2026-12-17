import { createExecutionContext, createMessageBatch, getQueueResult } from "cloudflare:test";
import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { notifications, users } from "../src/db/schema";
import { MAX_ATTEMPTS, deliverNotification } from "../src/jobs/notification-deliver";
import { type Job, handleQueue } from "../src/jobs/queue";
import type { MessageContext } from "../src/services/notification-text";
import { MEMBER, seedUser } from "./fixtures";
import { db } from "./helpers";
import { ALL_CHANNELS, addNotification, reply, spyEnv } from "./notification-fixtures";

const context: MessageContext = {
	reservationId: "aaaaaaaaaaaaaaaaaaaaaaaa",
	spaceName: "D-12",
	spaceTypeName: "Desk",
	floorName: "1",
	buildingName: "North",
	dateText: "Mon, Jun 1, 2026",
	timeText: "9:00 AM - 10:00 AM PDT",
	viewUrl: "https://office.example/maps/f1?date=2026-06-01&highlight=s1",
};

const fetchMock = vi.fn<typeof fetch>();
const env = () => spyEnv(ALL_CHANNELS).env;

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

async function pending(channel: "email" | "slack") {
	const member = await seedUser(MEMBER);
	const row = await addNotification(member, {
		channel,
		status: "pending",
		userName: "Member",
		context: context as unknown as Record<string, unknown>,
	});
	return { member, row };
}

async function statusOf(id: string) {
	const [row] = await db.select().from(notifications).where(eq(notifications.id, id));
	return row;
}

describe("delivering a notification", () => {
	it("sends an email once and marks it sent", async () => {
		const { row } = await pending("email");
		fetchMock.mockResolvedValue(reply(200, { id: "em_1" }));
		await deliverNotification(env(), row.id);
		await deliverNotification(env(), row.id);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe("https://api.resend.com/emails");
		expect((init.headers as Record<string, string>)["idempotency-key"]).toBe(row.id);
		const after = await statusOf(row.id);
		expect(after?.status).toBe("sent");
		expect(after?.sentAt).toBeInstanceOf(Date);
	});

	it("lets only one of two concurrent consumers send", async () => {
		const { row } = await pending("email");
		fetchMock.mockImplementation(async () => reply(200, { id: "em_1" }));
		await Promise.all([deliverNotification(env(), row.id), deliverNotification(env(), row.id)]);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		expect((await statusOf(row.id))?.status).toBe("sent");
	});

	it("does nothing for a row that was already sent or failed", async () => {
		const member = await seedUser(MEMBER);
		const sent = await addNotification(member, { channel: "email", status: "sent" });
		const failed = await addNotification(member, { channel: "slack", status: "failed" });
		await deliverNotification(env(), sent.id);
		await deliverNotification(env(), failed.id);
		await deliverNotification(env(), "ffffffffffffffffffffffff");
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("marks a 4xx failed without retrying", async () => {
		const { row } = await pending("email");
		fetchMock.mockResolvedValue(reply(422, { message: "bad from address" }));
		await expect(deliverNotification(env(), row.id)).resolves.toBeUndefined();
		const after = await statusOf(row.id);
		expect(after?.status).toBe("failed");
		expect(after?.error).toContain("Resend 422");
	});

	it("puts a 5xx back to pending and throws so the queue retries", async () => {
		const { row } = await pending("email");
		fetchMock.mockResolvedValueOnce(reply(503));
		await expect(deliverNotification(env(), row.id)).rejects.toThrow("Resend 503");
		expect((await statusOf(row.id))?.status).toBe("pending");

		fetchMock.mockResolvedValueOnce(reply(200, { id: "em_1" }));
		await deliverNotification(env(), row.id);
		expect((await statusOf(row.id))?.status).toBe("sent");
		expect(fetchMock).toHaveBeenCalledTimes(2);
	});

	it("retries a 429 and a network error", async () => {
		const { row } = await pending("email");
		fetchMock.mockResolvedValueOnce(reply(429));
		await expect(deliverNotification(env(), row.id)).rejects.toThrow();
		fetchMock.mockRejectedValueOnce(new TypeError("Network connection lost"));
		await expect(deliverNotification(env(), row.id)).rejects.toThrow("Network connection lost");
		expect((await statusOf(row.id))?.status).toBe("pending");
	});

	it("marks a retryable failure failed on the last attempt", async () => {
		const { row } = await pending("email");
		fetchMock.mockResolvedValue(reply(500));
		await deliverNotification(env(), row.id, { lastAttempt: true });
		expect((await statusOf(row.id))?.status).toBe("failed");
	});

	it("fails without calling out when email is not set up", async () => {
		const { row } = await pending("email");
		await deliverNotification(spyEnv().env, row.id);
		expect(fetchMock).not.toHaveBeenCalled();
		expect(await statusOf(row.id)).toMatchObject({
			status: "failed",
			error: "RESEND_API_KEY is not set",
		});
	});

	it("sends a Slack DM and caches the member id", async () => {
		const { member, row } = await pending("slack");
		fetchMock
			.mockResolvedValueOnce(reply(200, { ok: true, user: { id: "U123" } }))
			.mockResolvedValueOnce(reply(200, { ok: true, ts: "1.2" }));
		await deliverNotification(env(), row.id);
		expect((await statusOf(row.id))?.status).toBe("sent");
		const [user] = await db.select().from(users).where(eq(users.id, member._id));
		expect(user?.slackUserId).toBe("U123");
		const post = fetchMock.mock.calls[1] as [string, RequestInit];
		expect(post[0]).toBe("https://slack.com/api/chat.postMessage");
		expect(JSON.parse(post[1].body as string).channel).toBe("U123");
	});

	it("marks a Slack row failed when nobody in the workspace has the email", async () => {
		const { row } = await pending("slack");
		fetchMock.mockResolvedValueOnce(reply(200, { ok: false, error: "users_not_found" }));
		await deliverNotification(env(), row.id);
		expect(await statusOf(row.id)).toMatchObject({ status: "failed" });
		expect(fetchMock).toHaveBeenCalledTimes(1);
	});
});

describe("delivery from the queue", () => {
	function batchFor(id: string, attempts: number) {
		return createMessageBatch<Job>("office-jobs", [
			{
				id: "m1",
				timestamp: new Date(),
				attempts,
				body: { type: "notification.deliver", id },
			},
		]);
	}

	it("acks a sent message and retries a 5xx", async () => {
		const ok = await pending("email");
		fetchMock.mockResolvedValueOnce(reply(200, { id: "em_1" }));
		const first = batchFor(ok.row.id, 1);
		await handleQueue(first, env());
		expect((await getQueueResult(first, createExecutionContext())).explicitAcks).toEqual(["m1"]);

		await db
			.update(notifications)
			.set({ status: "pending" })
			.where(eq(notifications.id, ok.row.id));
		fetchMock.mockResolvedValueOnce(reply(502));
		const second = batchFor(ok.row.id, 1);
		await handleQueue(second, env());
		const result = await getQueueResult(second, createExecutionContext());
		expect(result.retryMessages.map((m) => m.msgId)).toEqual(["m1"]);
		expect((await statusOf(ok.row.id))?.status).toBe("pending");
	});

	it("acks a 4xx and stops on the last attempt", async () => {
		const { row } = await pending("email");
		fetchMock.mockResolvedValueOnce(reply(400));
		const batch = batchFor(row.id, 1);
		await handleQueue(batch, env());
		expect((await getQueueResult(batch, createExecutionContext())).explicitAcks).toEqual(["m1"]);

		await db.update(notifications).set({ status: "pending" }).where(eq(notifications.id, row.id));
		fetchMock.mockResolvedValueOnce(reply(500));
		const last = batchFor(row.id, MAX_ATTEMPTS);
		await handleQueue(last, env());
		expect((await getQueueResult(last, createExecutionContext())).explicitAcks).toEqual(["m1"]);
		expect((await statusOf(row.id))?.status).toBe("failed");
	});
});
