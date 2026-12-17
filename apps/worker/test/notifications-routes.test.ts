import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { notifications, users } from "../src/db/schema";
import { MEMBER, seedUser } from "./fixtures";
import { OWNER, api, db, json } from "./helpers";
import { ALL_CHANNELS, addNotification } from "./notification-fixtures";

async function rowById(id: string) {
	const [row] = await db.select().from(notifications).where(eq(notifications.id, id));
	return row;
}

describe("bell", () => {
	it("lists only the caller's own in-app notifications, newest first, with the unread count", async () => {
		const member = await seedUser(MEMBER);
		const owner = await seedUser(OWNER);
		const older = await addNotification(member, { createdAt: new Date("2026-06-01T10:00:00Z") });
		const newer = await addNotification(member, { createdAt: new Date("2026-06-01T11:00:00Z") });
		await addNotification(member, {
			readAt: new Date(),
			createdAt: new Date("2026-06-01T09:00:00Z"),
		});
		await addNotification(member, { channel: "email", status: "pending" });
		await addNotification(member, { dismissedAt: new Date() });
		await addNotification(owner);

		const res = await api("/api/notifications", { as: MEMBER });
		expect(res.status).toBe(200);
		const page = await json(res);
		expect(page.notifications.map((n: { _id: string }) => n._id)).toEqual([
			newer.id,
			older.id,
			expect.any(String),
		]);
		expect(page.notifications.every((n: { channel: string }) => n.channel === "in_app")).toBe(true);
		expect(page.unreadCount).toBe(2);
		expect(page.nextCursor).toBeNull();

		expect(await json(await api("/api/notifications/unread-count", { as: MEMBER }))).toEqual({
			count: 2,
		});
		const unread = await json(await api("/api/notifications?unreadOnly=true", { as: MEMBER }));
		expect(unread.notifications).toHaveLength(2);
	});

	it("pages with a cursor", async () => {
		const member = await seedUser(MEMBER);
		for (let i = 0; i < 5; i++) {
			await addNotification(member, { createdAt: new Date(Date.UTC(2026, 5, 1, i)) });
		}
		const first = await json(await api("/api/notifications?limit=3", { as: MEMBER }));
		expect(first.notifications).toHaveLength(3);
		expect(first.nextCursor).toEqual(expect.any(String));
		const second = await json(
			await api(`/api/notifications?limit=3&cursor=${encodeURIComponent(first.nextCursor)}`, {
				as: MEMBER,
			}),
		);
		expect(second.notifications).toHaveLength(2);
		expect(second.nextCursor).toBeNull();
		const ids = [...first.notifications, ...second.notifications].map(
			(n: { _id: string }) => n._id,
		);
		expect(new Set(ids).size).toBe(5);
	});

	it("rejects a bad query", async () => {
		await seedUser(MEMBER);
		expect((await api("/api/notifications?limit=0", { as: MEMBER })).status).toBe(400);
	});

	it("is closed to signed-out callers", async () => {
		expect((await api("/api/notifications", { as: null })).status).not.toBe(200);
	});
});

describe("read and dismiss", () => {
	it("marks one notification read and keeps the first read time", async () => {
		const member = await seedUser(MEMBER);
		const row = await addNotification(member);
		const res = await api(`/api/notifications/${row.id}/read`, { as: MEMBER, method: "POST" });
		expect(res.status).toBe(200);
		const readAt = (await rowById(row.id))?.readAt;
		expect(readAt).toBeInstanceOf(Date);
		await api(`/api/notifications/${row.id}/read`, { as: MEMBER, method: "POST" });
		expect((await rowById(row.id))?.readAt?.getTime()).toBe(readAt?.getTime());
	});

	it("marks all of the caller's notifications read", async () => {
		const member = await seedUser(MEMBER);
		const owner = await seedUser(OWNER);
		await addNotification(member);
		await addNotification(member);
		const theirs = await addNotification(owner);
		const res = await api("/api/notifications/read-all", { as: MEMBER, method: "POST" });
		expect(await json(res)).toEqual({ success: true, count: 2 });
		expect((await rowById(theirs.id))?.readAt).toBeNull();
	});

	it("dismisses a notification so the bell no longer lists it", async () => {
		const member = await seedUser(MEMBER);
		const row = await addNotification(member);
		const res = await api(`/api/notifications/${row.id}/dismiss`, { as: MEMBER, method: "POST" });
		expect(res.status).toBe(200);
		expect((await rowById(row.id))?.dismissedAt).toBeInstanceOf(Date);
		const page = await json(await api("/api/notifications", { as: MEMBER }));
		expect(page.notifications).toEqual([]);
		expect(page.unreadCount).toBe(0);
	});

	it("answers 404 for a notification that does not exist", async () => {
		await seedUser(MEMBER);
		const missing = "ffffffffffffffffffffffff";
		for (const action of ["read", "dismiss"]) {
			const res = await api(`/api/notifications/${missing}/${action}`, {
				as: MEMBER,
				method: "POST",
			});
			expect(res.status).toBe(404);
		}
	});
});

