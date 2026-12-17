import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureBaseData } from "../src/db/bootstrap";
import { settings } from "../src/db/schema";
import { sendEmail } from "../src/email/send";
import { type EmailBrand, emailSubject, renderEmail } from "../src/email/templates";
import { deliverNotification } from "../src/jobs/notification-deliver";
import { DeliveryError } from "../src/lib/delivery-error";
import type { MessageContext } from "../src/services/notification-text";
import { MEMBER, seedUser } from "./fixtures";
import { db } from "./helpers";
import { ALL_CHANNELS, APP_URL, addNotification, reply, spyEnv } from "./notification-fixtures";

const brand: EmailBrand = {
	orgName: "Acme & Co",
	logoUrl: "https://office.example/api/files/settings/logo",
	appUrl: APP_URL,
};

const ctx: MessageContext = {
	spaceName: "D-12",
	spaceTypeName: "Desk",
	floorName: "1",
	buildingName: "North",
	siteName: "HQ",
	dateText: "Tue, Jun 2, 2026",
	timeText: "9:00 AM - 10:00 AM GMT+12",
	checkInRequired: true,
	viewUrl: `${APP_URL}/maps/f1?date=2026-06-02&highlight=s1`,
};

const fetchMock = vi.fn<typeof fetch>();

beforeEach(() => {
	fetchMock.mockReset();
	vi.stubGlobal("fetch", fetchMock);
});

afterEach(() => {
	vi.unstubAllGlobals();
});

describe("email templates", () => {
	it("has a template for each email event", () => {
		const subjects = Object.fromEntries(
			[
				"reservation_confirmed",
				"reservation_cancelled",
				"reservation_updated",
				"check_in_reminder",
				"reservation_released",
			].map((event) => [event, renderEmail(event, { context: ctx, brand })?.subject]),
		);
		expect(subjects).toEqual({
			reservation_confirmed: "Confirmed: Desk - D-12 on Tue, Jun 2, 2026",
			reservation_cancelled: "Cancelled: Desk - D-12 on Tue, Jun 2, 2026",
			reservation_updated: "Updated: Desk - D-12 on Tue, Jun 2, 2026",
			check_in_reminder: "Reminder: check in to Desk - D-12",
			reservation_released: "Released: Desk - D-12 on Tue, Jun 2, 2026",
		});
		expect(renderEmail("check_in_success", { context: ctx, brand })).toBeNull();
		expect(emailSubject("check_in_success", ctx)).toBe("Checked in");
	});

	it("shows the booking in the place's time with the org's name, logo and link", () => {
		const email = renderEmail("reservation_confirmed", { userName: "Sam", context: ctx, brand });
		expect(email?.html).toContain("Hi Sam,");
		expect(email?.html).toContain("Acme &amp; Co");
		expect(email?.html).toContain(`<img src="${brand.logoUrl}"`);
		expect(email?.html).toContain("Tue, Jun 2, 2026</strong> &middot; 9:00 AM - 10:00 AM GMT+12");
		expect(email?.html).toContain(`href="${ctx.viewUrl?.replace("&", "&amp;")}"`);
		expect(email?.html).toContain("Check-in is required");
		expect(email?.text).toContain("Tue, Jun 2, 2026 · 9:00 AM - 10:00 AM GMT+12");
		expect(email?.text).toContain(`View your reservation: ${ctx.viewUrl}`);
	});

	it("leaves the logo out when the org has none", () => {
		const email = renderEmail("reservation_updated", {
			context: ctx,
			brand: { ...brand, logoUrl: null },
		});
		expect(email?.html).not.toContain("<img");
		expect(email?.html).toContain("Hi there,");
	});

	it("names the canceller and the reason", () => {
		const email = renderEmail("reservation_cancelled", {
			context: { ...ctx, cancelledBy: "Ada", cancellationReason: "Cancelled by an administrator" },
			brand,
		});
		expect(email?.text).toContain("This reservation was cancelled by Ada.");
		expect(email?.text).toContain("Reason: Cancelled by an administrator");
	});

	it("escapes names that look like markup", () => {
		const email = renderEmail("reservation_confirmed", {
			userName: "<b>Eve</b>",
			context: { ...ctx, spaceName: '<script>alert("x")</script>' },
			brand,
		});
		expect(email?.html).not.toContain("<script>");
		expect(email?.html).not.toContain("<b>Eve</b>");
		expect(email?.html).toContain("&lt;b&gt;Eve&lt;/b&gt;");
	});
});

describe("sending through Resend", () => {
	const env = () => spyEnv(ALL_CHANNELS).env;
	const message = { to: "sam@example.com", subject: "Hi", html: "<p>Hi</p>", text: "Hi" };

	it("posts the message from EMAIL_FROM with the API key", async () => {
		fetchMock.mockResolvedValue(reply(200, { id: "em_1" }));
		await sendEmail(env(), { ...message, idempotencyKey: "k1" });
		const [url, init] = fetchMock.mock.calls[0] as [string, RequestInit];
		expect(url).toBe("https://api.resend.com/emails");
		expect(init.method).toBe("POST");
		expect(init.headers).toMatchObject({
			authorization: "Bearer re_test",
			"idempotency-key": "k1",
		});
		expect(JSON.parse(init.body as string)).toEqual({
			from: "Office <office@example.com>",
			to: ["sam@example.com"],
			subject: "Hi",
			html: "<p>Hi</p>",
			text: "Hi",
		});
	});

	it("says which failures are worth retrying", async () => {
		const failure = async (status: number) => {
			fetchMock.mockResolvedValueOnce(reply(status, { message: "x" }));
			return sendEmail(env(), message).catch((err: DeliveryError) => err);
		};
		expect(await failure(400)).toMatchObject({ retryable: false });
		expect(await failure(403)).toMatchObject({ retryable: false });
		expect(await failure(429)).toMatchObject({ retryable: true });
		expect(await failure(500)).toMatchObject({ retryable: true });
		fetchMock.mockRejectedValueOnce(new TypeError("fetch failed"));
		const network = await sendEmail(env(), message).catch((err: DeliveryError) => err);
		expect(network).toBeInstanceOf(DeliveryError);
		expect(network).toMatchObject({ retryable: true });
	});

	it("refuses to send without EMAIL_FROM", async () => {
		await expect(
			sendEmail(spyEnv({ RESEND_API_KEY: "re_test" }).env, message),
		).rejects.toMatchObject({ retryable: false });
		expect(fetchMock).not.toHaveBeenCalled();
	});

	it("uses the org's name and logo from settings, with the logo made absolute", async () => {
		await ensureBaseData(db);
		await db.update(settings).set({ name: "Acme", logoUrl: "/api/files/settings/logo" });
		const member = await seedUser(MEMBER);
		const row = await addNotification(member, {
			channel: "email",
			status: "pending",
			eventType: "reservation_released",
			context: ctx as unknown as Record<string, unknown>,
		});
		fetchMock.mockResolvedValue(reply(200, { id: "em_1" }));
		await deliverNotification(env(), row.id);
		const sent = JSON.parse((fetchMock.mock.calls[0]?.[1] as RequestInit).body as string);
		expect(sent.to).toEqual([MEMBER]);
		expect(sent.subject).toBe("Released: Desk - D-12 on Tue, Jun 2, 2026");
		expect(sent.html).toContain(`<img src="${APP_URL}/api/files/settings/logo" alt="Acme"`);
		expect(sent.html).toContain(`href="${APP_URL}"`);
	});
});
