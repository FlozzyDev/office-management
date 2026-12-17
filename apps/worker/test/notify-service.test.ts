import type { OrgNotificationConfig, UserNotificationPreferences } from "@app/core-domain";
import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { users } from "../src/db/schema";
import { renderEmail } from "../src/email/templates";
import { notificationSettingsRepository } from "../src/repos/notifications";
import { getReminderMinutes, resolveChannels } from "../src/services/notification-preferences";
import type { MessageContext } from "../src/services/notification-text";
import {
	emitCheckInReminder,
	emitCheckInSuccess,
	emitReservationCancelled,
	emitReservationConfirmed,
	emitReservationReassigned,
	emitReservationReleased,
	emitReservationUpdated,
	emitSpaceDeleted,
	reminderMinutesFor,
} from "../src/services/notify";
import { slackMessage } from "../src/slack/messages";
import { MEMBER, seedTree, seedUser } from "./fixtures";
import { OWNER, db } from "./helpers";
import {
	ALL_CHANNELS,
	APP_URL,
	allNotifications,
	booking,
	deps,
	seedSpace,
} from "./notification-fixtures";

const ALL = ["in_app", "email", "slack"] as const;
const org = (rules: OrgNotificationConfig["eventRules"] = []): OrgNotificationConfig => ({
	eventRules: rules,
	defaultReminderMinutes: "15",
});
const prefs = (p: Partial<UserNotificationPreferences> = {}): UserNotificationPreferences => ({
	eventPreferences: [],
	globalOptOut: false,
	...p,
});

async function setPreferences(userId: string, p: Partial<UserNotificationPreferences>) {
	await db
		.update(users)
		.set({ notificationPreferences: prefs(p) })
		.where(eq(users.id, userId));
}

describe("preference cascade", () => {
	it("uses every configured channel by default", () => {
		expect(resolveChannels("reservation_confirmed", org(), prefs(), ALL)).toEqual([...ALL]);
		expect(resolveChannels("reservation_confirmed", null, null, ["in_app"])).toEqual(["in_app"]);
	});

	it("sends nothing to a user who opted out of everything", () => {
		expect(
			resolveChannels("reservation_confirmed", org(), prefs({ globalOptOut: true }), ALL),
		).toEqual([]);
	});

	it("lets the org switch an event off for everyone", () => {
		const config = org([{ eventType: "reservation_updated", enabled: false, channels: ["email"] }]);
		expect(resolveChannels("reservation_updated", config, prefs(), ALL)).toEqual([]);
		expect(resolveChannels("reservation_confirmed", config, prefs(), ALL)).toEqual([...ALL]);
	});

	it("lets the user switch an event off or narrow its channels", () => {
		const off = prefs({
			eventPreferences: [{ eventType: "reservation_confirmed", enabled: false }],
		});
		expect(resolveChannels("reservation_confirmed", org(), off, ALL)).toEqual([]);
		const narrow = prefs({
			eventPreferences: [
				{ eventType: "reservation_confirmed", enabled: true, channels: ["slack"] },
			],
		});
		expect(resolveChannels("reservation_confirmed", org(), narrow, ALL)).toEqual(["slack"]);
	});

	it("falls back to the offered channels when the user's choice is not available", () => {
		const slackOnly = prefs({
			eventPreferences: [
				{ eventType: "reservation_confirmed", enabled: true, channels: ["slack"] },
			],
		});
		expect(resolveChannels("reservation_confirmed", org(), slackOnly, ["in_app", "email"])).toEqual(
			["in_app", "email"],
		);
	});

	it("applies the cancellation switch to releases", () => {
		const off = prefs({
			eventPreferences: [{ eventType: "reservation_cancelled", enabled: false }],
		});
		expect(resolveChannels("reservation_released", org(), off, ALL)).toEqual([]);
	});

	it("never emails events that have no email template", () => {
		expect(resolveChannels("check_in_success", org(), prefs(), ALL)).toEqual(["in_app", "slack"]);
		const emailOnly = prefs({
			eventPreferences: [{ eventType: "check_in_success", enabled: true, channels: ["email"] }],
		});
		expect(resolveChannels("check_in_success", org(), emailOnly, ALL)).toEqual(["in_app", "slack"]);
	});

	it("takes reminder minutes from the user, then the org, then 15", () => {
		expect(getReminderMinutes(null, null)).toBe(15);
		expect(getReminderMinutes({ ...org(), defaultReminderMinutes: "30" }, prefs())).toBe(30);
		expect(
			getReminderMinutes(
				{ ...org(), defaultReminderMinutes: "30" },
				prefs({ reminderMinutes: "5" }),
			),
		).toBe(5);
	});
});

