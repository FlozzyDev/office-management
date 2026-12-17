/**
 * Tests for useTimeDuration Hook
 *
 * Tests the time/duration state management hook used by
 * SingleBookingTab and MultiDayBookingTab.
 */

import type { BookingPolicyFields, WorkingHoursConfig } from "@/lib/api";
import { act, renderHook } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { useTimeDuration } from "../shared";

// ── Helpers ──────────────────────────────────────────────────────────

const defaultPolicy: Required<BookingPolicyFields> = {
	allowed_booking_modes: "both",
	min_duration_minutes: 15,
	max_duration_minutes: 480,
	booking_window_enabled: true,
	booking_window_days: 30,
	check_in_required: false,
	check_in_window_minutes: 15,
	auto_release_enabled: false,
	auto_release_minutes: 30,
};

/** 2026-03-02 is a Monday */
const MONDAY = "2026-03-02";

/** 2026-03-07 is a Saturday */
const SATURDAY = "2026-03-07";

/** Config where Mon-Fri is 09:00-17:00, Sat/Sun closed */
const customConfig: WorkingHoursConfig = {
	timezone: "America/New_York",
	inherits: false,
	schedule: {
		sunday: { isOpen: false },
		monday: { isOpen: true, start: "09:00", end: "17:00" },
		tuesday: { isOpen: true, start: "09:00", end: "17:00" },
		wednesday: { isOpen: true, start: "09:00", end: "17:00" },
		thursday: { isOpen: true, start: "09:00", end: "17:00" },
		friday: { isOpen: true, start: "09:00", end: "17:00" },
		saturday: { isOpen: false },
	},
};

/** Config where Monday has short hours 14:00-16:00 */
const shortHoursConfig: WorkingHoursConfig = {
	timezone: "America/New_York",
	inherits: false,
	schedule: {
		sunday: { isOpen: false },
		monday: { isOpen: true, start: "14:00", end: "16:00" },
		tuesday: { isOpen: true, start: "09:00", end: "17:00" },
		wednesday: { isOpen: true, start: "09:00", end: "17:00" },
		thursday: { isOpen: true, start: "09:00", end: "17:00" },
		friday: { isOpen: true, start: "09:00", end: "17:00" },
		saturday: { isOpen: false },
	},
};

function renderTimeDuration(overrides: Partial<Parameters<typeof useTimeDuration>[0]> = {}) {
	return renderHook(
		(props) =>
			useTimeDuration({
				policy: defaultPolicy,
				defaultStartTime: "10:00",
				defaultDurationMinutes: 60,
				date: MONDAY,
				...props,
			}),
		{
			initialProps: {
				policy: defaultPolicy,
				defaultStartTime: "10:00",
				defaultDurationMinutes: 60,
				date: MONDAY,
				...overrides,
			},
		},
	);
}

// ── Tests ────────────────────────────────────────────────────────────

