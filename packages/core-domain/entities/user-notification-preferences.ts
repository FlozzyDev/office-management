import { z } from "zod";
import {
	NotificationChannelSchema,
	NotificationEventTypeSchema,
	ReminderMinutesSchema,
} from "./notification-types";

/**
 * User Notification Preferences
 *
 * Per-user notification settings that override org defaults.
 * Stored as an embedded document in the User collection.
 */

// ═══════════════════════════════════════════════════════════════════════════
// User Event Preference
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Per-event preference at the user level.
 * Users can disable specific event types or change channel preferences.
 */
export const UserEventPreferenceSchema = z.object({
	eventType: NotificationEventTypeSchema,

	/** Whether this event is enabled for the user (overrides org setting if false) */
	enabled: z.boolean().default(true),

	/** Which channels are enabled for this user (empty = use org defaults) */
	channels: z.array(NotificationChannelSchema).optional(),
});

export type UserEventPreference = z.infer<typeof UserEventPreferenceSchema>;

// ═══════════════════════════════════════════════════════════════════════════
// User Notification Preferences
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Channel-specific settings (e.g., cached Slack user info)
 */
export const ChannelSettingsSchema = z.object({
	slackUserId: z.string().optional(),
	slackDmChannelId: z.string().optional(),
});

export type ChannelSettings = z.infer<typeof ChannelSettingsSchema>;

/**
 * Full notification preferences for a user.
 */
export const UserNotificationPreferencesSchema = z.object({
	/** Per-event preferences (overrides org defaults) */
	eventPreferences: z.array(UserEventPreferenceSchema).default([]),

	/** User's preferred check-in reminder timing (overrides org default) */
	reminderMinutes: ReminderMinutesSchema.optional(),

	/** Whether the user has explicitly opted out of all notifications */
	globalOptOut: z.boolean().default(false),

	/** Channel-specific settings (cached integration data) */
	channelSettings: ChannelSettingsSchema.optional(),

	/** When the preferences were last updated */
	updatedAt: z.coerce.date().optional(),
});

export type UserNotificationPreferences = z.infer<typeof UserNotificationPreferencesSchema>;

// ═══════════════════════════════════════════════════════════════════════════
// Default Configuration
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Default notification preferences for new users
 */
export const DEFAULT_USER_NOTIFICATION_PREFERENCES: UserNotificationPreferences = {
	eventPreferences: [],
	globalOptOut: false,
};

/**
 * Update input schema for user notification preferences
 */
export const UpdateUserNotificationPreferencesInputSchema =
	UserNotificationPreferencesSchema.partial();

export type UpdateUserNotificationPreferencesInput = z.infer<
	typeof UpdateUserNotificationPreferencesInputSchema
>;
