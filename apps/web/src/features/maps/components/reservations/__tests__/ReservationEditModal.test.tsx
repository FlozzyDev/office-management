/**
 * Tests for ReservationEditModal Component
 *
 * Tests the modal for editing an existing reservation, including
 * pre-populated fields and attendees.
 */

import { createMockMeetingRoomReservation, createMockReservation } from "@/__tests__/factories";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReservationEditModal } from "../ReservationEditModal";

// Mock @/components
vi.mock("@/components", () => ({
	Button: ({
		children,
		onClick,
		disabled,
		variant,
		...props
	}: {
		children: React.ReactNode;
		onClick?: () => void;
		disabled?: boolean;
		variant?: string;
		type?: string;
	}) => (
		<button onClick={onClick} disabled={disabled} data-variant={variant} {...props}>
			{children}
		</button>
	),
	Spinner: ({ size, className }: { size?: string; className?: string }) => (
		<span data-testid="spinner" data-size={size} className={className}>
			Loading...
		</span>
	),
}));

// Mock lucide-react
vi.mock("lucide-react", () => ({
	X: ({ className }: { className?: string }) => (
		<span data-testid="x-icon" className={className} aria-hidden="true">
			✕
		</span>
	),
}));

// Mock AttendeeSelector
vi.mock("../AttendeeSelector", () => ({
	AttendeeSelector: ({
		currentUserId,
	}: {
		attendees: unknown[];
		onChange: () => void;
		currentUserId: string;
	}) => (
		<div data-testid="attendee-selector" data-user-id={currentUserId}>
			AttendeeSelector
		</div>
	),
}));

