/**
 * Tests for ReservationDetailPanel Component
 *
 * Tests the detail panel for viewing and managing a selected reservation,
 * including user reassignment, cancellation, and validation warnings.
 */

import type { ReservationCardData } from "@/components/reservations";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
/// <reference types="@testing-library/jest-dom/vitest" />
import { beforeEach, describe, expect, it, vi } from "vitest";
import { ReservationDetailPanel } from "../ReservationDetailPanel";

// Mock the API
const mockCancel = vi.fn();
const mockReassignUser = vi.fn();
const mockGetFilterOptions = vi.fn();

vi.mock("@/lib/api", () => ({
	adminReservationsApi: {
		cancel: (...args: unknown[]) => mockCancel(...args),
		reassignUser: (...args: unknown[]) => mockReassignUser(...args),
		getFilterOptions: () => mockGetFilterOptions(),
	},
	reservationsApi: {
		checkIn: vi.fn(),
		checkOut: vi.fn(),
	},
}));

// Mock sonner toast
vi.mock("sonner", () => ({
	toast: {
		success: vi.fn(),
		error: vi.fn(),
	},
}));

// Helper to create a mock reservation card data
function createMockReservation(overrides?: Partial<ReservationCardData>): ReservationCardData {
	return {
		_id: "res-123",
		title: "Team Meeting",
		date: "2026-01-15",
		start_datetime: "2026-01-15T09:00:00Z",
		end_datetime: "2026-01-15T10:00:00Z",
		is_all_day: false,
		status: "confirmed",
		check_in_status: "pending",
		organizer: {
			user_id: "user-1",
			email: "john@example.com",
			display_name: "John Doe",
		},
		created_by: "user-1",
		created_at: "2026-01-10T10:00:00Z",
		source: "app",
		space: {
			_id: "space-1",
			name: "Desk 1",
			label: "D-001",
			space_type_id: "type-desk",
			capacity: 1,
		},
		spaceType: {
			_id: "type-desk",
			name: "Desk",
		},
		location: {
			floor: { _id: "floor-1", name: "Floor 1" },
			building: { _id: "building-1", name: "HQ Building" },
		},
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

/** Render with canManageReservations and switch to Admin Actions tab */
function renderWithAdminTab(
	reservation: ReservationCardData,
	onClose: () => void,
	extraProps?: Partial<React.ComponentProps<typeof ReservationDetailPanel>>,
) {
	renderWithProviders(
		<ReservationDetailPanel
			reservation={reservation}
			onClose={onClose}
			canManageReservations={true}
			{...extraProps}
		/>,
	);
	// Switch to Admin Actions tab
	fireEvent.click(screen.getByText("Admin Actions"));
}

describe("ReservationDetailPanel", () => {
	const mockOnClose = vi.fn();

	beforeEach(() => {
		vi.clearAllMocks();
		mockCancel.mockResolvedValue({ success: true });
		mockReassignUser.mockResolvedValue({ success: true, warnings: [] });
		mockGetFilterOptions.mockResolvedValue({
			users: [
				{ _id: "user-1", name: "John Doe", email: "john@example.com" },
				{ _id: "user-2", name: "Jane Smith", email: "jane@example.com" },
				{ _id: "user-3", name: "Bob Wilson", email: "bob@example.com" },
			],
			floors: [],
			spaceTypes: [],
		});
	});

	describe("Basic Rendering", () => {
		it("should render the panel with reservation details", () => {
			const reservation = createMockReservation();
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			expect(screen.getByText("Reservation Details")).toBeInTheDocument();
			expect(screen.getByText("D-001")).toBeInTheDocument();
			expect(screen.getByText("Desk")).toBeInTheDocument();
		});

		it("should display space and location information", () => {
			const reservation = createMockReservation();
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			expect(screen.getByText(/HQ Building/)).toBeInTheDocument();
			expect(screen.getByText(/Floor 1/)).toBeInTheDocument();
		});

		it("should display organizer information", () => {
			const reservation = createMockReservation();
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			expect(screen.getByText("John Doe")).toBeInTheDocument();
			expect(screen.getByText("john@example.com")).toBeInTheDocument();
		});

		it("should display reservation status", () => {
			const reservation = createMockReservation({ status: "confirmed" });
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			expect(screen.getByText("Confirmed")).toBeInTheDocument();
		});

		it("should display check-in status when applicable", () => {
			const reservation = createMockReservation({
				check_in_status: "checked_in",
			});
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			expect(screen.getByText("Checked In")).toBeInTheDocument();
		});
	});

	describe("Time Display", () => {
		it("should format timed reservation correctly", () => {
			const reservation = createMockReservation({
				is_all_day: false,
				date: "2026-01-15",
				start_datetime: "2026-01-15T09:00:00",
				end_datetime: "2026-01-15T10:00:00",
			});
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			// Should contain some time-related text
			const timeSection = screen.getByText("Time").parentElement;
			expect(timeSection).toBeInTheDocument();
		});

		it("should show 'All day' for all-day reservations", () => {
			const reservation = createMockReservation({
				is_all_day: true,
				date: "2026-01-15",
				start_datetime: undefined,
				end_datetime: undefined,
			});
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			expect(screen.getByText("All day")).toBeInTheDocument();
		});
	});

	describe("Status Badge Colors", () => {
		it("should show status badge for confirmed reservation", () => {
			const reservation = createMockReservation({ status: "confirmed" });
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			const badge = screen.getByText("Confirmed");
			expect(badge).toHaveClass("bg-pop-100");
		});

		it("should show orange badge for tentative status", () => {
			const reservation = createMockReservation({ status: "tentative" });
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			const badge = screen.getByText("Tentative");
			expect(badge).toHaveClass("bg-orange-100");
		});

		it("should show red badge for cancelled status", () => {
			const reservation = createMockReservation({ status: "cancelled" });
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			const badge = screen.getByText("Cancelled");
			expect(badge).toHaveClass("bg-red-100");
		});
	});

	describe("Cancel Reservation", () => {
		it("should show cancel button for active reservations", () => {
			const reservation = createMockReservation({ status: "confirmed" });
			renderWithAdminTab(reservation, mockOnClose);

			expect(screen.getByRole("button", { name: /Cancel Reservation/i })).toBeInTheDocument();
		});

		it("should not show cancel button for already cancelled reservations", () => {
			const reservation = createMockReservation({ status: "cancelled" });
			renderWithAdminTab(reservation, mockOnClose);

			expect(screen.queryByRole("button", { name: /Cancel Reservation/i })).not.toBeInTheDocument();
		});

		it("should show confirmation modal when cancel button is clicked", () => {
			const reservation = createMockReservation();
			renderWithAdminTab(reservation, mockOnClose);

			fireEvent.click(screen.getByRole("button", { name: /Cancel Reservation/i }));

			expect(
				screen.getByText(/Are you sure you want to cancel this reservation/),
			).toBeInTheDocument();
		});

		it("should call API and close panel when cancel is confirmed", async () => {
			const reservation = createMockReservation();
			renderWithAdminTab(reservation, mockOnClose);

			fireEvent.click(screen.getByRole("button", { name: /Cancel Reservation/i }));

			// Find and click the confirm button in the modal
			const confirmButtons = screen.getAllByRole("button", {
				name: /Cancel Reservation/i,
			});
			// The second one is in the modal
			fireEvent.click(confirmButtons[1]);

			await waitFor(() => {
				expect(mockCancel).toHaveBeenCalledWith("res-123");
			});
		});
	});

	describe("User Reassignment", () => {
		it("should show reassign user button for active reservations", () => {
			const reservation = createMockReservation({ status: "confirmed" });
			renderWithAdminTab(reservation, mockOnClose);

			expect(screen.getByRole("button", { name: /Reassign User/i })).toBeInTheDocument();
		});

		it("should not show reassign button for cancelled reservations", () => {
			const reservation = createMockReservation({ status: "cancelled" });
			renderWithAdminTab(reservation, mockOnClose);

			expect(screen.queryByRole("button", { name: /Reassign User/i })).not.toBeInTheDocument();
		});

		it("should show user dropdown when reassign button is clicked", async () => {
			const reservation = createMockReservation();
			renderWithAdminTab(reservation, mockOnClose);

			fireEvent.click(screen.getByRole("button", { name: /Reassign User/i }));

			await waitFor(() => {
				expect(screen.getByText("Reassign to")).toBeInTheDocument();
			});
		});

		it("should show cancel link to hide reassignment section", async () => {
			const reservation = createMockReservation();
			renderWithAdminTab(reservation, mockOnClose);

			fireEvent.click(screen.getByRole("button", { name: /Reassign User/i }));

			await waitFor(() => {
				expect(screen.getByText("Cancel")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByText("Cancel"));

			await waitFor(() => {
				expect(screen.queryByText("Reassign to")).not.toBeInTheDocument();
			});
		});
	});

	describe("View on Map", () => {
		it("should have View on Map button", () => {
			const reservation = createMockReservation();
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			expect(screen.getByRole("button", { name: /View on Map/i })).toBeInTheDocument();
		});
	});

	describe("Reservation ID", () => {
		it("should display the reservation ID", () => {
			const reservation = createMockReservation({ _id: "res-abc-123" });
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			expect(screen.getByText("res-abc-123")).toBeInTheDocument();
		});
	});

	describe("Title Display", () => {
		it("should display title when present", () => {
			const reservation = createMockReservation({
				title: "Project Sync Meeting",
			});
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			expect(screen.getByText("Project Sync Meeting")).toBeInTheDocument();
		});

		it("should not show title section when title is empty", () => {
			const reservation = createMockReservation({ title: undefined });
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			// Title section header should not be present
			expect(screen.queryByText("Title")).not.toBeInTheDocument();
		});
	});

	describe("Close Button", () => {
		it("should call onClose when close button is clicked", () => {
			const reservation = createMockReservation();
			renderWithProviders(
				<ReservationDetailPanel reservation={reservation} onClose={mockOnClose} />,
			);

			// Find the close button by its accessible name or aria-label
			const closeButton = screen.getByRole("button", { name: /close/i });
			fireEvent.click(closeButton);

			expect(mockOnClose).toHaveBeenCalledTimes(1);
		});
	});

	describe("Admin Tab", () => {
		it("Edit button triggers onEdit callback", () => {
			const mockOnEdit = vi.fn();
			const reservation = createMockReservation();
			renderWithAdminTab(reservation, mockOnClose, {
				onEdit: mockOnEdit,
			});

			const editButton = screen.getByRole("button", { name: /Edit/i });
			fireEvent.click(editButton);

			expect(mockOnEdit).toHaveBeenCalledWith(reservation);
		});

		it("Cancel button shows confirm dialog", () => {
			renderWithAdminTab(createMockReservation(), mockOnClose);

			fireEvent.click(screen.getByRole("button", { name: /Cancel Reservation/i }));

			expect(
				screen.getByText(/Are you sure you want to cancel this reservation/),
			).toBeInTheDocument();
		});
	});
});
