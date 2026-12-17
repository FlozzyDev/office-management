/**
 * Tests for DayCard — focused on the empty-day "Create Reservation" CTA.
 */

import { createMockReservation } from "@/__tests__/factories";
import { fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DayCard } from "../canvas/DayCard";

vi.mock("../canvas/DayReservationCard", () => ({
	DayReservationCard: () => <div data-testid="day-reservation-card" />,
}));

function renderCard(props: Partial<React.ComponentProps<typeof DayCard>> = {}) {
	const defaults: React.ComponentProps<typeof DayCard> = {
		date: new Date(2026, 6, 20),
		reservations: [],
		isToday: false,
		isSelected: false,
		selectedReservationId: null,
		onDayClick: vi.fn(),
		onReservationClick: vi.fn(),
	};
	const merged = { ...defaults, ...props };
	return {
		...render(
			<MemoryRouter>
				<DayCard {...merged} />
			</MemoryRouter>,
		),
		props: merged,
	};
}

describe("DayCard — Create Reservation CTA", () => {
	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("renders the CTA with the given href on an empty day", () => {
		renderCard({ createReservationHref: "/maps/floor-1?date=2026-07-20" });

		const cta = screen.getByRole("link", { name: /create reservation/i });
		expect(cta).toHaveAttribute("href", "/maps/floor-1?date=2026-07-20");
		expect(screen.getByText("No reservations")).toBeInTheDocument();
	});

	it("shows only the empty text when no href is provided (past day)", () => {
		renderCard();

		expect(screen.getByText("No reservations")).toBeInTheDocument();
		expect(screen.queryByRole("link", { name: /create reservation/i })).not.toBeInTheDocument();
	});

	it("does not render the CTA on days with reservations", () => {
		renderCard({
			reservations: [createMockReservation()],
			createReservationHref: "/maps/floor-1?date=2026-07-20",
		});

		expect(screen.queryByRole("link", { name: /create reservation/i })).not.toBeInTheDocument();
		expect(screen.getByTestId("day-reservation-card")).toBeInTheDocument();
	});

	it("does not render the CTA on closed / non-working days", () => {
		renderCard({
			isNonWorkingDay: true,
			createReservationHref: "/maps/floor-1?date=2026-07-20",
		});

		expect(screen.queryByRole("link", { name: /create reservation/i })).not.toBeInTheDocument();
	});

	it("CTA click does not trigger the card's onDayClick", () => {
		const { props } = renderCard({ createReservationHref: "/maps/floor-1?date=2026-07-20" });

		fireEvent.click(screen.getByRole("link", { name: /create reservation/i }));

		expect(props.onDayClick).not.toHaveBeenCalled();
	});
});
