import { eq } from "drizzle-orm";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { users } from "../src/db/schema";
import { deliverNotification } from "../src/jobs/notification-deliver";
import { notificationSettingsRepository } from "../src/repos/notifications";
import type { MessageContext } from "../src/services/notification-text";
import { type SlackError, lookupByEmail, postMessage } from "../src/slack/client";
import { slackMessage } from "../src/slack/messages";
import { MEMBER, seedUser } from "./fixtures";
import { db } from "./helpers";
import { ALL_CHANNELS, APP_URL, addNotification, reply, spyEnv } from "./notification-fixtures";

const ctx: MessageContext = {
	spaceName: "D-12",
	spaceTypeName: "Desk",
	floorName: "1",
	buildingName: "North",
	dateText: "Mon, Jun 1, 2026",
	timeText: "6:00 PM - 7:30 PM PDT",
	viewUrl: `${APP_URL}/maps/f1?date=2026-06-01&highlight=s1`,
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

describe("Slack client", () => {
	it("looks a member up by email with the bot token", async () => {
		fetchMock.mockResolvedValueOnce(reply(200, { ok: true, user: { id: "U1" } }));
		expect(await lookupByEmail(env(), "a+b@example.com")).toBe("U1");
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe("https://slack.com/api/users.lookupByEmail?email=a%2Bb%40example.com");
		expect(init.headers).toMatchObject({ authorization: "Bearer xoxb-test" });
	});

	it("returns null for an email with no member", async () => {
		fetchMock.mockResolvedValueOnce(reply(200, { ok: false, error: "users_not_found" }));
		expect(await lookupByEmail(env(), "x@example.com")).toBeNull();
	});

	it("says which errors are worth retrying", async () => {
		const failure = (res: Response) => {
			fetchMock.mockResolvedValueOnce(res);
			return postMessage(env(), "U1", { text: "hi" }).catch((err: SlackError) => err);
		};
		expect(await failure(reply(200, { ok: false, error: "channel_not_found" }))).toMatchObject({
			code: "channel_not_found",
			retryable: false,
		});
		expect(await failure(reply(200, { ok: false, error: "ratelimited" }))).toMatchObject({
			retryable: true,
		});
		expect(await failure(reply(429))).toMatchObject({ code: "http_429", retryable: true });
		expect(await failure(reply(503))).toMatchObject({ retryable: true });
		expect(await failure(reply(404))).toMatchObject({ retryable: false });
	});

	it("does not call out without a token", async () => {
		await expect(lookupByEmail(spyEnv().env, "x@example.com")).rejects.toMatchObject({
			retryable: false,
		});
		expect(fetchMock).not.toHaveBeenCalled();
	});
});

describe("Slack messages", () => {
	it("builds a DM with the booking in the place's time and a link button", () => {
		const message = slackMessage("reservation_confirmed", ctx, "Acme");
		expect(message.text).toBe(
			"Your reservation for Desk - D-12 is confirmed. Mon, Jun 1, 2026, 6:00 PM - 7:30 PM PDT",
		);
		expect(message.blocks).toContainEqual({
			type: "section",
			text: { type: "mrkdwn", text: "*Date:* Mon, Jun 1, 2026\n*Time:* 6:00 PM - 7:30 PM PDT" },
		});
		expect(message.blocks).toContainEqual({
			type: "actions",
			elements: [
				{
					type: "button",
					text: { type: "plain_text", text: "Open in app", emoji: true },
					url: ctx.viewUrl,
				},
			],
		});
		expect(JSON.stringify(message.blocks)).not.toContain("action_id");
	});

	it("labels the link for a release and shows the reason", () => {
		const message = slackMessage(
			"reservation_released",
			{ ...ctx, cancellationReason: "Nobody checked in" },
			"Acme",
		);
		const actions = message.blocks.find((b) => b.type === "actions") as {
			elements: { text: { text: string } }[];
		};
		expect(actions.elements[0]?.text.text).toBe("Book again");
		expect(JSON.stringify(message.blocks)).toContain("*Reason:* Nobody checked in");
	});

	it("escapes Slack markup in names", () => {
		const message = slackMessage("check_in_success", { ...ctx, spaceName: "<!here> & co" }, "A<B");
		const json = JSON.stringify(message.blocks);
		expect(json).not.toContain("<!here>");
		expect(json).toContain("&lt;!here&gt; &amp; co");
		expect(json).toContain("Sent by A&lt;B");
	});
});

describe("Slack delivery", () => {
	async function pendingSlack(userId: string, email: string) {
		return addNotification(
			{ _id: userId, email },
			{ channel: "slack", status: "pending", context: ctx as unknown as Record<string, unknown> },
		);
	}

	it("looks the member up once and reuses the cached id", async () => {
		const member = await seedUser(MEMBER);
		fetchMock.mockImplementation(async (input) =>
			String(input).includes("users.lookupByEmail")
				? reply(200, { ok: true, user: { id: "U42" } })
				: reply(200, { ok: true, ts: "1" }),
		);
		await deliverNotification(env(), (await pendingSlack(member._id, MEMBER)).id);
		await deliverNotification(env(), (await pendingSlack(member._id, MEMBER)).id);
		const urls = fetchMock.mock.calls.map(([url]) => String(url));
		expect(urls.filter((u) => u.includes("users.lookupByEmail"))).toHaveLength(1);
		expect(urls.filter((u) => u.endsWith("chat.postMessage"))).toHaveLength(2);
		const [user] = await db.select().from(users).where(eq(users.id, member._id));
		expect(user?.slackUserId).toBe("U42");
	});

	it("DMs the member with the message blocks", async () => {
		const member = await seedUser(MEMBER);
		await db.update(users).set({ slackUserId: "U7" }).where(eq(users.id, member._id));
		fetchMock.mockResolvedValue(reply(200, { ok: true, ts: "1" }));
		await deliverNotification(env(), (await pendingSlack(member._id, MEMBER)).id);
		expect(fetchMock).toHaveBeenCalledTimes(1);
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe("https://slack.com/api/chat.postMessage");
		const payload = JSON.parse(init.body as string);
		expect(payload).toEqual({
			channel: "U7",
			...slackMessage(
				"reservation_confirmed",
				ctx,
				(await notificationSettingsRepository.getOrg(db)).name,
			),
		});
	});
});