async function scene(timezone?: string) {
	const tree = await seedTree(timezone);
	const space = await seedSpace(tree.floor._id);
	const member = await seedUser(MEMBER);
	return { tree, space, member };
}

describe("emitting events", () => {
	it("writes only the in-app row when email and Slack are not set up", async () => {
		const { space, member } = await scene();
		const d = deps();
		await emitReservationConfirmed(d, booking(space, member));
		const rows = await allNotifications();
		expect(rows).toHaveLength(1);
		expect(rows[0]).toMatchObject({
			userId: member._id,
			userEmail: MEMBER,
			channel: "in_app",
			status: "sent",
			eventType: "reservation_confirmed",
			subject: "Reservation confirmed",
			referenceId: "aaaaaaaaaaaaaaaaaaaaaaaa",
			referenceType: "reservation",
		});
		expect(rows[0]?.sentAt).toBeInstanceOf(Date);
		expect(d.jobs).toEqual([]);
	});

	it("skips email without an API key and Slack without a token", async () => {
		const { space, member } = await scene();
		const emailOnly = deps({ RESEND_API_KEY: "re_test", SLACK_BOT_TOKEN: undefined });
		await emitReservationConfirmed(emailOnly, booking(space, member));
		expect((await allNotifications()).map((r) => r.channel).sort()).toEqual(["email", "in_app"]);

		const slackOnly = deps({ SLACK_BOT_TOKEN: "xoxb-test", RESEND_API_KEY: undefined });
		await emitReservationUpdated(slackOnly, booking(space, member));
		const updated = (await allNotifications()).filter((r) => r.eventType === "reservation_updated");
		expect(updated.map((r) => r.channel).sort()).toEqual(["in_app", "slack"]);
	});

	it("queues one delivery job for each pending email and Slack row", async () => {
		const { space, member } = await scene();
		const d = deps(ALL_CHANNELS);
		await emitReservationConfirmed(d, booking(space, member));
		const rows = await allNotifications();
		expect(rows.map((r) => `${r.channel}:${r.status}`).sort()).toEqual([
			"email:pending",
			"in_app:sent",
			"slack:pending",
		]);
		const pendingIds = rows.filter((r) => r.status === "pending").map((r) => r.id);
		expect(d.jobs.map((j) => j.type)).toEqual(["notification.deliver", "notification.deliver"]);
		expect(d.jobs.map((j) => j.id).sort()).toEqual(pendingIds.sort());
		expect(rows.find((r) => r.channel === "email")?.subject).toBe(
			"Confirmed: Desk - D-12 on Mon, Jun 1, 2026",
		);
	});

	it("follows the user's and the org's preferences", async () => {
		const { space, member } = await scene();
		await setPreferences(member._id, {
			eventPreferences: [
				{ eventType: "reservation_confirmed", enabled: true, channels: ["in_app"] },
				{ eventType: "reservation_updated", enabled: false },
			],
		});
		await notificationSettingsRepository.updateOrgConfig(db, {
			eventRules: [{ eventType: "check_in_success", enabled: false, channels: [] }],
			defaultReminderMinutes: "15",
		});
		const d = deps(ALL_CHANNELS);
		await emitReservationConfirmed(d, booking(space, member));
		await emitReservationUpdated(d, booking(space, member));
		await emitCheckInSuccess(d, booking(space, member));
		const rows = await allNotifications();
		expect(rows.map((r) => `${r.eventType}:${r.channel}`)).toEqual([
			"reservation_confirmed:in_app",
		]);
		expect(d.jobs).toEqual([]);

		await setPreferences(member._id, { globalOptOut: true });
		await emitReservationCancelled(d, booking(space, member));
		expect(await allNotifications()).toHaveLength(1);
	});

	it("does not notify suspended people or calendar placeholders", async () => {
		const { space, member } = await scene();
		await db.update(users).set({ status: "suspended" }).where(eq(users.id, member._id));
		await emitReservationConfirmed(deps(ALL_CHANNELS), booking(space, member));
		await db
			.update(users)
			.set({ status: "active", directorySource: "calendar" })
			.where(eq(users.id, member._id));
		await emitReservationConfirmed(deps(ALL_CHANNELS), booking(space, member));
		expect(await allNotifications()).toHaveLength(0);
	});

	it("notifies the organizer, not the person who booked for them", async () => {
		const { space, member } = await scene();
		const owner = await seedUser(OWNER);
		await emitReservationConfirmed(deps(), booking(space, member, { created_by: owner._id }));
		expect((await allNotifications()).map((r) => r.userId)).toEqual([member._id]);
	});
});