describe("ownership", () => {
	it("does not let one user read, mark or dismiss another user's notification", async () => {
		const member = await seedUser(MEMBER);
		await seedUser(OWNER);
		const theirs = await addNotification(member);

		// The owner holds every permission and still cannot touch it.
		const list = await json(await api("/api/notifications"));
		expect(list.notifications).toEqual([]);
		expect(list.unreadCount).toBe(0);
		for (const action of ["read", "dismiss"]) {
			const res = await api(`/api/notifications/${theirs.id}/${action}`, { method: "POST" });
			expect(res.status, action).toBe(404);
		}
		await api("/api/notifications/read-all", { method: "POST" });

		const after = await rowById(theirs.id);
		expect(after?.readAt).toBeNull();
		expect(after?.dismissedAt).toBeNull();
	});

	it("does not let a user mark their own email or Slack rows", async () => {
		const member = await seedUser(MEMBER);
		const email = await addNotification(member, { channel: "email", status: "sent" });
		const res = await api(`/api/notifications/${email.id}/dismiss`, {
			as: MEMBER,
			method: "POST",
		});
		expect(res.status).toBe(404);
	});
});

describe("my preferences", () => {
	it("returns defaults and the channels this install can send on", async () => {
		await seedUser(MEMBER);
		const plain = await json(await api("/api/me/notification-preferences", { as: MEMBER }));
		expect(plain).toEqual({
			preferences: { eventPreferences: [], globalOptOut: false },
			availableChannels: ["in_app"],
		});
		const all = await json(
			await api("/api/me/notification-preferences", { as: MEMBER, env: ALL_CHANNELS }),
		);
		expect(all.availableChannels).toEqual(["in_app", "email", "slack"]);
	});

	it("saves the caller's own preferences and drops channels that are not offered", async () => {
		await seedUser(MEMBER);
		const owner = await seedUser(OWNER);
		const res = await api("/api/me/notification-preferences", {
			as: MEMBER,
			method: "PUT",
			env: { SLACK_BOT_TOKEN: "xoxb-test" },
			body: {
				eventPreferences: [
					{ eventType: "reservation_confirmed", enabled: true, channels: ["slack", "email"] },
					{ eventType: "check_in_reminder", enabled: false },
				],
				reminderMinutes: "30",
			},
		});
		expect(res.status).toBe(200);
		const saved = await json(await api("/api/me/notification-preferences", { as: MEMBER }));
		expect(saved.preferences).toMatchObject({
			reminderMinutes: "30",
			globalOptOut: false,
			eventPreferences: [
				{ eventType: "reservation_confirmed", enabled: true, channels: ["slack"] },
				{ eventType: "check_in_reminder", enabled: false },
			],
		});
		const [ownerRow] = await db.select().from(users).where(eq(users.id, owner._id));
		expect(ownerRow?.notificationPreferences).toBeNull();
	});

	it("updates one event and the global opt-out", async () => {
		await seedUser(MEMBER);
		const one = await api("/api/me/notification-preferences/events/reservation_updated", {
			as: MEMBER,
			method: "PATCH",
			body: { enabled: false },
		});
		expect(await json(one)).toMatchObject({
			eventPreference: { eventType: "reservation_updated", enabled: false },
		});
		const out = await api("/api/me/notification-preferences/opt-out", {
			as: MEMBER,
			method: "PATCH",
			body: { optOut: true },
		});
		expect(await json(out)).toEqual({ success: true, globalOptOut: true });
		const saved = await json(await api("/api/me/notification-preferences", { as: MEMBER }));
		expect(saved.preferences).toMatchObject({
			globalOptOut: true,
			eventPreferences: [{ eventType: "reservation_updated", enabled: false }],
		});
	});

	it("rejects an unknown event type and a bad body", async () => {
		await seedUser(MEMBER);
		const unknown = await api("/api/me/notification-preferences/events/nope", {
			as: MEMBER,
			method: "PATCH",
			body: { enabled: false },
		});
		expect(unknown.status).toBe(404);
		const bad = await api("/api/me/notification-preferences", {
			as: MEMBER,
			method: "PUT",
			body: { reminderMinutes: "7" },
		});
		expect(bad.status).toBe(400);
	});
});

describe("org notification settings", () => {
	it("lets a settings manager read and change them", async () => {
		const before = await json(await api("/api/settings/notification-config"));
		expect(before.config).toMatchObject({ eventRules: [], defaultReminderMinutes: "15" });
		const res = await api("/api/settings/notification-config", {
			method: "PATCH",
			body: {
				eventRules: [{ eventType: "check_in_success", enabled: false, channels: ["in_app"] }],
				defaultReminderMinutes: "10",
			},
		});
		expect(res.status).toBe(200);
		const after = await json(await api("/api/settings/notification-config"));
		expect(after.config).toMatchObject({
			eventRules: [{ eventType: "check_in_success", enabled: false, channels: ["in_app"] }],
			defaultReminderMinutes: "10",
		});
	});

	it("answers 403 to a plain member on every route", async () => {
		await seedUser(MEMBER);
		const calls: [string, unknown?][] = [["GET"], ["PATCH", { defaultReminderMinutes: "60" }]];
		for (const [method, body] of calls) {
			const res = await api("/api/settings/notification-config", { as: MEMBER, method, body });
			expect(res.status, method).toBe(403);
		}
		const config = await json(await api("/api/settings/notification-config"));
		expect(config.config.defaultReminderMinutes).toBe("15");
	});
});
