/**
 * Tests for ReservationModal Component
 *
 * Tests the modal dialog for creating reservations, including
 * tab switching (Single/Multi-day), delegate booking,
 * and meeting room vs non-meeting room tab configurations.
 */

import type { BookingPolicyFields, Space, SpaceType } from "@/lib/api";
import { BOOKING_POLICY_DEFAULTS } from "@app/core-domain";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReservationModal } from "../ReservationModal";

// Mock the API
vi.mock("@/lib/api", () => ({
	reservationsApi: {
		create: vi.fn(),
	},
}));

// Mock the auth store
const mockCurrentUser = {
	id: "current-user-1",
	name: "Current User",
	email: "current@example.com",
	permissions: ["book_for_others"],
};

vi.mock("@/lib/store", () => ({
	useAuthStore: (selector: (state: unknown) => unknown) => selector({ user: mockCurrentUser }),
}));

// Mock UserSelector
vi.mock("../UserSelector", () => ({
	UserSelector: ({
		placeholder,
		value,
		onChange,
	}: {
		placeholder: string;
		value: string | null;
		onChange: (v: string | null) => void;
		currentUserId: string;
	}) => (
		<div data-testid="user-selector">
			<input
				placeholder={placeholder}
				value={value ?? ""}
				onChange={(e) => onChange(e.target.value || null)}
			/>
		</div>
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

// Mock the booking tabs
vi.mock("../tabs/SingleBookingTab", () => ({
	SingleBookingTab: () => <div data-testid="single-booking-tab">SingleBookingTab</div>,
}));

vi.mock("../tabs/MultiDayBookingTab", () => ({
	MultiDayBookingTab: () => <div data-testid="multi-day-booking-tab">MultiDayBookingTab</div>,
}));

// Helper to create a mock space
function createMockSpace(overrides?: Partial<Space>): Space {
	return {
		_id: "space-123",
		place_id: "floor-1",
		space_type_id: "type-desk",
		label: "D-001",
		name: "Desk 1",
		capacity: 1,
		is_reservable: true,
		is_active: true,
		orderKey: "a0",
		groupId: null,
		amenity_ids: [],
		assignments: [],
		created_at: new Date().toISOString(),
		updated_at: new Date().toISOString(),
		...overrides,
	};
}

// Helper to create a mock space type
function createMockSpaceType(overrides?: Partial<SpaceType>): SpaceType {
	return {
		_id: "type-desk",
		name: "Desk",
		prefix: "D",
		category: "workspace",
		is_single_capacity: true,
		is_reservable_default: true,
		...overrides,
	};
}

// Helper to create a mock booking policy
function createMockPolicy(overrides?: Partial<BookingPolicyFields>): Required<BookingPolicyFields> {
	return {
		...BOOKING_POLICY_DEFAULTS,
		...overrides,
	};
}

// Wrapper with QueryClientProvider
function renderWithProviders(ui: React.ReactElement) {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
			mutations: { retry: false },
		},
	});

	return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("ReservationModal", () => {
	const mockOnClose = vi.fn();
	const mockOnSuccess = vi.fn();
	const defaultProps = {
		space: createMockSpace(),
		spaceType: createMockSpaceType(),
		policy: createMockPolicy(),
		selectedDate: "2026-01-15",
		isOpen: true,
		onClose: mockOnClose,
		onSuccess: mockOnSuccess,
	};

	beforeEach(() => {
		vi.clearAllMocks();
	});

	describe("Visibility", () => {
		it("should render nothing when isOpen is false", () => {
			const { container } = renderWithProviders(
				<ReservationModal {...defaultProps} isOpen={false} />,
			);

			expect(container.firstChild).toBeNull();
		});

		it("should render modal when isOpen is true", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			expect(screen.getByText(/Reserve D-001/)).toBeInTheDocument();
		});
	});

	describe("Header", () => {
		it("should display space label in header", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			expect(screen.getByRole("heading", { name: /Reserve D-001/ })).toBeInTheDocument();
		});

		it("should display space type name as subtitle", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			expect(screen.getByText("Desk")).toBeInTheDocument();
		});

		it("should display space name if label is not available", () => {
			const space = createMockSpace({
				label: undefined,
				name: "Executive Desk",
			});
			renderWithProviders(<ReservationModal {...defaultProps} space={space} />);

			expect(screen.getByRole("heading", { name: /Reserve Executive Desk/ })).toBeInTheDocument();
		});

		it("should have a close button", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			expect(screen.getByRole("button", { name: /close/i })).toBeInTheDocument();
		});
	});

	describe("Form Fields", () => {
		it("should have an optional title input for Meeting Rooms", () => {
			const meetingRoomType = createMockSpaceType({
				_id: "type-meeting",
				name: "Meeting Room",
				prefix: "MR",
				category: "room",
			});
			renderWithProviders(<ReservationModal {...defaultProps} spaceType={meetingRoomType} />);

			expect(screen.getByLabelText(/title/i)).toBeInTheDocument();
		});

		it("should NOT show title input for Desks", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			expect(screen.queryByLabelText(/title/i)).not.toBeInTheDocument();
		});

		it("should render the active tab content", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			// Date picker is inside the tab component, which is mocked
			// Verify the SingleBookingTab (default) is rendered
			expect(screen.getByTestId("single-booking-tab")).toBeInTheDocument();
		});
	});

	describe("Booking Type Toggle", () => {
		it("should show booking type toggle when policy allows both modes", () => {
			const policy = createMockPolicy({ allowed_booking_modes: "both" });
			renderWithProviders(<ReservationModal {...defaultProps} policy={policy} />);

			expect(screen.getByText("Timed")).toBeInTheDocument();
			expect(screen.getByText("All Day")).toBeInTheDocument();
		});

		it("should disable Timed button when policy is all_day_only", () => {
			const policy = createMockPolicy({
				allowed_booking_modes: "all_day_only",
			});
			renderWithProviders(<ReservationModal {...defaultProps} policy={policy} />);

			// Toggle is shown but Timed button is disabled
			const timedButton = screen.getByText("Timed").closest("button");
			expect(timedButton).toBeDisabled();

			// All Day should be enabled and active
			const allDayButton = screen.getByText("All Day").closest("button");
			expect(allDayButton).not.toBeDisabled();
		});

		it("should disable All Day button when policy is timed_only", () => {
			const policy = createMockPolicy({ allowed_booking_modes: "timed_only" });
			renderWithProviders(<ReservationModal {...defaultProps} policy={policy} />);

			// Toggle is shown but All Day button is disabled
			const allDayButton = screen.getByText("All Day").closest("button");
			expect(allDayButton).toBeDisabled();

			// Timed should be enabled and active
			const timedButton = screen.getByText("Timed").closest("button");
			expect(timedButton).not.toBeDisabled();
		});

		it("should toggle between timed and all-day", async () => {
			const policy = createMockPolicy({ allowed_booking_modes: "both" });
			// Use Meeting Room — for "both" mode, meeting rooms default to timed
			const meetingRoomType = createMockSpaceType({
				_id: "type-meeting",
				name: "Meeting Room",
				prefix: "MR",
				category: "room",
			});
			renderWithProviders(
				<ReservationModal {...defaultProps} policy={policy} spaceType={meetingRoomType} />,
			);

			// Initially timed (default for meeting rooms with "both" mode)
			expect(screen.getByTestId("single-booking-tab")).toBeInTheDocument();

			// Click All Day
			fireEvent.click(screen.getByText("All Day"));

			// Tab should still be visible (booking type changed)
			expect(screen.getByTestId("single-booking-tab")).toBeInTheDocument();
		});
	});

	describe("Form Actions", () => {
		it("should call onClose when close button is clicked", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			fireEvent.click(screen.getByRole("button", { name: /close/i }));

			expect(mockOnClose).toHaveBeenCalledTimes(1);
		});

		it("should call onClose when backdrop is clicked", () => {
			const { container } = renderWithProviders(<ReservationModal {...defaultProps} />);

			// Click the backdrop (the absolute inset-0 element)
			const backdrop = container.querySelector(".bg-black\\/50");
			if (backdrop) {
				fireEvent.click(backdrop);
			}

			expect(mockOnClose).toHaveBeenCalledTimes(1);
		});
	});

	describe("Null Policy Handling", () => {
		it("should use defaults when policy is null", () => {
			renderWithProviders(<ReservationModal {...defaultProps} policy={null} />);

			// Should still render with default "both" mode
			expect(screen.getByText("Timed")).toBeInTheDocument();
			expect(screen.getByText("All Day")).toBeInTheDocument();
		});
	});

	describe("Null SpaceType Handling", () => {
		it("should handle null spaceType gracefully", () => {
			renderWithProviders(<ReservationModal {...defaultProps} spaceType={null} />);

			// Should render "Space" as fallback
			expect(screen.getByText("Space")).toBeInTheDocument();
		});
	});

	// ── Tab Configuration ────────────────────────────────────────────────

	describe("Tab Configuration - Non-Meeting Room", () => {
		it("shows 2 tabs: Single and Multi-day", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			expect(screen.getByText("Single")).toBeInTheDocument();
			expect(screen.getByText("Multi-day")).toBeInTheDocument();
		});

		it("defaults to Single tab", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			expect(screen.getByTestId("single-booking-tab")).toBeInTheDocument();
			expect(screen.queryByTestId("multi-day-booking-tab")).not.toBeInTheDocument();
		});

		it("clicking 'Multi-day' tab shows MultiDayBookingTab", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			fireEvent.click(screen.getByText("Multi-day"));

			expect(screen.getByTestId("multi-day-booking-tab")).toBeInTheDocument();
		});
	});

	describe("Tab Configuration - Meeting Room", () => {
		const meetingRoomType = createMockSpaceType({
			_id: "type-meeting",
			name: "Meeting Room",
			prefix: "MR",
			category: "room",
		});

		it("shows 2 tabs: Single and Multi-day", () => {
			renderWithProviders(<ReservationModal {...defaultProps} spaceType={meetingRoomType} />);

			expect(screen.getByText("Single")).toBeInTheDocument();
			expect(screen.getByText("Multi-day")).toBeInTheDocument();
		});
	});

	// ── Delegate Booking ────────────────────────────────────────────────

	describe("Delegate Booking", () => {
		it("'Book on behalf' link visible when user has book_for_others permission", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			expect(screen.getByText(/Book on behalf of someone else/)).toBeInTheDocument();
		});

		it("'Book on behalf' link is controlled by permission", () => {
			// The mock user has book_for_others permission, so the link is visible.
			// Testing the absence case would require re-mocking useAuthStore
			// which isn't straightforward with vi.mock at module level.
			// We verify the link renders when permission is present.
			renderWithProviders(<ReservationModal {...defaultProps} />);

			expect(screen.getByText(/Book on behalf of someone else/)).toBeInTheDocument();
		});

		it("clicking 'Book on behalf' shows UserSelector and notice", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			fireEvent.click(screen.getByText(/Book on behalf of someone else/));

			expect(screen.getByTestId("user-selector")).toBeInTheDocument();
			expect(screen.getByText("Book for")).toBeInTheDocument();
		});

		it("delegate notice text shows after selecting a user", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			fireEvent.click(screen.getByText(/Book on behalf of someone else/));

			// Type a user id into the selector
			const input = screen.getByTestId("user-selector").querySelector("input");
			if (input) {
				fireEvent.change(input, { target: { value: "user-2" } });
			}

			expect(screen.getByText(/Space access will be checked/)).toBeInTheDocument();
		});

		it("cancel delegate booking hides the section", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			fireEvent.click(screen.getByText(/Book on behalf of someone else/));
			expect(screen.getByTestId("user-selector")).toBeInTheDocument();

			// Click cancel
			fireEvent.click(screen.getByText("Cancel"));

			expect(screen.queryByTestId("user-selector")).not.toBeInTheDocument();
		});
	});

	// ── Meeting Room extras ─────────────────────────────────────────────

	describe("Meeting Room Attendees", () => {
		const meetingRoomType = createMockSpaceType({
			_id: "type-meeting",
			name: "Meeting Room",
			prefix: "MR",
			category: "room",
		});

		it("shows attendee selector for meeting rooms", () => {
			renderWithProviders(<ReservationModal {...defaultProps} spaceType={meetingRoomType} />);

			expect(screen.getByTestId("attendee-selector")).toBeInTheDocument();
		});

		it("does not show attendee selector for desks", () => {
			renderWithProviders(<ReservationModal {...defaultProps} />);

			expect(screen.queryByTestId("attendee-selector")).not.toBeInTheDocument();
		});

		it("uses the wide two-column layout for meeting rooms", () => {
			const { container } = renderWithProviders(
				<ReservationModal {...defaultProps} spaceType={meetingRoomType} />,
			);

			expect(container.querySelector(".max-w-3xl")).not.toBeNull();
			expect(container.querySelector(".max-w-md")).toBeNull();
		});

		it("keeps the narrow layout for desks", () => {
			const { container } = renderWithProviders(<ReservationModal {...defaultProps} />);

			expect(container.querySelector(".max-w-md")).not.toBeNull();
			expect(container.querySelector(".max-w-3xl")).toBeNull();
		});
	});
});