describe("message times are in the place's timezone", () => {
	it("shows the evening before for an office in America/Los_Angeles", async () => {
		const { tree, space, member } = await scene("America/Los_Angeles");
		// 01:00 UTC on June 2 is 6 PM on June 1 in Los Angeles.
		const reservation = booking(space, member, {
			date: "2026-06-01",
			start_datetime: new Date("2026-06-02T01:00:00Z"),
			end_datetime: new Date("2026-06-02T02:30:00Z"),
		});
		await emitReservationConfirmed(deps(), reservation);
		const [row] = await allNotifications();
		expect(row?.context).toMatchObject({
			date: "2026-06-01",
			dateText: "Mon, Jun 1, 2026",
			startTime: "6:00 PM",
			endTime: "7:30 PM",
			timeText: "6:00 PM - 7:30 PM PDT",
			timezone: "America/Los_Angeles",
			spaceName: "D-12",
			spaceTypeName: "Desk",
			floorName: "1",
			buildingName: "North",
			siteName: "HQ",
			viewUrl: `${APP_URL}/maps/${tree.floor._id}?date=2026-06-01&highlight=${space.id}`,
		});
		expect(row?.textPreview).toBe(
			"North - Desk - D-12\nMon, Jun 1, 2026 · 6:00 PM - 7:30 PM PDT\nClick to view on map",
		);
	});

	it("shows the next morning for an office in Pacific/Auckland", async () => {
		const { space, member } = await scene("Pacific/Auckland");
		// 21:00 UTC on June 1 is 9 AM on June 2 in Auckland.
		const reservation = booking(space, member, {
			date: "2026-06-02",
			start_datetime: new Date("2026-06-01T21:00:00Z"),
			end_datetime: new Date("2026-06-01T22:00:00Z"),
		});
		await emitReservationConfirmed(deps(ALL_CHANNELS), reservation);
		const rows = await allNotifications();
		for (const row of rows) {
			expect(row.context).toMatchObject({
				date: "2026-06-02",
				dateText: "Tue, Jun 2, 2026",
				startTime: "9:00 AM",
				endTime: "10:00 AM",
				timezone: "Pacific/Auckland",
			});
			expect(row.textPreview).toContain("Tue, Jun 2, 2026 · 9:00 AM - 10:00 AM GMT+12");
		}
		expect(rows.find((r) => r.channel === "email")?.subject).toBe(
			"Confirmed: Desk - D-12 on Tue, Jun 2, 2026",
		);
		const context = rows[0]?.context as unknown as MessageContext;
		const brand = { orgName: "Acme", logoUrl: null, appUrl: APP_URL };
		expect(renderEmail("reservation_confirmed", { context, brand })?.text).toContain(
			"Tue, Jun 2, 2026 · 9:00 AM - 10:00 AM GMT+12",
		);
		expect(slackMessage("reservation_confirmed", context, "Acme").text).toContain(
			"Tue, Jun 2, 2026, 9:00 AM - 10:00 AM GMT+12",
		);
	});

	it("keeps the booking's own date for an all-day booking", async () => {
		const { space, member } = await scene("America/Los_Angeles");
		const reservation = booking(space, member, {
			is_all_day: true,
			date: "2026-06-01",
			start_datetime: undefined,
			end_datetime: undefined,
		});
		await emitReservationConfirmed(deps(), reservation);
		const [row] = await allNotifications();
		expect(row?.context).toMatchObject({
			date: "2026-06-01",
			dateText: "Mon, Jun 1, 2026",
			timeText: "All day",
			isAllDay: true,
		});
	});

	it("falls back to the org timezone when the place has none", async () => {
		const { tree, space, member } = await scene("America/Los_Angeles");
		await db.run("UPDATE places SET working_hours_config = NULL");
		await db.run(`UPDATE settings SET timezone = 'Pacific/Auckland'`);
		await emitReservationConfirmed(deps(), booking(space, member));
		const [row] = await allNotifications();
		expect(tree.floor._id).toBeTruthy();
		expect(row?.context).toMatchObject({ timezone: "Pacific/Auckland", date: "2026-06-02" });
	});
});

