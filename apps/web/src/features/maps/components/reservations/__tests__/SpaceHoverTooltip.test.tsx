/**
 * Tests for SpaceHoverTooltip Component
 *
 * Tests the tooltip that appears when hovering over spaces on the map canvas.
 */

import type { Reservation } from "@/lib/api";
import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { SpaceHoverTooltip } from "../SpaceHoverTooltip";

// Helper to create a mock reservation
function createMockReservation(overrides?: Partial<Reservation>): Reservation {
	return {
		_id: "res-123",
		ical_uid: "res-123@example.com",
		space_id: "space-1",
		space_type_id: "type-1",
		place_id: "floor-1",
		created_by: "user-1",
		title: "Test Reservation",
		is_all_day: false,
		date: "2026-01-15",
		start_datetime: "2026-01-15T09:00:00Z",
		end_datetime: "2026-01-15T10:00:00Z",
		status: "confirmed",
		show_as: "busy",
		visibility: "default",
		organizer: {
			user_id: "user-1",
			email: "john@example.com",
			display_name: "John Doe",
		},
		check_in_required: false,
		check_in_status: "not_required",
		source: "app",
		sequence: 0,
		created_at: new Date().toISOString(),
		updated_at: new Date().toISOString(),
		...overrides,
	};
}

describe("SpaceHoverTooltip", () => {
	const defaultPosition = { x: 100, y: 100 };

	describe("Visibility", () => {
		it("should render nothing when visible is false", () => {
			const { container } = render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="available"
					position={defaultPosition}
					visible={false}
				/>,
			);

			expect(container.firstChild).toBeNull();
		});

		it("should render tooltip when visible is true", () => {
			render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="available"
					position={defaultPosition}
					visible={true}
				/>,
			);

			expect(screen.getByText("Desk D-001")).toBeInTheDocument();
		});
	});

	describe("Space Label Display", () => {
		it("should display the space label", () => {
			render(
				<SpaceHoverTooltip
					label="Meeting Room MR-005"
					availability="available"
					position={defaultPosition}
					visible={true}
				/>,
			);

			expect(screen.getByText("Meeting Room MR-005")).toBeInTheDocument();
		});
	});

	describe("Availability Status", () => {
		it("should show 'Available' status for available spaces", () => {
			render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="available"
					position={defaultPosition}
					visible={true}
				/>,
			);

			expect(screen.getByText("Available")).toBeInTheDocument();
		});

		it("should show 'Booked' status for booked spaces", () => {
			render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="booked"
					position={defaultPosition}
					visible={true}
				/>,
			);

			expect(screen.getByText("Booked")).toBeInTheDocument();
		});

		it("should show 'Not Reservable' status for non-reservable spaces", () => {
			render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="not_reservable"
					position={defaultPosition}
					visible={true}
				/>,
			);

			expect(screen.getByText("Not Reservable")).toBeInTheDocument();
		});
	});

	describe("Active Reservation Display", () => {
		it("should show organizer name when space is booked", () => {
			const reservation = createMockReservation({
				organizer: {
					user_id: "user-1",
					email: "jane@example.com",
					display_name: "Jane Smith",
				},
			});

			render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="booked"
					activeReservation={reservation}
					position={defaultPosition}
					visible={true}
				/>,
			);

			expect(screen.getByText("Jane Smith")).toBeInTheDocument();
		});

		it("should fall back to email when display_name is not set", () => {
			const reservation = createMockReservation({
				organizer: {
					user_id: "user-1",
					email: "jane@example.com",
					// No display_name
				},
			});

			render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="booked"
					activeReservation={reservation}
					position={defaultPosition}
					visible={true}
				/>,
			);

			expect(screen.getByText("jane@example.com")).toBeInTheDocument();
		});

		it("should show time range for timed reservations", () => {
			const reservation = createMockReservation({
				is_all_day: false,
				date: "2026-01-15",
				start_datetime: "2026-01-15T09:00:00",
				end_datetime: "2026-01-15T10:00:00",
			});

			render(
				<SpaceHoverTooltip
					label="Meeting Room"
					availability="booked"
					activeReservation={reservation}
					position={defaultPosition}
					visible={true}
				/>,
			);

			// The time format depends on locale, but should contain numbers
			const timeText = screen.getByText(/^\d/);
			expect(timeText).toBeInTheDocument();
		});

		it("should show 'All day' for all-day reservations", () => {
			const reservation = createMockReservation({
				is_all_day: true,
				date: "2026-01-15",
				start_datetime: undefined,
				end_datetime: undefined,
			});

			render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="booked"
					activeReservation={reservation}
					position={defaultPosition}
					visible={true}
				/>,
			);

			expect(screen.getByText("All day")).toBeInTheDocument();
		});
	});

	describe("Click to Reserve Hint", () => {
		it("should show 'Click to reserve' hint for available spaces", () => {
			render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="available"
					position={defaultPosition}
					visible={true}
				/>,
			);

			expect(screen.getByText("Click to reserve")).toBeInTheDocument();
		});

		it("should not show 'Click to reserve' hint for booked spaces", () => {
			render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="booked"
					position={defaultPosition}
					visible={true}
				/>,
			);

			expect(screen.queryByText("Click to reserve")).not.toBeInTheDocument();
		});

		it("should not show 'Click to reserve' hint for non-reservable spaces", () => {
			render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="not_reservable"
					position={defaultPosition}
					visible={true}
				/>,
			);

			expect(screen.queryByText("Click to reserve")).not.toBeInTheDocument();
		});
	});

	describe("Positioning", () => {
		it("should apply position offset from mouse cursor", () => {
			const { container } = render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="available"
					position={{ x: 200, y: 150 }}
					visible={true}
				/>,
			);

			const tooltip = container.firstChild as HTMLElement;
			// Tooltip should be offset from the cursor position
			expect(tooltip.style.left).toBe("212px"); // x + 12
			expect(tooltip.style.top).toBe("162px"); // y + 12
		});
	});

	describe("CSS Classes", () => {
		it("should have fixed positioning", () => {
			const { container } = render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="available"
					position={defaultPosition}
					visible={true}
				/>,
			);

			const tooltip = container.firstChild as HTMLElement;
			expect(tooltip).toHaveClass("fixed");
		});

		it("should have pointer-events-none to not interfere with canvas interactions", () => {
			const { container } = render(
				<SpaceHoverTooltip
					label="Desk D-001"
					availability="available"
					position={defaultPosition}
					visible={true}
				/>,
			);

			const tooltip = container.firstChild as HTMLElement;
			expect(tooltip).toHaveClass("pointer-events-none");
		});
	});
});