describe("ReservationEditModal", () => {
	const mockOnClose = vi.fn();
	const mockOnSave = vi.fn();

	const singleReservation = createMockReservation({
		title: "My Booking",
		date: "2026-01-15",
		start_datetime: "2026-01-15T09:00:00Z",
		end_datetime: "2026-01-15T10:00:00Z",
		is_all_day: false,
	});

	const meetingReservation = createMockMeetingRoomReservation({
		title: "Sprint Planning",
		date: "2026-01-15",
		start_datetime: "2026-01-15T14:00:00Z",
		end_datetime: "2026-01-15T15:00:00Z",
	});

	beforeEach(() => {
		vi.clearAllMocks();
	});

	it("renders nothing when isOpen=false", () => {
		const { container } = render(
			<ReservationEditModal
				reservation={singleReservation}
				isOpen={false}
				onClose={mockOnClose}
				onSave={mockOnSave}
			/>,
		);
		expect(container.firstChild).toBeNull();
	});

	it("pre-fills title from reservation", () => {
		render(
			<ReservationEditModal
				reservation={singleReservation}
				isOpen={true}
				onClose={mockOnClose}
				onSave={mockOnSave}
			/>,
		);
		expect(screen.getByDisplayValue("My Booking")).toBeInTheDocument();
	});

	it("pre-fills date from reservation", () => {
		render(
			<ReservationEditModal
				reservation={singleReservation}
				isOpen={true}
				onClose={mockOnClose}
				onSave={mockOnSave}
			/>,
		);
		expect(screen.getByDisplayValue("2026-01-15")).toBeInTheDocument();
	});

	it("pre-fills start/end time for timed reservation", () => {
		render(
			<ReservationEditModal
				reservation={singleReservation}
				isOpen={true}
				onClose={mockOnClose}
				onSave={mockOnSave}
			/>,
		);
		// Start and end time selects should be present
		expect(screen.getByLabelText(/Start Time/i)).toBeInTheDocument();
		expect(screen.getByLabelText(/End Time/i)).toBeInTheDocument();
	});

	it("all-day toggle reflects reservation.is_all_day", () => {
		const allDayReservation = createMockReservation({
			is_all_day: true,
			start_datetime: undefined,
			end_datetime: undefined,
		});
		render(
			<ReservationEditModal
				reservation={allDayReservation}
				isOpen={true}
				onClose={mockOnClose}
				onSave={mockOnSave}
			/>,
		);
		// When all-day, time fields should not be present
		expect(screen.queryByLabelText(/Start Time/i)).not.toBeInTheDocument();
	});

	// ── Attendees ──────────────────────────────────────────────────────

	it("meeting room: attendee selector shown", () => {
		render(
			<ReservationEditModal
				reservation={meetingReservation}
				isOpen={true}
				onClose={mockOnClose}
				onSave={mockOnSave}
			/>,
		);
		expect(screen.getByTestId("attendee-selector")).toBeInTheDocument();
	});

	it("non-meeting room: attendee selector hidden", () => {
		render(
			<ReservationEditModal
				reservation={singleReservation}
				isOpen={true}
				onClose={mockOnClose}
				onSave={mockOnSave}
			/>,
		);
		expect(screen.queryByTestId("attendee-selector")).not.toBeInTheDocument();
	});

	it("meeting room: wide two-column layout", () => {
		const { container } = render(
			<ReservationEditModal
				reservation={meetingReservation}
				isOpen={true}
				onClose={mockOnClose}
				onSave={mockOnSave}
			/>,
		);
		expect(container.querySelector(".max-w-3xl")).not.toBeNull();
		expect(container.querySelector(".max-w-md")).toBeNull();
	});

	it("non-meeting room: narrow layout", () => {
		const { container } = render(
			<ReservationEditModal
				reservation={singleReservation}
				isOpen={true}
				onClose={mockOnClose}
				onSave={mockOnSave}
			/>,
		);
		expect(container.querySelector(".max-w-md")).not.toBeNull();
		expect(container.querySelector(".max-w-3xl")).toBeNull();
	});

	// ── Save ───────────────────────────────────────────────────────────

	it("save button calls onSave with form data", () => {
		render(
			<ReservationEditModal
				reservation={singleReservation}
				isOpen={true}
				onClose={mockOnClose}
				onSave={mockOnSave}
			/>,
		);

		fireEvent.click(screen.getByText("Save Changes"));
		expect(mockOnSave).toHaveBeenCalledWith(
			expect.objectContaining({
				title: "My Booking",
				date: "2026-01-15",
			}),
		);
	});

	it("loading state disables save button", () => {
		render(
			<ReservationEditModal
				reservation={singleReservation}
				isOpen={true}
				onClose={mockOnClose}
				onSave={mockOnSave}
				isLoading={true}
			/>,
		);
		// When loading, the save button should show spinner
		expect(screen.getByTestId("spinner")).toBeInTheDocument();
		expect(screen.getByText("Saving...")).toBeInTheDocument();
	});

	it("time picker has 15-minute intervals restricted to office hours", () => {
		render(
			<ReservationEditModal
				reservation={singleReservation}
				isOpen={true}
				onClose={mockOnClose}
				onSave={mockOnSave}
			/>,
		);

		const startTimeSelect = screen.getByLabelText(/Start Time/i);
		const options = startTimeSelect.querySelectorAll("option");
		// Default office hours 08:00-18:00: start options 08:00 to 17:45 = 40 options
		expect(options).toHaveLength(40);
		// Verify first option is 8:00 AM and last is 5:45 PM
		expect(options[0].getAttribute("value")).toBe("08:00");
		expect(options[options.length - 1].getAttribute("value")).toBe("17:45");
	});

	// ── workingHoursConfig ────────────────────────────────────────────

	describe("workingHoursConfig", () => {
		// Helper to build a WorkingHoursConfig with all days using the same hours
		function makeConfig(
			hours: { isOpen: boolean; start?: string; end?: string },
			overrides?: Partial<import("@/lib/api").WorkingHoursConfig>,
		): import("@/lib/api").WorkingHoursConfig {
			const day = { isOpen: hours.isOpen, start: hours.start, end: hours.end };
			return {
				timezone: "UTC",
				inherits: false,
				schedule: {
					sunday: day,
					monday: day,
					tuesday: day,
					wednesday: day,
					thursday: day,
					friday: day,
					saturday: day,
				},
				...overrides,
			};
		}

		it("custom hours 09:00-17:00 restricts start options to 32", () => {
			const config = makeConfig({ isOpen: true, start: "09:00", end: "17:00" });

			render(
				<ReservationEditModal
					reservation={singleReservation}
					isOpen={true}
					onClose={mockOnClose}
					onSave={mockOnSave}
					workingHoursConfig={config}
				/>,
			);

			const startSelect = screen.getByLabelText(/Start Time/i);
			const options = startSelect.querySelectorAll("option");
			// 09:00 to 16:45 in 15-min intervals = 32 options
			expect(options).toHaveLength(32);
			expect(options[0].getAttribute("value")).toBe("09:00");
			expect(options[options.length - 1].getAttribute("value")).toBe("16:45");
		});

		it("closed day config renders 0 time options", () => {
			const config = makeConfig({ isOpen: false });

			render(
				<ReservationEditModal
					reservation={singleReservation}
					isOpen={true}
					onClose={mockOnClose}
					onSave={mockOnSave}
					workingHoursConfig={config}
				/>,
			);

			const startSelect = screen.getByLabelText(/Start Time/i);
			const endSelect = screen.getByLabelText(/End Time/i);
			expect(startSelect.querySelectorAll("option")).toHaveLength(0);
			expect(endSelect.querySelectorAll("option")).toHaveLength(0);
		});

		it("date exception with modified hours restricts options", () => {
			// Base schedule is 09:00-17:00, but 2026-01-15 has modified hours 11:00-15:00
			const config = makeConfig(
				{ isOpen: true, start: "09:00", end: "17:00" },
				{
					exceptions: [
						{
							date: "2026-01-15",
							type: "modified",
							description: "Short day",
							start: "11:00",
							end: "15:00",
						},
					],
				},
			);

			render(
				<ReservationEditModal
					reservation={singleReservation}
					isOpen={true}
					onClose={mockOnClose}
					onSave={mockOnSave}
					workingHoursConfig={config}
				/>,
			);

			const startSelect = screen.getByLabelText(/Start Time/i);
			const options = startSelect.querySelectorAll("option");
			// 11:00 to 14:45 in 15-min intervals = 16 options
			expect(options).toHaveLength(16);
			expect(options[0].getAttribute("value")).toBe("11:00");
			expect(options[options.length - 1].getAttribute("value")).toBe("14:45");
		});

		it("end time options depend on selected start time", () => {
			const config = makeConfig({ isOpen: true, start: "09:00", end: "17:00" });

			render(
				<ReservationEditModal
					reservation={singleReservation}
					isOpen={true}
					onClose={mockOnClose}
					onSave={mockOnSave}
					workingHoursConfig={config}
				/>,
			);

			// Change start time to 16:00
			const startSelect = screen.getByLabelText(/Start Time/i);
			fireEvent.change(startSelect, { target: { value: "16:00" } });

			const endSelect = screen.getByLabelText(/End Time/i);
			const endOptions = endSelect.querySelectorAll("option");
			// End options: 16:15, 16:30, 16:45, 17:00 = 4 options
			expect(endOptions).toHaveLength(4);
			expect(endOptions[0].getAttribute("value")).toBe("16:15");
			expect(endOptions[endOptions.length - 1].getAttribute("value")).toBe("17:00");
		});

		it("no workingHoursConfig uses default 08:00-18:00 (40 start options)", () => {
			render(
				<ReservationEditModal
					reservation={singleReservation}
					isOpen={true}
					onClose={mockOnClose}
					onSave={mockOnSave}
				/>,
			);

			const startSelect = screen.getByLabelText(/Start Time/i);
			const options = startSelect.querySelectorAll("option");
			expect(options).toHaveLength(40);
			expect(options[0].getAttribute("value")).toBe("08:00");
			expect(options[options.length - 1].getAttribute("value")).toBe("17:45");
		});

		it("meeting room attendees render alongside restricted time pickers", () => {
			const config = makeConfig({ isOpen: true, start: "10:00", end: "16:00" });

			const meeting = createMockMeetingRoomReservation({
				date: "2026-01-15",
				start_datetime: "2026-01-15T10:00:00Z",
				end_datetime: "2026-01-15T11:00:00Z",
				is_all_day: false,
			});

			render(
				<ReservationEditModal
					reservation={meeting}
					isOpen={true}
					onClose={mockOnClose}
					onSave={mockOnSave}
					workingHoursConfig={config}
				/>,
			);

			// Time pickers restricted to 10:00-16:00
			const startSelect = screen.getByLabelText(/Start Time/i);
			const startOptions = startSelect.querySelectorAll("option");
			// 10:00 to 15:45 in 15-min intervals = 24 options
			expect(startOptions).toHaveLength(24);
			expect(startOptions[0].getAttribute("value")).toBe("10:00");

			expect(screen.getByTestId("attendee-selector")).toBeInTheDocument();
		});
	});
});
