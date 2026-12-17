import type { NotificationEventType } from "@/lib/api";

/**
 * Shared notification event definitions.
 *
 * `userDescription`  — shown in the user-facing profile preferences
 * `adminDescription` — shown in the admin org-level settings page
 */
export const NOTIFICATION_EVENTS: Array<{
	type: NotificationEventType;
	label: string;
	userDescription: string;
	adminDescription: string;
}> = [
	{
		type: "reservation_confirmed",
		label: "Reservation Confirmed",
		userDescription: "When your reservation is successfully booked",
		adminDescription: "When a reservation is successfully booked",
	},
	{
		type: "reservation_cancelled",
		label: "Reservation Cancelled",
		userDescription: "When a reservation is cancelled",
		adminDescription: "When a reservation is cancelled",
	},
	{
		type: "reservation_updated",
		label: "Reservation Updated",
		userDescription: "When a reservation is modified",
		adminDescription: "When a reservation is modified",
	},
	{
		type: "check_in_reminder",
		label: "Check-in Reminder",
		userDescription: "Reminder before your reservation starts",
		adminDescription: "Reminder before reservations start",
	},
];
