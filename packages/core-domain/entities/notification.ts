import { z } from "zod";
import {
	DeliveryStatusSchema,
	NotificationChannelSchema,
	NotificationEventTypeSchema,
} from "./notification-types";

/**
 * Notification Document
 *
 * Represents a single notification sent to a user.
 * Stored in the notifications collection with TTL for auto-cleanup.
 */

// ═══════════════════════════════════════════════════════════════════════════
// Delivery Attempt
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Record of a single delivery attempt.
 * Used for debugging and retry logic.
 */
export const DeliveryAttemptSchema = z.object({
	/** When the attempt was made */
	attemptedAt: z.coerce.date(),

	/** The channel used for this attempt */
	channel: NotificationChannelSchema,

	/** Whether the attempt succeeded */
	success: z.boolean(),

	/** Error message if failed */
	error: z.string().optional(),

	/** External message ID (e.g., Resend email ID) */
	externalId: z.string().optional(),
});

export type DeliveryAttempt = z.infer<typeof DeliveryAttemptSchema>;

// ═══════════════════════════════════════════════════════════════════════════
// Notification Document
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Full notification document schema.
 */
export const NotificationSchema = z.object({
	/** MongoDB document ID */
	_id: z.string(),

	/** User ID receiving the notification */
	userId: z.string(),

	/** User's email at the time of notification (for email channel) */
	userEmail: z.string().email(),

	/** User's display name at the time of notification */
	userName: z.string().optional(),

	/** Type of event that triggered the notification */
	eventType: NotificationEventTypeSchema,

	/** Primary channel used for delivery */
	channel: NotificationChannelSchema,

	/** Current delivery status */
	status: DeliveryStatusSchema,

	/** Email subject (for email channel) */
	subject: z.string().optional(),

	/** Plain text content preview */
	textPreview: z.string().max(500).optional(),

	/** Reference to the related entity (e.g., reservation ID) */
	referenceId: z.string().optional(),

	/** Reference entity type */
	referenceType: z.enum(["reservation", "user", "space"]).optional(),

	/** Additional context data for the notification template */
	context: z.record(z.unknown()).optional(),

	/** When the notification should be sent (for scheduled notifications like reminders) */
	scheduledFor: z.coerce.date().optional(),

	/** History of delivery attempts */
	attempts: z.array(DeliveryAttemptSchema).default([]),

	/** When the notification was read by the user (in_app channel) */
	readAt: z.coerce.date().optional(),

	/** When the notification was dismissed by the user (in_app channel) */
	dismissedAt: z.coerce.date().optional(),

	/** Timestamps */
	createdAt: z.coerce.date(),
	updatedAt: z.coerce.date().optional(),
	sentAt: z.coerce.date().optional(),
});

export type Notification = z.infer<typeof NotificationSchema>;

// ═══════════════════════════════════════════════════════════════════════════
// Create Input
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Input for creating a new notification
 */
export const CreateNotificationInputSchema = z.object({
	userId: z.string(),
	userEmail: z.string().email(),
	userName: z.string().optional(),
	eventType: NotificationEventTypeSchema,
	channel: NotificationChannelSchema,
	subject: z.string().optional(),
	textPreview: z.string().max(500).optional(),
	referenceId: z.string().optional(),
	referenceType: z.enum(["reservation", "user", "space"]).optional(),
	context: z.record(z.unknown()).optional(),
	scheduledFor: z.coerce.date().optional(),
});

export type CreateNotificationInput = z.infer<typeof CreateNotificationInputSchema>;

// ═══════════════════════════════════════════════════════════════════════════
// Notification Context Types (for specific event types)
// ═══════════════════════════════════════════════════════════════════════════

/**
 * Context for reservation-related notifications
 */
export interface ReservationNotificationContext {
	reservationId: string;
	spaceName: string;
	spaceLabel?: string;
	spaceTypeName?: string; // e.g., "Desk", "Meeting Room"
	spaceId?: string; // Space _id (for map highlight)
	floorId?: string; // Floor place _id (for map navigation)
	floorName: string;
	buildingName: string;
	date: string; // ISO date
	startTime: string; // 12-hour format with AM/PM (e.g., "10:30AM")
	endTime: string; // 12-hour format with AM/PM (e.g., "12:30PM")
	isAllDay?: boolean;
	checkInRequired?: boolean;
	viewUrl?: string;
	checkInUrl?: string;
	cancelUrl?: string;
	timezone?: string; // IANA timezone (e.g., "America/New_York")
}

/**
 * Context for check-in reminder notifications
 */
export interface CheckInReminderContext extends ReservationNotificationContext {
	minutesUntilStart: number;
}

/**
 * Context for cancellation notifications
 */
export interface CancellationNotificationContext extends ReservationNotificationContext {
	cancelledBy?: string;
	cancellationReason?: string;
}
