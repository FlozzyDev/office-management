import {
	NotificationEventTypeSchema,
	ReminderMinutesSchema,
	type UserNotificationPreferences,
} from "@app/core-domain";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { audit } from "../lib/audit";
import { notFound } from "../lib/errors";
import { body, query } from "../lib/validate";
import {
	type Channel,
	notificationRepository,
	notificationSettingsRepository,
} from "../repos/notifications";
import { allowedChannels, configuredChannels } from "../services/notification-preferences";

const ChannelSchema = z.enum(["in_app", "email", "slack"]);

const ListQuery = z.object({
	limit: z.coerce.number().int().min(1).max(100).optional(),
	cursor: z.string().optional(),
	unreadOnly: z.enum(["true", "false"]).optional(),
});

// Everything here is open to every signed-in user and acts only on the
// caller's own notifications: the repo filters every statement by user id.
export const notificationsRoutes = new Hono<AppEnv>();

notificationsRoutes.get("/", async (c) => {
	const db = c.get("db");
	const userId = c.get("actor").user.id;
	const { limit, cursor, unreadOnly } = query(c, ListQuery);
	const [page, unreadCount] = await Promise.all([
		notificationRepository.getInAppByUserId(db, userId, {
			limit,
			cursor,
			unreadOnly: unreadOnly === "true",
		}),
		notificationRepository.countUnread(db, userId),
	]);
	return c.json({ ...page, unreadCount });
});

notificationsRoutes.get("/unread-count", async (c) =>
	c.json({ count: await notificationRepository.countUnread(c.get("db"), c.get("actor").user.id) }),
);

notificationsRoutes.post("/read-all", async (c) => {
	const count = await notificationRepository.markAllAsRead(c.get("db"), c.get("actor").user.id);
	return c.json({ success: true, count });
});

notificationsRoutes.post("/:id/read", async (c) => {
	const found = await notificationRepository.markAsRead(
		c.get("db"),
		c.get("actor").user.id,
		c.req.param("id"),
	);
	if (!found) throw notFound("Notification not found");
	return c.json({ success: true });
});

notificationsRoutes.post("/:id/dismiss", async (c) => {
	const found = await notificationRepository.dismiss(
		c.get("db"),
		c.get("actor").user.id,
		c.req.param("id"),
	);
	if (!found) throw notFound("Notification not found");
	return c.json({ success: true });
});

const EventPreferenceBody = z.object({
	eventType: NotificationEventTypeSchema,
	enabled: z.boolean(),
	channels: z.array(z.string()).optional(),
});

const PreferencesBody = z.object({
	eventPreferences: z.array(EventPreferenceBody).max(50).optional(),
	reminderMinutes: ReminderMinutesSchema.optional(),
	globalOptOut: z.boolean().optional(),
});

function keepAllowed(
	channels: string[] | undefined,
	event: z.infer<typeof NotificationEventTypeSchema>,
	configured: Channel[],
): Channel[] | undefined {
	if (!channels) return undefined;
	return allowedChannels(event, configured).filter((c) => channels.includes(c));
}

// Open to every signed-in user: each person reads and writes only their own preferences.
export const notificationPreferencesRoutes = new Hono<AppEnv>();

notificationPreferencesRoutes.get("/", async (c) => {
	const prefs = await notificationSettingsRepository.getUserPreferences(
		c.get("db"),
		c.get("actor").user.id,
	);
	return c.json({
		preferences: {
			eventPreferences: prefs.eventPreferences,
			globalOptOut: prefs.globalOptOut,
			reminderMinutes: prefs.reminderMinutes,
		},
		availableChannels: configuredChannels(c.env),
	});
});

notificationPreferencesRoutes.put("/", async (c) => {
	const db = c.get("db");
	const data = await body(c, PreferencesBody);
	const configured = configuredChannels(c.env);
	const preferences: UserNotificationPreferences = {
		eventPreferences: (data.eventPreferences ?? []).map((p) => ({
			eventType: p.eventType,
			enabled: p.enabled,
			channels: keepAllowed(p.channels, p.eventType, configured),
		})),
		reminderMinutes: data.reminderMinutes,
		globalOptOut: data.globalOptOut ?? false,
		updatedAt: new Date(),
	};
	await notificationSettingsRepository.updateUserPreferences(
		db,
		c.get("actor").user.id,
		preferences,
	);
	return c.json({ success: true, preferences });
});

notificationPreferencesRoutes.patch("/events/:eventType", async (c) => {
	const db = c.get("db");
	const userId = c.get("actor").user.id;
	const event = NotificationEventTypeSchema.safeParse(c.req.param("eventType"));
	if (!event.success) throw notFound("Unknown event type");
	const data = await body(
		c,
		z.object({ enabled: z.boolean().optional(), channels: z.array(z.string()).optional() }),
	);
	const prefs = await notificationSettingsRepository.getUserPreferences(db, userId);
	const current = prefs.eventPreferences.find((p) => p.eventType === event.data);
	const channels = keepAllowed(data.channels, event.data, configuredChannels(c.env));
	const eventPreference = {
		eventType: event.data,
		enabled: data.enabled ?? current?.enabled ?? true,
		channels: channels ?? current?.channels,
	};
	await notificationSettingsRepository.updateUserPreferences(db, userId, {
		...prefs,
		eventPreferences: [
			...prefs.eventPreferences.filter((p) => p.eventType !== event.data),
			eventPreference,
		],
		updatedAt: new Date(),
	});
	return c.json({ success: true, eventPreference });
});

notificationPreferencesRoutes.patch("/opt-out", async (c) => {
	const db = c.get("db");
	const userId = c.get("actor").user.id;
	const { optOut } = await body(c, z.object({ optOut: z.boolean() }));
	const prefs = await notificationSettingsRepository.getUserPreferences(db, userId);
	await notificationSettingsRepository.updateUserPreferences(db, userId, {
		...prefs,
		globalOptOut: optOut,
		updatedAt: new Date(),
	});
	return c.json({ success: true, globalOptOut: optOut });
});

const ConfigBody = z.object({
	eventRules: z
		.array(
			z.object({
				eventType: NotificationEventTypeSchema,
				enabled: z.boolean(),
				channels: z.array(ChannelSchema),
			}),
		)
		.max(50)
		.optional(),
	defaultReminderMinutes: ReminderMinutesSchema.optional(),
});

export const notificationConfigRoutes = new Hono<AppEnv>();

notificationConfigRoutes.get("/", can("manage_settings"), async (c) => {
	const org = await notificationSettingsRepository.getOrg(c.get("db"));
	return c.json({ config: org.config, availableChannels: configuredChannels(c.env) });
});

notificationConfigRoutes.patch("/", can("manage_settings"), async (c) => {
	const db = c.get("db");
	const data = await body(c, ConfigBody);
	const org = await notificationSettingsRepository.getOrg(db);
	const config = await notificationSettingsRepository.updateOrgConfig(db, {
		eventRules: data.eventRules ?? org.config.eventRules,
		defaultReminderMinutes: data.defaultReminderMinutes ?? org.config.defaultReminderMinutes,
		updatedAt: new Date(),
	});
	await audit(c, {
		action: "settings.updated",
		category: "settings",
		resource: { type: "notification-config", name: org.name },
	});
	return c.json({ success: true, config });
});
