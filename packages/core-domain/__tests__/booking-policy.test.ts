import { describe, expect, it } from "vitest";
import {
	BOOKING_POLICY_DEFAULTS,
	type BookingPolicyFields,
	BookingPolicyFieldsSchema,
	mergeBookingPolicies,
} from "../entities/booking-policy";

describe("Booking Policy", () => {
	describe("BookingPolicyFieldsSchema", () => {
		it("should validate a complete booking policy", () => {
			const policy = {
				allowed_booking_modes: "both" as const,
				min_duration_minutes: 15,
				max_duration_minutes: 120,
				booking_window_enabled: true,
				booking_window_days: 30,
				check_in_required: true,
				check_in_window_minutes: 30,
				auto_release_enabled: true,
				auto_release_minutes: 15,
			};

			const result = BookingPolicyFieldsSchema.parse(policy);
			expect(result.allowed_booking_modes).toBe("both");
			expect(result.min_duration_minutes).toBe(15);
			expect(result.check_in_required).toBe(true);
			expect(result.auto_release_enabled).toBe(true);
		});

		it("should apply default for allowed_booking_modes", () => {
			const policy = {};
			const result = BookingPolicyFieldsSchema.parse(policy);
			expect(result.allowed_booking_modes).toBe("both");
		});

		it("should validate all booking modes", () => {
			expect(
				BookingPolicyFieldsSchema.parse({
					allowed_booking_modes: "all_day_only",
				}).allowed_booking_modes,
			).toBe("all_day_only");
			expect(
				BookingPolicyFieldsSchema.parse({ allowed_booking_modes: "timed_only" })
					.allowed_booking_modes,
			).toBe("timed_only");
			expect(
				BookingPolicyFieldsSchema.parse({ allowed_booking_modes: "both" }).allowed_booking_modes,
			).toBe("both");
		});

		it("should reject invalid booking mode", () => {
			expect(() => BookingPolicyFieldsSchema.parse({ allowed_booking_modes: "invalid" })).toThrow();
		});

		it("should reject negative duration minutes", () => {
			expect(() => BookingPolicyFieldsSchema.parse({ min_duration_minutes: -15 })).toThrow();
			expect(() => BookingPolicyFieldsSchema.parse({ max_duration_minutes: 0 })).toThrow();
		});

		it("should reject removed fields via strict shape expectations", () => {
			// Deleted fields (approval + per-user caps) must not resurface in
			// the schema — caps are user booking allowances now.
			const shapeKeys = Object.keys(BookingPolicyFieldsSchema.shape);
			expect(shapeKeys).not.toContain("requires_approval");
			expect(shapeKeys).not.toContain("max_reservations_per_day");
			expect(shapeKeys).not.toContain("max_hours_per_day");
		});
	});

	describe("BOOKING_POLICY_DEFAULTS", () => {
		it("should have permissive defaults", () => {
			expect(BOOKING_POLICY_DEFAULTS.allowed_booking_modes).toBe("both");
			expect(BOOKING_POLICY_DEFAULTS.booking_window_enabled).toBe(false);
			expect(BOOKING_POLICY_DEFAULTS.booking_window_days).toBe(14);
			expect(BOOKING_POLICY_DEFAULTS.check_in_required).toBe(false);
			expect(BOOKING_POLICY_DEFAULTS.auto_release_enabled).toBe(false);
		});

		it("should be a complete Required<BookingPolicyFields> type", () => {
			const allKeys: (keyof BookingPolicyFields)[] = [
				"allowed_booking_modes",
				"min_duration_minutes",
				"max_duration_minutes",
				"booking_window_enabled",
				"booking_window_days",
				"check_in_required",
				"check_in_window_minutes",
				"auto_release_enabled",
				"auto_release_minutes",
			];

			for (const key of allKeys) {
				expect(BOOKING_POLICY_DEFAULTS[key]).toBeDefined();
			}
		});
	});

	describe("mergeBookingPolicies", () => {
		it("should return defaults when no policies provided", () => {
			const result = mergeBookingPolicies();
			expect(result).toEqual(BOOKING_POLICY_DEFAULTS);
		});

		it("should return defaults when only undefined policies provided", () => {
			const result = mergeBookingPolicies(undefined, undefined);
			expect(result).toEqual(BOOKING_POLICY_DEFAULTS);
		});

		it("should merge single policy with defaults", () => {
			const spaceTypePolicy: Partial<BookingPolicyFields> = {
				allowed_booking_modes: "all_day_only",
				check_in_required: true,
			};

			const result = mergeBookingPolicies(spaceTypePolicy);

			expect(result.allowed_booking_modes).toBe("all_day_only");
			expect(result.check_in_required).toBe(true);
			// Defaults should fill in the rest
			expect(result.booking_window_days).toBe(BOOKING_POLICY_DEFAULTS.booking_window_days);
		});

		it("should merge policies in order (later overrides earlier)", () => {
			// SpaceType base → Building per-type policy → Space custom policy
			const spaceTypePolicy: Partial<BookingPolicyFields> = {
				allowed_booking_modes: "timed_only",
				min_duration_minutes: 15,
				max_duration_minutes: 120,
			};

			const buildingPolicy: Partial<BookingPolicyFields> = {
				max_duration_minutes: 60, // Override SpaceType
			};

			const spaceCustomPolicy: Partial<BookingPolicyFields> = {
				max_duration_minutes: 90, // Override Building
				check_in_required: true,
			};

			const result = mergeBookingPolicies(spaceTypePolicy, buildingPolicy, spaceCustomPolicy);

			expect(result.allowed_booking_modes).toBe("timed_only"); // From SpaceType
			expect(result.min_duration_minutes).toBe(15); // From SpaceType
			expect(result.max_duration_minutes).toBe(90); // From Space (overrode Building)
			expect(result.check_in_required).toBe(true); // From Space
		});

		it("should skip undefined policies in chain", () => {
			const spaceTypePolicy: Partial<BookingPolicyFields> = {
				allowed_booking_modes: "all_day_only",
			};

			const spacePolicy: Partial<BookingPolicyFields> = {
				check_in_required: true,
			};

			// Simulate the building having no policy for this type
			const result = mergeBookingPolicies(spaceTypePolicy, undefined, spacePolicy);

			expect(result.allowed_booking_modes).toBe("all_day_only");
			expect(result.check_in_required).toBe(true);
		});

		it("should not override with undefined values", () => {
			const first: Partial<BookingPolicyFields> = {
				allowed_booking_modes: "timed_only",
				min_duration_minutes: 30,
			};

			const second: Partial<BookingPolicyFields> = {
				min_duration_minutes: undefined, // Should NOT override
				max_duration_minutes: 60,
			};

			const result = mergeBookingPolicies(first, second);

			expect(result.min_duration_minutes).toBe(30); // Kept from first
			expect(result.max_duration_minutes).toBe(60); // From second
		});

		it("should handle a check-in-required building policy scenario", () => {
			const meetingRoomPolicy: Partial<BookingPolicyFields> = {
				allowed_booking_modes: "timed_only",
				min_duration_minutes: 15,
				max_duration_minutes: 120,
			};

			const buildingPolicy: Partial<BookingPolicyFields> = {
				check_in_required: true,
				check_in_window_minutes: 15,
				auto_release_enabled: true,
				auto_release_minutes: 15,
			};

			const result = mergeBookingPolicies(meetingRoomPolicy, buildingPolicy);

			expect(result.allowed_booking_modes).toBe("timed_only");
			expect(result.check_in_required).toBe(true);
			expect(result.check_in_window_minutes).toBe(15);
			expect(result.auto_release_enabled).toBe(true);
		});

		it("should handle a per-space custom policy relaxing the building", () => {
			const deskBase: Partial<BookingPolicyFields> = {
				allowed_booking_modes: "all_day_only",
			};

			const buildingPolicy: Partial<BookingPolicyFields> = {
				check_in_required: true,
				check_in_window_minutes: 60,
			};

			const spaceCustom: Partial<BookingPolicyFields> = {
				check_in_required: false, // This specific desk skips check-in
			};

			const result = mergeBookingPolicies(deskBase, buildingPolicy, spaceCustom);

			expect(result.allowed_booking_modes).toBe("all_day_only");
			expect(result.check_in_required).toBe(false); // Space custom wins
		});
	});
});
