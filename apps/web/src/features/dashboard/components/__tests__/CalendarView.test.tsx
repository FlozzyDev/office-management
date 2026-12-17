/**
 * Tests for CalendarView — focused on the empty-day "Create Reservation" CTA.
 *
 * Month offsets ±1 are used so past/future assertions hold (a whole past
 * month has zero CTAs, a whole future month has one per day). The clock is
 * pinned to the middle of a month because the grid pads with days from the
 * neighbouring months: on the 1st–6th of a month, "today" sits in the previous
 * month's trailing row and would earn a CTA, which made this suite fail on
 * the first days of every month.
 */

import { TooltipProvider } from "@/components/ui";
import { render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { CalendarView } from "../CalendarView";

beforeAll(() => {
	vi.useFakeTimers({ toFake: ["Date"] });
	vi.setSystemTime(new Date(2026, 5, 15, 12, 0, 0));
});
afterAll(() => {
	vi.useRealTimers();
});

function renderCalendar(props: Partial<React.ComponentProps<typeof CalendarView>> = {}) {
	const defaults: React.ComponentProps<typeof CalendarView> = {
		reservations: [],
		currentUserId: "user-1",
		hideNavigation: true,
		monthOffset: 1,
	};
	return render(
		<MemoryRouter>
			<TooltipProvider>
				<CalendarView {...defaults} {...props} />
			</TooltipProvider>
		</MemoryRouter>,
	);
}

describe("CalendarView — Create Reservation CTA", () => {
	it("renders a CTA on every empty future day, linking to the favorite floor with the date", () => {
		renderCalendar({ monthOffset: 1, favoriteFloorId: "floor-1" });

		const ctas = screen.getAllByRole("link", { name: /create reservation/i });
		expect(ctas.length).toBeGreaterThan(20); // a full month of working+weekend days

		for (const cta of ctas) {
			expect(cta.getAttribute("href")).toMatch(/^\/maps\/floor-1\?date=\d{4}-\d{2}-\d{2}$/);
		}
	});

	it("falls back to /maps when no favorite floor is resolvable", () => {
		renderCalendar({ monthOffset: 1 });

		const ctas = screen.getAllByRole("link", { name: /create reservation/i });
		expect(ctas[0]).toHaveAttribute("href", "/maps");
	});

	it("renders no CTAs for a fully past month", () => {
		renderCalendar({ monthOffset: -1, favoriteFloorId: "floor-1" });

		expect(screen.queryByRole("link", { name: /create reservation/i })).not.toBeInTheDocument();
	});
});
