import { z } from "zod";
import {
	NotificationChannelSchema,
	NotificationEventTypeSchema,
	ReminderMinutesSchema,
} from "./notification-types";

/**
 * Organization Notification Configuration
 *
 * Defines org-level defaults and branding for notifications.
 * Stored as an embedded document in the Organization collection.
 */

// ═══════════════════════════════════════════════════════════════════════════
// Event Rule Configuration
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Per-event configuration at the org level.
 * Defines which channels are enabled by default for each event type.
 */
export const OrgEventRuleSchema = z.object({
	eventType: NotificationEventTypeSchema,

	/** Whether this event is enabled for the organization */
	enabled: z.boolean().default(true),

	/** Which channels are enabled for this event (defaults to email only) */
	channels: z.array(NotificationChannelSchema).default(["email"]),
});

export type OrgEventRule = z.infer<typeof OrgEventRuleSchema>;

// ═══════════════════════════════════════════════════════════════════════════
// Organization Notification Configuration
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Full notification configuration for an organization.
 */
export const OrgNotificationConfigSchema = z.object({
	/** Per-event rules (overrides global defaults) */
	eventRules: z.array(OrgEventRuleSchema).default([]),

	/** Default check-in reminder timing in minutes */
	defaultReminderMinutes: ReminderMinutesSchema.default("15"),

	/** When the configuration was last updated */
	updatedAt: z.coerce.date().optional(),
});

export type OrgNotificationConfig = z.infer<typeof OrgNotificationConfigSchema>;

// ═══════════════════════════════════════════════════════════════════════════
// Default Configuration
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Default notification configuration for new organizations
 */
export const DEFAULT_ORG_NOTIFICATION_CONFIG: OrgNotificationConfig = {
	eventRules: [],
	defaultReminderMinutes: "15",
};

/**
 * Create input schema for updating notification config
 */
export const UpdateOrgNotificationConfigInputSchema = OrgNotificationConfigSchema.partial();

export type UpdateOrgNotificationConfigInput = z.infer<
	typeof UpdateOrgNotificationConfigInputSchema
>;
