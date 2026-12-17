import { z } from "zod";

/**
 * Notification Types
 *
 * Core enums and types for the notification system.
 */

// ═══════════════════════════════════════════════════════════════════════════
// Notification Channel
// ═══════════════════════════════════════════════════════════════════════════

export const NotificationChannelSchema = z.enum(["email", "in_app", "push", "slack"]);
export type NotificationChannel = z.infer<typeof NotificationChannelSchema>;

// ═══════════════════════════════════════════════════════════════════════════
// Notification Event Types
// ═══════════════════════════════════════════════════════════════════════════

/**
 * All notification event types supported by the system.
 * Organized by domain area.
 */
export const NotificationEventTypeSchema = z.enum([
	// Reservation events
	"reservation_confirmed",
	"reservation_cancelled",
	"reservation_updated",
	"reservation_reassigned",

	// Check-in events
	"check_in_reminder",
	"check_in_success",
	"auto_release_warning",

	// Space events
	"space_deleted",

	// Admin events (future)
	"user_invited",
	"role_changed",
]);

export type NotificationEventType = z.infer<typeof NotificationEventTypeSchema>;

/**
 * Human-readable labels for notification event types
 */
export const NOTIFICATION_EVENT_LABELS: Record<NotificationEventType, string> = {
	reservation_confirmed: "Reservation Confirmed",
	reservation_cancelled: "Reservation Cancelled",
	reservation_updated: "Reservation Updated",
	reservation_reassigned: "Reservation Reassigned",
	check_in_reminder: "Check-in Reminder",
	check_in_success: "Check-in Successful",
	auto_release_warning: "Auto-Release Warning",
	space_deleted: "Space Deleted",
	user_invited: "User Invited",
	role_changed: "Role Changed",
};

/**
 * Default descriptions for notification events
 */
export const NOTIFICATION_EVENT_DESCRIPTIONS: Record<NotificationEventType, string> = {
	reservation_confirmed: "Receive a notification when your reservation is confirmed",
	reservation_cancelled: "Receive a notification when your reservation is cancelled",
	reservation_updated: "Receive a notification when your reservation details are updated",
	reservation_reassigned: "Receive a notification when you are assigned to a different reservation",
	check_in_reminder: "Receive a reminder before your reservation starts",
	check_in_success: "Receive a confirmation when you successfully check in to a space",
	auto_release_warning: "Receive a warning before your reservation is automatically released",
	space_deleted: "Receive a notification when a space you had reservations for is removed",
	user_invited: "Receive a notification when you are invited to an organization",
	role_changed: "Receive a notification when your role permissions change",
};

// ═══════════════════════════════════════════════════════════════════════════
// Delivery Status
// ═══════════════════════════════════════════════════════════════════════════

export const DeliveryStatusSchema = z.enum([
	"pending", // Created, waiting to be sent
	"scheduled", // Scheduled for future delivery (e.g., reminders)
	"sending", // Currently being processed
	"sent", // Successfully sent
	"delivered", // Confirmed delivery (when supported by channel)
	"failed", // Delivery failed
	"bounced", // Email bounced
	"suppressed", // User opted out or rate limited
]);

export type DeliveryStatus = z.infer<typeof DeliveryStatusSchema>;

// ═══════════════════════════════════════════════════════════════════════════
// Reminder Timing Options
// ═══════════════════════════════════════════════════════════════════════════

export const ReminderMinutesSchema = z.enum(["5", "10", "15", "30", "60"]);
export type ReminderMinutes = z.infer<typeof ReminderMinutesSchema>;

export const REMINDER_MINUTES_OPTIONS: Array<{
	value: ReminderMinutes;
	label: string;
}> = [
	{ value: "5", label: "5 minutes before" },
	{ value: "10", label: "10 minutes before" },
	{ value: "15", label: "15 minutes before" },
	{ value: "30", label: "30 minutes before" },
	{ value: "60", label: "1 hour before" },
];

// ═══════════════════════════════════════════════════════════════════════════
// Phase 1 Event Types (subset enabled for initial release)
// ═══════════════════════════════════════════════════════════════════════════

export const PHASE_1_EVENT_TYPES: NotificationEventType[] = [
	"reservation_confirmed",
	"reservation_cancelled",
	"reservation_updated",
	"check_in_reminder",
];

/**
 * Check if an event type is enabled in Phase 1
 */
export function isPhase1EventType(eventType: NotificationEventType): boolean {
	return PHASE_1_EVENT_TYPES.includes(eventType);
}
