/**
 * Tests for the rebuilt BookingPolicyForm — plain effective-values form,
 * no override chrome, toggle-gated groups.
 */

import { BOOKING_POLICY_DEFAULTS } from "@app/core-domain";
import { fireEvent, render, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import {
	BookingPolicyForm,
	type ResolvedBookingPolicy,
} from "../components/detail/BookingPolicyForm";

function makePolicy(overrides?: Partial<ResolvedBookingPolicy>): ResolvedBookingPolicy {
	return { ...BOOKING_POLICY_DEFAULTS, ...overrides } as ResolvedBookingPolicy;
}

describe("BookingPolicyForm", () => {
	it("hides duration fields when booking mode is all-day only", () => {
		const { rerender } = render(
			<BookingPolicyForm
				policy={makePolicy({ allowed_booking_modes: "both" })}
				onChange={vi.fn()}
			/>,
		);
		expect(screen.getByLabelText("Minimum Duration")).toBeInTheDocument();
		expect(screen.getByLabelText("Maximum Duration")).toBeInTheDocument();

		rerender(
			<BookingPolicyForm
				policy={makePolicy({ allowed_booking_modes: "all_day_only" })}
				onChange={vi.fn()}
			/>,
		);
		expect(screen.queryByLabelText("Minimum Duration")).not.toBeInTheDocument();
		expect(screen.queryByLabelText("Maximum Duration")).not.toBeInTheDocument();
	});

	it("check-in toggle reveals the window slider and auto-release sub-toggle", () => {
		const { rerender } = render(
			<BookingPolicyForm policy={makePolicy({ check_in_required: false })} onChange={vi.fn()} />,
		);
		expect(screen.queryByLabelText("Check-in Window")).not.toBeInTheDocument();

		rerender(
			<BookingPolicyForm policy={makePolicy({ check_in_required: true })} onChange={vi.fn()} />,
		);
		expect(screen.getByLabelText("Check-in Window")).toBeInTheDocument();
		expect(screen.getByText("Auto-release no-shows")).toBeInTheDocument();
		// Auto-release details stay hidden until ITS toggle is on
		expect(screen.queryByLabelText("Auto-release after")).not.toBeInTheDocument();

		rerender(
			<BookingPolicyForm
				policy={makePolicy({ check_in_required: true, auto_release_enabled: true })}
				onChange={vi.fn()}
			/>,
		);
		expect(screen.getByLabelText("Auto-release after")).toBeInTheDocument();
	});

	it("emits the FULL policy object on change (no sparse diffs)", () => {
		const onChange = vi.fn();
		render(
			<BookingPolicyForm policy={makePolicy({ check_in_required: false })} onChange={onChange} />,
		);

		fireEvent.click(screen.getByRole("checkbox", { name: /Check-in Required/i }));

		expect(onChange).toHaveBeenCalledTimes(1);
		const emitted = onChange.mock.calls[0][0] as ResolvedBookingPolicy;
		expect(emitted.check_in_required).toBe(true);
		// Every other field is still present and resolved
		expect(emitted.allowed_booking_modes).toBeDefined();
		expect(emitted.booking_window_enabled).toBeDefined();
		expect(emitted.auto_release_enabled).toBeDefined();
	});

	it("booking window toggle reveals the days slider", () => {
		render(
			<BookingPolicyForm
				policy={makePolicy({ booking_window_enabled: true, booking_window_days: 7 })}
				onChange={vi.fn()}
			/>,
		);
		expect(screen.getByLabelText("Maximum advance booking days")).toBeInTheDocument();
	});
});
