import { describe, expect, it } from "vitest";
import {
	AttendeeSchema,
	CancellationReasonSchema,
	CancellationSchema,
	CheckInStatusSchema,
	ConferenceDataSchema,
	CreateReservationInputSchema,
	OrganizerSchema,
	ReservationSchema,
	ReservationStatusSchema,
	ReservationSummarySchema,
} from "../entities/reservation";

// Test ObjectIds
const mongoId = {
	reservation1: "507f1f77bcf86cd799439001",
	space1: "507f1f77bcf86cd799439002",
	spaceType1: "507f1f77bcf86cd799439003",
	user1: "507f1f77bcf86cd799439004",
	user2: "507f1f77bcf86cd799439005",
};

describe("Reservation Schemas", () => {
	describe("OrganizerSchema", () => {
		it("should validate a complete organizer", () => {
			const organizer = {
				user_id: mongoId.user1,
				email: "john.doe@example.com",
				display_name: "John Doe",
			};

			const result = OrganizerSchema.parse(organizer);
			expect(result.user_id).toBe(mongoId.user1);
			expect(result.email).toBe("john.doe@example.com");
			expect(result.display_name).toBe("John Doe");
		});

		it("should allow optional display_name", () => {
			const organizer = {
				user_id: mongoId.user1,
				email: "john.doe@example.com",
			};

			const result = OrganizerSchema.parse(organizer);
			expect(result.display_name).toBeUndefined();
		});

		it("should reject invalid email", () => {
			expect(() =>
				OrganizerSchema.parse({
					user_id: mongoId.user1,
					email: "not-an-email",
				}),
			).toThrow();
		});
	});

	describe("AttendeeSchema", () => {
		it("should validate an internal attendee", () => {
			const attendee = {
				user_id: mongoId.user2,
				email: "jane.doe@example.com",
				display_name: "Jane Doe",
				response_status: "accepted" as const,
				optional: false,
			};

			const result = AttendeeSchema.parse(attendee);
			expect(result.user_id).toBe(mongoId.user2);
			expect(result.response_status).toBe("accepted");
		});

		it("should validate an external attendee (no user_id)", () => {
			const attendee = {
				email: "external@partner.com",
				display_name: "External Person",
				response_status: "needs_action" as const,
			};

			const result = AttendeeSchema.parse(attendee);
			expect(result.user_id).toBeUndefined();
			expect(result.email).toBe("external@partner.com");
		});

		it("should validate all response statuses", () => {
			const statuses = ["needs_action", "declined", "tentative", "accepted"] as const;

			for (const status of statuses) {
				const result = AttendeeSchema.parse({
					email: "test@example.com",
					response_status: status,
				});
				expect(result.response_status).toBe(status);
			}
		});
	});

	describe("ConferenceDataSchema", () => {
		it("should validate conference data", () => {
			const conference = {
				provider: "google_meet" as const,
				uri: "https://meet.google.com/abc-defg-hij",
				notes: "Passcode: 12345",
			};

			const result = ConferenceDataSchema.parse(conference);
			expect(result.provider).toBe("google_meet");
			expect(result.uri).toBe("https://meet.google.com/abc-defg-hij");
			expect(result.notes).toBe("Passcode: 12345");
		});

		it("should validate all providers", () => {
			const providers = ["google_meet", "zoom", "teams", "webex", "other"] as const;

			for (const provider of providers) {
				const result = ConferenceDataSchema.parse({
					provider,
					uri: "https://example.com/meeting",
				});
				expect(result.provider).toBe(provider);
			}
		});

		it("should reject invalid URL", () => {
			expect(() =>
				ConferenceDataSchema.parse({
					provider: "zoom",
					uri: "not-a-url",
				}),
			).toThrow();
		});
	});

	describe("Enum Schemas", () => {
		it("should validate reservation statuses", () => {
			expect(ReservationStatusSchema.parse("confirmed")).toBe("confirmed");
			expect(ReservationStatusSchema.parse("tentative")).toBe("tentative");
			expect(ReservationStatusSchema.parse("cancelled")).toBe("cancelled");
			expect(() => ReservationStatusSchema.parse("approved")).toThrow();
		});

		it("should validate check-in statuses", () => {
			const statuses = [
				"not_required",
				"pending",
				"checked_in",
				"checked_out",
				"no_show",
				"auto_released",
			];

			for (const status of statuses) {
				expect(CheckInStatusSchema.parse(status)).toBe(status);
			}
			expect(() => CheckInStatusSchema.parse("invalid")).toThrow();
		});
	});

	describe("ReservationSchema", () => {
		const validReservation = {
			_id: mongoId.reservation1,
			ical_uid: "abc123@office",
			space_id: mongoId.space1,
			space_type_id: mongoId.spaceType1,
			place_id: "507f1f77bcf86cd799439006",
			created_by: mongoId.user1,
			title: "My Desk Reservation",
			is_all_day: true,
			date: "2026-01-15",
			status: "confirmed" as const,
			organizer: {
				user_id: mongoId.user1,
				email: "john.doe@example.com",
				display_name: "John Doe",
			},
			check_in_required: true,
			check_in_status: "pending" as const,
			source: "app" as const,
			sequence: 0,
			created_at: new Date(),
			updated_at: new Date(),
		};

		it("should validate a complete all-day reservation", () => {
			const result = ReservationSchema.parse(validReservation);

			expect(result._id).toBe(mongoId.reservation1);
			expect(result.ical_uid).toBe("abc123@office");
			expect(result.is_all_day).toBe(true);
			expect(result.date).toBe("2026-01-15");
			expect(result.start_datetime).toBeUndefined();
			expect(result.end_datetime).toBeUndefined();
			expect(result.status).toBe("confirmed");
			expect(result.check_in_required).toBe(true);
			expect(result.check_in_status).toBe("pending");
		});

		it("should validate a timed meeting room reservation", () => {
			const timedReservation = {
				...validReservation,
				title: "Team Standup",
				is_all_day: false,
				date: "2026-01-15",
				start_datetime: new Date("2026-01-15T09:00:00Z"),
				end_datetime: new Date("2026-01-15T09:30:00Z"),
				attendees: [
					{
						user_id: mongoId.user2,
						email: "jane@example.com",
						response_status: "accepted" as const,
					},
				],
			};

			const result = ReservationSchema.parse(timedReservation);
			expect(result.is_all_day).toBe(false);
			expect(result.date).toBe("2026-01-15");
			expect(result.start_datetime).toEqual(new Date("2026-01-15T09:00:00Z"));
			expect(result.end_datetime).toEqual(new Date("2026-01-15T09:30:00Z"));
			expect(result.attendees).toHaveLength(1);
		});

		it("should validate optional conference data", () => {
			const withConference = {
				...validReservation,
				conference_data: {
					provider: "zoom" as const,
					uri: "https://zoom.us/j/123456",
				},
			};

			const result = ReservationSchema.parse(withConference);
			expect(result.conference_data?.provider).toBe("zoom");
		});

		it("should validate check-in timestamps", () => {
			const checkedIn = {
				...validReservation,
				check_in_status: "checked_in" as const,
				checked_in_at: new Date(),
			};

			const result = ReservationSchema.parse(checkedIn);
			expect(result.check_in_status).toBe("checked_in");
			expect(result.checked_in_at).toBeInstanceOf(Date);
		});

		it("should validate auto_release_at", () => {
			const autoRelease = new Date(Date.now() + 30 * 60 * 1000);
			const withAutoRelease = {
				...validReservation,
				auto_release_at: autoRelease,
			};

			const result = ReservationSchema.parse(withAutoRelease);
			expect(result.auto_release_at).toEqual(autoRelease);
		});

		it("should default show_as to busy", () => {
			const result = ReservationSchema.parse(validReservation);
			expect(result.show_as).toBe("busy");
		});

		it("should default visibility to default", () => {
			const result = ReservationSchema.parse(validReservation);
			expect(result.visibility).toBe("default");
		});

		it("should require title to be non-empty", () => {
			expect(() =>
				ReservationSchema.parse({
					...validReservation,
					title: "",
				}),
			).toThrow();
		});

		it("should validate date format as YYYY-MM-DD", () => {
			const result = ReservationSchema.parse(validReservation);
			expect(result.date).toBe("2026-01-15");
		});

		it("should reject invalid date formats", () => {
			expect(() =>
				ReservationSchema.parse({
					...validReservation,
					date: "01-15-2026",
				}),
			).toThrow();

			expect(() =>
				ReservationSchema.parse({
					...validReservation,
					date: "2026/01/15",
				}),
			).toThrow();

			expect(() =>
				ReservationSchema.parse({
					...validReservation,
					date: "20260115",
				}),
			).toThrow();
		});

		it("should require date field", () => {
			const { date, ...withoutDate } = validReservation;
			expect(() => ReservationSchema.parse(withoutDate)).toThrow();
		});

		it("should require is_all_day field", () => {
			const { is_all_day, ...withoutIsAllDay } = validReservation;
			expect(() => ReservationSchema.parse(withoutIsAllDay)).toThrow();
		});
	});

	describe("CreateReservationInputSchema", () => {
		it("should validate minimal input for all-day booking", () => {
			const input = {
				space_id: mongoId.space1,
				is_all_day: true,
				date: "2026-01-15",
			};

			const result = CreateReservationInputSchema.parse(input);
			expect(result.space_id).toBe(mongoId.space1);
			expect(result.is_all_day).toBe(true);
			expect(result.date).toBe("2026-01-15");
			expect(result.title).toBeUndefined();
			expect(result.start_datetime).toBeUndefined();
			expect(result.end_datetime).toBeUndefined();
		});

		it("should validate timed booking input", () => {
			const input = {
				space_id: mongoId.space1,
				title: "Quick Sync",
				is_all_day: false,
				date: "2026-01-15",
				start_datetime: "2026-01-15T14:00:00Z",
				end_datetime: "2026-01-15T14:30:00Z",
			};

			const result = CreateReservationInputSchema.parse(input);
			expect(result.title).toBe("Quick Sync");
			expect(result.is_all_day).toBe(false);
			expect(result.date).toBe("2026-01-15");
			expect(result.start_datetime).toBe("2026-01-15T14:00:00Z");
			expect(result.end_datetime).toBe("2026-01-15T14:30:00Z");
		});

		it("should accept optional attendees for meeting rooms", () => {
			const input = {
				space_id: mongoId.space1,
				is_all_day: false,
				date: "2026-01-15",
				start_datetime: "2026-01-15T14:00:00Z",
				end_datetime: "2026-01-15T15:00:00Z",
				attendees: [
					{
						email: "team@example.com",
						response_status: "needs_action" as const,
					},
				],
			};

			const result = CreateReservationInputSchema.parse(input);
			expect(result.attendees).toHaveLength(1);
		});

		it("should accept optional show_as and visibility", () => {
			const input = {
				space_id: mongoId.space1,
				is_all_day: true,
				date: "2026-01-15",
				show_as: "working_elsewhere" as const,
				visibility: "private" as const,
			};

			const result = CreateReservationInputSchema.parse(input);
			expect(result.show_as).toBe("working_elsewhere");
			expect(result.visibility).toBe("private");
		});

		it("should reject title that is empty", () => {
			const input = {
				space_id: mongoId.space1,
				title: "",
				is_all_day: true,
				date: "2026-01-15",
			};

			expect(() => CreateReservationInputSchema.parse(input)).toThrow();
		});

		it("should reject invalid date format", () => {
			expect(() =>
				CreateReservationInputSchema.parse({
					space_id: mongoId.space1,
					is_all_day: true,
					date: "01-15-2026",
				}),
			).toThrow();

			expect(() =>
				CreateReservationInputSchema.parse({
					space_id: mongoId.space1,
					is_all_day: true,
					date: "2026/01/15",
				}),
			).toThrow();
		});

		it("should require start_datetime and end_datetime when is_all_day is false", () => {
			// Missing both start_datetime and end_datetime
			expect(() =>
				CreateReservationInputSchema.parse({
					space_id: mongoId.space1,
					is_all_day: false,
					date: "2026-01-15",
				}),
			).toThrow();

			// Missing only end_datetime
			expect(() =>
				CreateReservationInputSchema.parse({
					space_id: mongoId.space1,
					is_all_day: false,
					date: "2026-01-15",
					start_datetime: "2026-01-15T14:00:00Z",
				}),
			).toThrow();

			// Missing only start_datetime
			expect(() =>
				CreateReservationInputSchema.parse({
					space_id: mongoId.space1,
					is_all_day: false,
					date: "2026-01-15",
					end_datetime: "2026-01-15T14:30:00Z",
				}),
			).toThrow();
		});

		it("should not require start_datetime and end_datetime when is_all_day is true", () => {
			const input = {
				space_id: mongoId.space1,
				is_all_day: true,
				date: "2026-01-15",
			};

			const result = CreateReservationInputSchema.parse(input);
			expect(result.is_all_day).toBe(true);
			expect(result.start_datetime).toBeUndefined();
			expect(result.end_datetime).toBeUndefined();
		});
	});

	describe("ReservationSummarySchema", () => {
		it("should validate a reservation summary with all-day fields", () => {
			const summary = {
				_id: mongoId.reservation1,
				space_id: mongoId.space1,
				title: "My Reservation",
				is_all_day: true,
				date: "2026-01-15",
				status: "confirmed" as const,
				organizer: {
					user_id: mongoId.user1,
					email: "john@example.com",
				},
				check_in_status: "pending" as const,
			};

			const result = ReservationSummarySchema.parse(summary);
			expect(result._id).toBe(mongoId.reservation1);
			expect(result.title).toBe("My Reservation");
			expect(result.is_all_day).toBe(true);
			expect(result.date).toBe("2026-01-15");
			expect(result.start_datetime).toBeUndefined();
			expect(result.end_datetime).toBeUndefined();
			expect(result.organizer.user_id).toBe(mongoId.user1);
		});

		it("should validate a timed reservation summary", () => {
			const summary = {
				_id: mongoId.reservation1,
				space_id: mongoId.space1,
				title: "Team Standup",
				is_all_day: false,
				date: "2026-01-15",
				start_datetime: new Date("2026-01-15T09:00:00Z"),
				end_datetime: new Date("2026-01-15T09:30:00Z"),
				status: "confirmed" as const,
				organizer: {
					user_id: mongoId.user1,
					email: "john@example.com",
				},
				check_in_status: "checked_in" as const,
			};

			const result = ReservationSummarySchema.parse(summary);
			expect(result.is_all_day).toBe(false);
			expect(result.date).toBe("2026-01-15");
			expect(result.start_datetime).toEqual(new Date("2026-01-15T09:00:00Z"));
			expect(result.end_datetime).toEqual(new Date("2026-01-15T09:30:00Z"));
		});

		it("should reject invalid date format in summary", () => {
			expect(() =>
				ReservationSummarySchema.parse({
					_id: mongoId.reservation1,
					space_id: mongoId.space1,
					title: "My Reservation",
					is_all_day: true,
					date: "01-15-2026",
					status: "confirmed",
					organizer: {
						user_id: mongoId.user1,
						email: "john@example.com",
					},
					check_in_status: "pending",
				}),
			).toThrow();
		});
	});

	describe("CancellationReasonSchema", () => {
		it("should accept valid cancellation reasons", () => {
			expect(CancellationReasonSchema.parse("manual")).toBe("manual");
			expect(CancellationReasonSchema.parse("admin")).toBe("admin");
			expect(CancellationReasonSchema.parse("failed_check_in")).toBe("failed_check_in");
			expect(CancellationReasonSchema.parse("external_sync")).toBe("external_sync");
			expect(CancellationReasonSchema.parse("space_deleted")).toBe("space_deleted");
			expect(CancellationReasonSchema.parse("place_deleted")).toBe("place_deleted");
			expect(CancellationReasonSchema.parse("user_suspended")).toBe("user_suspended");
			expect(CancellationReasonSchema.parse("user_removed")).toBe("user_removed");
		});

		it("should reject invalid cancellation reasons", () => {
			expect(() => CancellationReasonSchema.parse("unknown")).toThrow();
			expect(() => CancellationReasonSchema.parse("")).toThrow();
			expect(() => CancellationReasonSchema.parse("cancelled")).toThrow();
		});
	});

	describe("CancellationSchema", () => {
		it("should validate a complete cancellation object", () => {
			const cancellation = {
				cancelledAt: new Date("2026-03-01T10:00:00Z"),
				cancelledBy: "507f1f77bcf86cd799439004",
				reason: "manual",
			};
			const result = CancellationSchema.parse(cancellation);
			expect(result.cancelledBy).toBe("507f1f77bcf86cd799439004");
			expect(result.reason).toBe("manual");
			expect(result.cancelledAt).toEqual(new Date("2026-03-01T10:00:00Z"));
		});

		it("should validate system as cancelledBy", () => {
			const cancellation = {
				cancelledAt: new Date(),
				cancelledBy: "system",
				reason: "failed_check_in",
			};
			const result = CancellationSchema.parse(cancellation);
			expect(result.cancelledBy).toBe("system");
		});

		it("should reject missing required fields", () => {
			expect(() => CancellationSchema.parse({ cancelledBy: "user-1", reason: "manual" })).toThrow();
			expect(() =>
				CancellationSchema.parse({
					cancelledAt: new Date(),
					reason: "manual",
				}),
			).toThrow();
			expect(() =>
				CancellationSchema.parse({
					cancelledAt: new Date(),
					cancelledBy: "user-1",
				}),
			).toThrow();
		});

		it("should reject invalid reason in cancellation", () => {
			expect(() =>
				CancellationSchema.parse({
					cancelledAt: new Date(),
					cancelledBy: "user-1",
					reason: "invalid_reason",
				}),
			).toThrow();
		});
	});
});