describe("useTimeDuration", () => {
	// 1. Default config → startTimeOptions has 40 entries (08:00-17:45)
	it("default config (undefined) produces 40 start time options (08:00-17:45)", () => {
		const { result } = renderTimeDuration({ workingHoursConfig: undefined });

		const opts = result.current.startTimeOptions;
		expect(opts).toHaveLength(40);
		expect(opts[0].value).toBe("08:00");
		expect(opts[opts.length - 1].value).toBe("17:45");
	});

	// 2. Custom config (09:00-17:00) → startTimeOptions has 32 entries
	it("custom config (09:00-17:00) produces 32 start time options", () => {
		const { result } = renderTimeDuration({
			workingHoursConfig: customConfig,
		});

		const opts = result.current.startTimeOptions;
		expect(opts).toHaveLength(32);
		expect(opts[0].value).toBe("09:00");
		expect(opts[opts.length - 1].value).toBe("16:45");
	});

	// 3. endTimeOptions depends on startTime
	it("endTimeOptions starts at startTime+15min and goes to office end", () => {
		const { result } = renderTimeDuration({
			defaultStartTime: "10:00",
			workingHoursConfig: undefined,
		});

		const opts = result.current.endTimeOptions;
		// Default hours: 08:00-18:00, startTime=10:00
		// End options: 10:15 to 18:00, step 15 = (1080-615)/15 + 1 = 32
		expect(opts[0].value).toBe("10:15");
		expect(opts[opts.length - 1].value).toBe("18:00");
		expect(opts).toHaveLength(32);
	});

	// 4. Auto-snap: when date changes and current startTime is invalid, it snaps to first valid option
	it("auto-snaps startTime to first valid option when date changes to different hours", () => {
		const { result, rerender } = renderTimeDuration({
			defaultStartTime: "10:00",
			workingHoursConfig: shortHoursConfig,
		});

		// Monday with shortHoursConfig: 14:00-16:00
		// 10:00 is not valid → should auto-snap to 14:00
		expect(result.current.startTime).toBe("14:00");

		// Rerender with Tuesday (09:00-17:00), startTime 14:00 is still valid
		rerender({
			policy: defaultPolicy,
			defaultStartTime: "10:00",
			defaultDurationMinutes: 60,
			date: "2026-03-03", // Tuesday
			workingHoursConfig: shortHoursConfig,
		});

		// 14:00 is valid on Tuesday (09:00-17:00), so no snap
		expect(result.current.startTime).toBe("14:00");
	});

	// 5. hourOptions capped by remaining office time
	it("hourOptions capped by remaining office time (start at 16:00, close at 18:00 → max 2h)", () => {
		const { result } = renderTimeDuration({
			defaultStartTime: "16:00",
			workingHoursConfig: undefined, // default 08:00-18:00
		});

		// Start at 16:00, office end 18:00 → 120 min remaining
		// max_duration_minutes=480, maxFromOffice=120, effectiveMax=120
		// maxHours = floor(120/60) = 2
		// hourOptions: [0h, 1h, 2h] = 3 entries
		const opts = result.current.hourOptions;
		expect(opts).toHaveLength(3);
		expect(opts[0]).toEqual({ value: 0, label: "0h" });
		expect(opts[1]).toEqual({ value: 1, label: "1h" });
		expect(opts[2]).toEqual({ value: 2, label: "2h" });
	});

	// 6. endTime clamped to office end
	it("endTime clamped to office end when duration extends past close", () => {
		const { result } = renderTimeDuration({
			defaultStartTime: "17:00",
			defaultDurationMinutes: 120, // 2 hours → 19:00 exceeds 18:00
			workingHoursConfig: undefined, // default 08:00-18:00
		});

		expect(result.current.endTime).toBe("18:00");
	});

	// 7. Closed day → empty options
	it("closed day produces empty startTimeOptions and endTimeOptions", () => {
		const { result } = renderTimeDuration({
			date: SATURDAY, // Saturday is closed in customConfig
			workingHoursConfig: customConfig,
		});

		expect(result.current.startTimeOptions).toHaveLength(0);
		expect(result.current.endTimeOptions).toHaveLength(0);
	});

	// 8. handleEndTimeChange clamps duration to policy min/max
	it("handleEndTimeChange clamps duration to policy min/max", () => {
		const tightPolicy: Required<BookingPolicyFields> = {
			...defaultPolicy,
			min_duration_minutes: 30,
			max_duration_minutes: 120,
		};

		const { result } = renderTimeDuration({
			policy: tightPolicy,
			defaultStartTime: "10:00",
			defaultDurationMinutes: 60,
		});

		// Set end time too close → below min_duration_minutes (30)
		act(() => {
			result.current.handleEndTimeChange("10:10"); // 10 min, below min 30
		});
		expect(result.current.duration).toBe(30); // Clamped to min

		// Set end time very far → above max_duration_minutes (120)
		act(() => {
			result.current.handleEndTimeChange("14:00"); // 4 hours = 240 min, above max 120
		});
		expect(result.current.duration).toBe(120); // Clamped to max
	});
});
