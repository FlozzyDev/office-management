import { describe, expect, it } from "vitest";
import {
	CreateNotificationInputSchema,
	DeliveryAttemptSchema,
	NotificationSchema,
} from "../entities/notification";
import {
	DeliveryStatusSchema,
	NotificationChannelSchema,
	NotificationEventTypeSchema,
	PHASE_1_EVENT_TYPES,
	ReminderMinutesSchema,
} from "../entities/notification-types";
import {
	DEFAULT_ORG_NOTIFICATION_CONFIG,
	OrgEventRuleSchema,
	OrgNotificationConfigSchema,
} from "../entities/org-notification-config";
import {
	UserEventPreferenceSchema,
	UserNotificationPreferencesSchema,
} from "../entities/user-notification-preferences";

describe("Notification Types", () => {
	describe("NotificationEventTypeSchema", () => {
		it("should validate Phase 1 event types", () => {
			const validTypes = [
				"reservation_confirmed",
				"reservation_cancelled",
				"reservation_updated",
				"check_in_reminder",
			];

			for (const type of validTypes) {
				expect(() => NotificationEventTypeSchema.parse(type)).not.toThrow();
			}
		});

		it("should validate all defined event types", () => {
			const allTypes = [
				"reservation_confirmed",
				"reservation_cancelled",
				"reservation_updated",
				"reservation_reassigned",
				"check_in_reminder",
				"check_in_success",
				"auto_release_warning",
				"user_invited",
				"role_changed",
			];

			for (const type of allTypes) {
				const result = NotificationEventTypeSchema.parse(type);
				expect(result).toBe(type);
			}
		});

		it("should reject invalid event types", () => {
			expect(() => NotificationEventTypeSchema.parse("invalid_event")).toThrow();
			expect(() => NotificationEventTypeSchema.parse("")).toThrow();
			expect(() => NotificationEventTypeSchema.parse(123)).toThrow();
		});
	});

	describe("NotificationChannelSchema", () => {
		it("should validate all channel types", () => {
			const channels = ["email", "push", "in_app", "slack"];

			for (const channel of channels) {
				const result = NotificationChannelSchema.parse(channel);
				expect(result).toBe(channel);
			}
		});

		it("should reject invalid channels", () => {
			expect(() => NotificationChannelSchema.parse("sms")).toThrow();
			expect(() => NotificationChannelSchema.parse("webhook")).toThrow();
		});
	});

	describe("DeliveryStatusSchema", () => {
		it("should validate all status types", () => {
			const statuses = ["pending", "sending", "sent", "failed", "bounced"];

			for (const status of statuses) {
				const result = DeliveryStatusSchema.parse(status);
				expect(result).toBe(status);
			}
		});
	});

	describe("ReminderMinutesSchema", () => {
		it("should validate allowed reminder intervals", () => {
			const intervals = ["5", "10", "15", "30", "60"];

			for (const interval of intervals) {
				const result = ReminderMinutesSchema.parse(interval);
				expect(result).toBe(interval);
			}
		});

		it("should reject invalid intervals", () => {
			expect(() => ReminderMinutesSchema.parse("20")).toThrow();
			expect(() => ReminderMinutesSchema.parse("0")).toThrow();
			expect(() => ReminderMinutesSchema.parse(15)).toThrow(); // Must be string
		});
	});

	describe("PHASE_1_EVENT_TYPES", () => {
		it("should include the expected Phase 1 events", () => {
			expect(PHASE_1_EVENT_TYPES).toContain("reservation_confirmed");
			expect(PHASE_1_EVENT_TYPES).toContain("reservation_cancelled");
			expect(PHASE_1_EVENT_TYPES).toContain("reservation_updated");
			expect(PHASE_1_EVENT_TYPES).toContain("check_in_reminder");
		});

		it("should have exactly 4 Phase 1 events", () => {
			expect(PHASE_1_EVENT_TYPES).toHaveLength(4);
		});
	});
});

describe("Organization Notification Config", () => {
	describe("OrgEventRuleSchema", () => {
		it("should validate a complete event rule", () => {
			const rule = {
				eventType: "reservation_confirmed",
				enabled: true,
				channels: ["email"],
			};

			const result = OrgEventRuleSchema.parse(rule);
			expect(result.eventType).toBe("reservation_confirmed");
			expect(result.enabled).toBe(true);
			expect(result.channels).toEqual(["email"]);
		});

		it("should apply defaults for enabled and channels", () => {
			const rule = {
				eventType: "reservation_cancelled",
			};

			const result = OrgEventRuleSchema.parse(rule);
			expect(result.enabled).toBe(true);
			expect(result.channels).toEqual(["email"]);
		});

		it("should validate multiple channels", () => {
			const rule = {
				eventType: "check_in_reminder",
				enabled: true,
				channels: ["email", "push", "in_app"],
			};

			const result = OrgEventRuleSchema.parse(rule);
			expect(result.channels).toHaveLength(3);
		});
	});

	describe("OrgNotificationConfigSchema", () => {
		it("should validate complete config", () => {
			const config = {
				eventRules: [
					{
						eventType: "reservation_confirmed",
						enabled: true,
						channels: ["email"],
					},
				],
				defaultReminderMinutes: "15",
			};

			const result = OrgNotificationConfigSchema.parse(config);
			expect(result.eventRules).toHaveLength(1);
			expect(result.defaultReminderMinutes).toBe("15");
		});

		it("should apply defaults for empty config", () => {
			const config = {};

			const result = OrgNotificationConfigSchema.parse(config);
			expect(result.eventRules).toEqual([]);
			expect(result.defaultReminderMinutes).toBe("15");
		});
	});

	describe("DEFAULT_ORG_NOTIFICATION_CONFIG", () => {
		it("should have expected default values", () => {
			expect(DEFAULT_ORG_NOTIFICATION_CONFIG.eventRules).toEqual([]);
			expect(DEFAULT_ORG_NOTIFICATION_CONFIG.defaultReminderMinutes).toBe("15");
		});
	});
});

