import { z } from "zod";

/**
 * Booking Policy Fields Schema
 *
 * Rules for how spaces of a type can be booked — "how does this space
 * behave" only. Per-USER consumption rules (daily caps) deliberately do
 * NOT live here: they are user booking allowances (User.booking_allowances).
 *
 * Resolution: SpaceType.booking_policy (seeded base) → Building
 * .space_type_policies[spaceTypeId] → Space.booking_policy (per-space
 * custom), most specific wins per field. See apps/api policy.service.
 */
export const BookingPolicyFieldsSchema = z.object({
	/** Booking mode: all_day_only (desks), timed_only (meeting rooms), or both */
	allowed_booking_modes: z.enum(["all_day_only", "timed_only", "both"]).default("both"),

	/** Minimum duration in minutes (timed bookings only) */
	min_duration_minutes: z.number().int().positive().optional(),

	/** Maximum duration in minutes (timed bookings only) */
	max_duration_minutes: z.number().int().positive().optional(),

	/** Whether booking window restriction is enabled */
	booking_window_enabled: z.boolean().optional(),

	/** How far ahead users can book (days). 0 = same-day only. Only enforced when booking_window_enabled is true. */
	booking_window_days: z.number().int().nonnegative().max(31).optional(),

	/** Whether check-in is required */
	check_in_required: z.boolean().optional(),

	/** Minutes before start when check-in opens */
	check_in_window_minutes: z.number().int().positive().optional(),

	/** Whether no-shows are auto-released (only meaningful when check_in_required) */
	auto_release_enabled: z.boolean().optional(),

	/** Minutes after start to auto-release if not checked in. Only enforced
	 * when check_in_required AND auto_release_enabled are both true. */
	auto_release_minutes: z.number().int().positive().optional(),
});

export type BookingPolicyFields = z.infer<typeof BookingPolicyFieldsSchema>;

/**
 * Default values when a field is undefined after inheritance merge.
 * These are permissive defaults that allow most operations.
 */
export const BOOKING_POLICY_DEFAULTS: Required<BookingPolicyFields> = {
	allowed_booking_modes: "both",
	min_duration_minutes: 15,
	max_duration_minutes: 480, // 8 hours
	booking_window_enabled: false,
	booking_window_days: 14,
	check_in_required: false,
	check_in_window_minutes: 60,
	auto_release_enabled: false,
	auto_release_minutes: 30,
};

/**
 * Merge booking policies with inheritance.
 * Later sources override earlier ones (field by field).
 *
 * @param policies - Array of partial policies from SpaceType → Building → Space
 * @returns Merged policy with defaults applied for any undefined fields
 */
export function mergeBookingPolicies(
	...policies: (Partial<BookingPolicyFields> | undefined)[]
): Required<BookingPolicyFields> {
	const merged: Partial<BookingPolicyFields> = {};

	for (const policy of policies) {
		if (!policy) continue;
		for (const [key, value] of Object.entries(policy)) {
			if (value !== undefined) {
				(merged as Record<string, unknown>)[key] = value;
			}
		}
	}

	return {
		...BOOKING_POLICY_DEFAULTS,
		...merged,
	};
}
