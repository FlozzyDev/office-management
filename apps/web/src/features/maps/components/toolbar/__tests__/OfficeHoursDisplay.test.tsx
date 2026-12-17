/**
 * Tests for OfficeHoursDisplay timezone-aware "today" derivation.
 *
 * Verifies that when the config's timezone differs from the browser's
 * timezone — within our supported region (North America only) — the
 * weekday highlighted as "Today" matches the config's timezone, not
 * browser local. Without the fix, a user whose machine is on ET would
 * see "Tuesday (Today)" while reading a Pacific site at 11pm Monday PT.
 */

import type { WorkingHoursConfig } from "@/lib/api";
import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { OfficeHoursDisplay } from "../OfficeHoursDisplay";

function makeConfig(timezone: string): WorkingHoursConfig {
	return {
		timezone,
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
		exceptions: [],
	};
}

describe("OfficeHoursDisplay timezone-aware today", () => {
	beforeEach(() => {
		vi.useFakeTimers();
		// 2026-04-14T06:00:00Z falls on:
		//   - 02:00 EDT (Tuesday Apr 14) in America/New_York
		//   - 23:00 PDT (Monday  Apr 13) in America/Los_Angeles
		// Both timezones are within our supported region (North America).
		vi.setSystemTime(new Date("2026-04-14T06:00:00Z"));
	});

	afterEach(() => {
		vi.useRealTimers();
	});

	function expandAndGetTodayLabel(): string {
		const trigger = screen.getByRole("button");
		fireEvent.click(trigger);
		// The expanded dropdown renders one span per day; today's row contains
		// a child "(Today)" span. Parent span text is e.g. "Mon(Today)".
		const todayMarker = screen.getByText("(Today)");
		const span = todayMarker.parentElement;
		if (!span) throw new Error("Could not find day label span");
		return (span.textContent ?? "").replace("(Today)", "").trim();
	}

	it("highlights Monday as today when site is in America/Los_Angeles", () => {
		render(<OfficeHoursDisplay config={makeConfig("America/Los_Angeles")} />);
		expect(expandAndGetTodayLabel()).toBe("Mon");
	});

	it("highlights Tuesday as today when site is in America/New_York", () => {
		render(<OfficeHoursDisplay config={makeConfig("America/New_York")} />);
		expect(expandAndGetTodayLabel()).toBe("Tue");
	});

	it("renders today's hours from the schedule", () => {
		render(<OfficeHoursDisplay config={makeConfig("America/New_York")} />);
		// Tuesday is open 9am-5pm in our schedule
		expect(screen.getByText("9am - 5pm")).toBeInTheDocument();
	});

	it("shows the closed-exception description as today's display", () => {
		// Tuesday Apr 14, 2026 in ET → add a closed exception for that date
		const config: WorkingHoursConfig = {
			...makeConfig("America/New_York"),
			exceptions: [{ date: "2026-04-14", type: "closed", description: "Holiday Closure" }],
		};
		render(<OfficeHoursDisplay config={config} />);
		expect(screen.getByText("Holiday Closure")).toBeInTheDocument();
	});

	it("shows modified-hours exception with description", () => {
		const config: WorkingHoursConfig = {
			...makeConfig("America/New_York"),
			exceptions: [
				{
					date: "2026-04-14",
					type: "modified",
					description: "Early Close",
					start: "09:00",
					end: "13:00",
				},
			],
		};
		render(<OfficeHoursDisplay config={config} />);
		expect(screen.getByText("9am - 1pm (Early Close)")).toBeInTheDocument();
	});
});