describe("each event", () => {
	it("names who cancelled and why", async () => {
		const { space, member } = await scene();
		const owner = await seedUser(OWNER);
		await emitReservationCancelled(deps(), booking(space, member), {
			cancelledByUserId: owner._id,
			reason: "admin",
		});
		const [row] = await allNotifications();
		expect(row?.eventType).toBe("reservation_cancelled");
		expect(row?.context).toMatchObject({
			cancelledBy: "Owner",
			cancellationReason: "Cancelled by an administrator",
		});
	});

	it("leaves out the canceller when people cancel their own booking", async () => {
		const { space, member } = await scene();
		await emitReservationCancelled(deps(), booking(space, member), {
			cancelledByUserId: member._id,
			reason: "manual",
		});
		const [row] = await allNotifications();
		expect(row?.context?.cancelledBy).toBeUndefined();
		expect(row?.context?.cancellationReason).toBeUndefined();
	});

	it("tells both the new and the previous organizer about a reassignment", async () => {
		const { space, member } = await scene();
		const owner = await seedUser(OWNER);
		await emitReservationReassigned(deps(), booking(space, member), owner._id);
		const rows = await allNotifications();
		expect(rows.map((r) => r.userId).sort()).toEqual([member._id, owner._id].sort());
		expect(rows.find((r) => r.userId === owner._id)?.context?.reassignedTo).toBe("Member");
		expect(rows.find((r) => r.userId === member._id)?.context?.reassignedTo).toBeUndefined();
	});

	it("says how long until a reminded booking starts", async () => {
		const { space, member } = await scene();
		const d = deps(ALL_CHANNELS);
		await emitCheckInReminder(d, booking(space, member, { check_in_required: true }), {
			now: new Date("2026-06-01T15:45:00Z"),
		});
		const rows = await allNotifications();
		expect(rows).toHaveLength(3);
		expect(rows[0]?.context).toMatchObject({ minutesUntilStart: 15, checkInRequired: true });
		expect(rows.find((r) => r.channel === "email")?.subject).toBe(
			"Reminder: check in to Desk - D-12",
		);
	});

	it("records a release with its reason", async () => {
		const { space, member } = await scene();
		const d = deps(ALL_CHANNELS);
		await emitReservationReleased(d, booking(space, member));
		const rows = await allNotifications();
		expect(rows.map((r) => r.channel).sort()).toEqual(["email", "in_app", "slack"]);
		for (const row of rows) {
			expect(row.eventType).toBe("reservation_released");
			expect(row.context?.cancellationReason).toBe("Nobody checked in");
		}
		expect(rows.find((r) => r.channel === "in_app")?.subject).toBe("Reservation released");
		expect(rows.find((r) => r.channel === "email")?.subject).toBe(
			"Released: Desk - D-12 on Mon, Jun 1, 2026",
		);
	});

	it("sends one notice per person when a space is removed", async () => {
		const { space, member } = await scene();
		const owner = await seedUser(OWNER);
		const d = deps(ALL_CHANNELS);
		await emitSpaceDeleted(
			d,
			[
				booking(space, member),
				booking(space, member, { _id: "bbbbbbbbbbbbbbbbbbbbbbbb" }),
				booking(space, owner, { _id: "cccccccccccccccccccccccc" }),
				booking(space, owner, { _id: "dddddddddddddddddddddddd", source: "google_calendar" }),
			],
			"D-12",
		);
		const inApp = (await allNotifications()).filter((r) => r.channel === "in_app");
		expect(inApp).toHaveLength(2);
		const mine = inApp.find((r) => r.userId === member._id);
		expect(mine).toMatchObject({ eventType: "space_deleted", referenceType: "space" });
		expect(mine?.textPreview).toBe(
			"D-12 was removed, so your 2 reservations there were cancelled.",
		);
		expect(inApp.find((r) => r.userId === owner._id)?.context?.cancelledReservationCount).toBe(1);
		// No email template for this event, so only Slack is queued.
		expect(d.jobs).toHaveLength(2);
	});

	it("reports each person's reminder lead time", async () => {
		const member = await seedUser(MEMBER);
		const owner = await seedUser(OWNER);
		await setPreferences(member._id, { reminderMinutes: "30" });
		const minutes = await reminderMinutesFor(deps(), [member._id, owner._id]);
		expect(minutes.get(member._id)).toBe(30);
		expect(minutes.get(owner._id)).toBe(15);
	});
});
