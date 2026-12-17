import type {
	NotificationEventType,
	OrgNotificationConfig,
	UserNotificationPreferences,
} from "@app/core-domain";
import type { Env } from "../env";
import type { Channel } from "../repos/notifications";

export type NotifyEvent =
	| "reservation_confirmed"
	| "reservation_cancelled"
	| "reservation_updated"
	| "reservation_reassigned"
	| "reservation_released"
	| "check_in_reminder"
	| "check_in_success"
	| "space_deleted";

// A release is a cancellation for no check-in, so it follows the same switch.
const PREFERENCE_KEY: Record<NotifyEvent, NotificationEventType> = {
	reservation_confirmed: "reservation_confirmed",
	reservation_cancelled: "reservation_cancelled",
	reservation_updated: "reservation_updated",
	reservation_reassigned: "reservation_reassigned",
	reservation_released: "reservation_cancelled",
	check_in_reminder: "check_in_reminder",
	check_in_success: "check_in_success",
	space_deleted: "space_deleted",
};

const EMAIL_EVENTS: ReadonlySet<NotifyEvent> = new Set([
	"reservation_confirmed",
	"reservation_cancelled",
	"reservation_updated",
	"reservation_released",
	"check_in_reminder",
]);

const DEFAULT_REMINDER_MINUTES = 15;

/** Channels this install can deliver on. In-app always works. */
export function configuredChannels(env: Env): Channel[] {
	const channels: Channel[] = ["in_app"];
	if (env.RESEND_API_KEY) channels.push("email");
	if (env.SLACK_BOT_TOKEN) channels.push("slack");
	return channels;
}

/**
 * Channels offered for an event before the user's own choice: every channel
 * this install can deliver on, without email for events that have no email.
 */
export function allowedChannels(
	event: NotifyEvent | NotificationEventType,
	configured: readonly Channel[],
): Channel[] {
	return configured.filter((c) => c !== "email" || EMAIL_EVENTS.has(event as NotifyEvent));
}

/**
 * Where one person gets one event. The user's opt-out wins, then the org's
 * switch for the event, then the user's. The user's channel choice narrows
 * the offered channels; a choice that leaves nothing falls back to all of them.
 */
export function resolveChannels(
	event: NotifyEvent,
	orgConfig: OrgNotificationConfig | null | undefined,
	prefs: UserNotificationPreferences | null | undefined,
	configured: readonly Channel[],
): Channel[] {
	if (prefs?.globalOptOut) return [];
	const key = PREFERENCE_KEY[event];
	const rule = orgConfig?.eventRules?.find((r) => r.eventType === key);
	const own = prefs?.eventPreferences?.find((p) => p.eventType === key);
	if (rule?.enabled === false || own?.enabled === false) return [];

	const allowed = allowedChannels(event, configured);
	const chosen = own?.channels?.length
		? allowed.filter((c) => (own.channels as string[]).includes(c))
		: allowed;
	return chosen.length > 0 ? chosen : allowed;
}

export function getReminderMinutes(
	orgConfig: OrgNotificationConfig | null | undefined,
	prefs: UserNotificationPreferences | null | undefined,
): number {
	const value = prefs?.reminderMinutes ?? orgConfig?.defaultReminderMinutes;
	return value ? Number.parseInt(value, 10) : DEFAULT_REMINDER_MINUTES;
}