describe("User Notification Preferences", () => {
	describe("UserEventPreferenceSchema", () => {
		it("should validate a user event preference", () => {
			const pref = {
				eventType: "reservation_confirmed",
				enabled: false,
				channels: ["push"],
			};

			const result = UserEventPreferenceSchema.parse(pref);
			expect(result.eventType).toBe("reservation_confirmed");
			expect(result.enabled).toBe(false);
			expect(result.channels).toEqual(["push"]);
		});

		it("should allow channels to be optional", () => {
			const pref = {
				eventType: "check_in_reminder",
				enabled: true,
			};

			const result = UserEventPreferenceSchema.parse(pref);
			expect(result.channels).toBeUndefined();
		});
	});

	describe("UserNotificationPreferencesSchema", () => {
		it("should validate complete preferences", () => {
			const prefs = {
				eventPreferences: [{ eventType: "reservation_confirmed", enabled: true }],
				reminderMinutes: "30",
				globalOptOut: false,
			};

			const result = UserNotificationPreferencesSchema.parse(prefs);
			expect(result.eventPreferences).toHaveLength(1);
			expect(result.reminderMinutes).toBe("30");
			expect(result.globalOptOut).toBe(false);
		});

		it("should apply default for globalOptOut", () => {
			const prefs = {
				eventPreferences: [],
			};

			const result = UserNotificationPreferencesSchema.parse(prefs);
			expect(result.globalOptOut).toBe(false);
		});
	});
});

describe("Notification Document", () => {
	describe("DeliveryAttemptSchema", () => {
		it("should validate a successful delivery attempt", () => {
			const attempt = {
				attemptedAt: new Date(),
				channel: "email",
				success: true,
				externalId: "resend-123",
			};

			const result = DeliveryAttemptSchema.parse(attempt);
			expect(result.success).toBe(true);
			expect(result.externalId).toBe("resend-123");
		});

		it("should validate a failed delivery attempt", () => {
			const attempt = {
				attemptedAt: new Date(),
				channel: "email",
				success: false,
				error: "SMTP connection failed",
			};

			const result = DeliveryAttemptSchema.parse(attempt);
			expect(result.success).toBe(false);
			expect(result.error).toBe("SMTP connection failed");
		});
	});

	describe("CreateNotificationInputSchema", () => {
		it("should validate minimal input", () => {
			const input = {
				userId: "user-123",
				userEmail: "user@example.com",
				eventType: "reservation_confirmed",
				channel: "email",
			};

			const result = CreateNotificationInputSchema.parse(input);
			expect(result.userId).toBe("user-123");
			expect(result.eventType).toBe("reservation_confirmed");
		});

		it("should validate complete input", () => {
			const input = {
				userId: "user-123",
				userEmail: "user@example.com",
				userName: "John Doe",
				eventType: "reservation_confirmed",
				channel: "email",
				subject: "Your reservation is confirmed",
				textPreview: "Space ABC on Jan 1",
				referenceId: "res-456",
				referenceType: "reservation",
				context: { spaceName: "Desk 1" },
				scheduledFor: new Date(),
			};

			const result = CreateNotificationInputSchema.parse(input);
			expect(result.userName).toBe("John Doe");
			expect(result.referenceType).toBe("reservation");
		});

		it("should reject invalid email", () => {
			const input = {
				userId: "user-123",
				userEmail: "not-an-email",
				eventType: "reservation_confirmed",
				channel: "email",
			};

			expect(() => CreateNotificationInputSchema.parse(input)).toThrow();
		});
	});

	describe("NotificationSchema", () => {
		it("should validate a complete notification document", () => {
			const notification = {
				_id: "notif-123",
				userId: "user-123",
				userEmail: "user@example.com",
				userName: "John Doe",
				eventType: "reservation_confirmed",
				channel: "email",
				status: "sent",
				subject: "Confirmed: Desk 1 on Jan 1",
				textPreview: "Your reservation has been confirmed",
				referenceId: "res-456",
				referenceType: "reservation",
				context: { spaceName: "Desk 1" },
				attempts: [
					{
						attemptedAt: new Date(),
						channel: "email",
						success: true,
						externalId: "resend-789",
					},
				],
				createdAt: new Date(),
				sentAt: new Date(),
			};

			const result = NotificationSchema.parse(notification);
			expect(result._id).toBe("notif-123");
			expect(result.status).toBe("sent");
			expect(result.attempts).toHaveLength(1);
		});
	});
});
