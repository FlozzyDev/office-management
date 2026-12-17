import type { ReservationCardData } from "@/components/reservations";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MultiSelectDetailPanel } from "../MultiSelectDetailPanel";

// Mock the API
const mockBulkCancel = vi.fn();

vi.mock("@/lib/api", () => ({
	adminReservationsApi: {
		bulkCancel: (...args: unknown[]) => mockBulkCancel(...args),
	},
}));

vi.mock("sonner", () => ({
	toast: {
		success: vi.fn(),
		error: vi.fn(),
	},
}));

// Helper to create mock reservation card data
function createMockReservation(overrides?: Partial<ReservationCardData>): ReservationCardData {
	return {
		_id: `res-${Math.random().toString(36).slice(2, 9)}`,
		title: "Test Reservation",
		start: { date_time: "2026-01-15T09:00:00Z", timezone: "UTC" },
		end: { date_time: "2026-01-15T10:00:00Z", timezone: "UTC" },
		is_all_day: false,
		status: "confirmed",
		space: { _id: "space-1", name: "Desk 1", label: "D-001" },
		spaceType: { _id: "type-desk", name: "Desk" },
		organizer: {
			user_id: "user-1",
			email: "john@example.com",
			display_name: "John Doe",
		},
		location: {
			floor: { _id: "floor-1", name: "Floor 1" },
			building: { _id: "building-1", name: "HQ Building" },
		},
		...overrides,
	};
}

function renderWithProviders(ui: React.ReactElement) {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
			mutations: { retry: false },
		},
	});

	return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

function toIdSet(reservations: ReservationCardData[]): Set<string> {
	return new Set(reservations.map((r) => r._id));
}

describe("MultiSelectDetailPanel", () => {
	const mockOnSelectAll = vi.fn();
	const mockOnClearSelection = vi.fn();

	const createReservations = (
		count: number,
		statusOverride?: "confirmed" | "tentative" | "cancelled",
	) => {
		return Array.from({ length: count }, (_, i) =>
			createMockReservation({
				_id: `res-${i + 1}`,
				status:
					statusOverride ?? (i % 3 === 0 ? "confirmed" : i % 3 === 1 ? "tentative" : "cancelled"),
			}),
		);
	};

	beforeEach(() => {
		vi.clearAllMocks();
		mockBulkCancel.mockResolvedValue({ cancelled: 5 });
	});

	describe("Basic Rendering", () => {
		it("should display the number of selected reservations", () => {
			const reservations = createReservations(5);
			const selectedIds = toIdSet(reservations.slice(0, 3));

			renderWithProviders(
				<MultiSelectDetailPanel
					selectedIds={selectedIds}
					totalCount={5}
					reservations={reservations}
					onSelectAll={mockOnSelectAll}
					onClearSelection={mockOnClearSelection}
				/>,
			);

			expect(screen.getByText(/3 of 5 reservations selected/)).toBeInTheDocument();
		});

		it("should show 'Select all' button when not all selected", () => {
			const reservations = createReservations(5);
			const selectedIds = toIdSet(reservations.slice(0, 3));

			renderWithProviders(
				<MultiSelectDetailPanel
					selectedIds={selectedIds}
					totalCount={5}
					reservations={reservations}
					onSelectAll={mockOnSelectAll}
					onClearSelection={mockOnClearSelection}
				/>,
			);

			expect(screen.getByText(/Select all 5/)).toBeInTheDocument();
		});

		it("should show status breakdown", () => {
			const reservations = createReservations(3);
			const selectedIds = toIdSet(reservations);

			renderWithProviders(
				<MultiSelectDetailPanel
					selectedIds={selectedIds}
					totalCount={3}
					reservations={reservations}
					onSelectAll={mockOnSelectAll}
					onClearSelection={mockOnClearSelection}
				/>,
			);

			expect(screen.getByText(/confirmed/)).toBeInTheDocument();
		});
	});

	describe("Cancel Action", () => {
		it("should display cancel button for active reservations", () => {
			const reservations = createReservations(3, "confirmed");
			const selectedIds = toIdSet(reservations);

			renderWithProviders(
				<MultiSelectDetailPanel
					selectedIds={selectedIds}
					totalCount={3}
					reservations={reservations}
					onSelectAll={mockOnSelectAll}
					onClearSelection={mockOnClearSelection}
				/>,
			);

			expect(screen.getByText(/Cancel 3 Reservations/)).toBeInTheDocument();
		});

		it("should call bulk cancel for small selection (<=5)", async () => {
			const reservations = createReservations(3, "confirmed");
			const selectedIds = toIdSet(reservations);

			renderWithProviders(
				<MultiSelectDetailPanel
					selectedIds={selectedIds}
					totalCount={3}
					reservations={reservations}
					onSelectAll={mockOnSelectAll}
					onClearSelection={mockOnClearSelection}
				/>,
			);

			fireEvent.click(screen.getByText(/Cancel 3 Reservations/));

			await waitFor(() => {
				expect(mockBulkCancel).toHaveBeenCalled();
			});
		});

		it("should show confirmation modal for large selection (>5)", () => {
			const reservations = createReservations(10, "confirmed");
			const selectedIds = toIdSet(reservations);

			renderWithProviders(
				<MultiSelectDetailPanel
					selectedIds={selectedIds}
					totalCount={10}
					reservations={reservations}
					onSelectAll={mockOnSelectAll}
					onClearSelection={mockOnClearSelection}
				/>,
			);

			fireEvent.click(screen.getByText(/Cancel 10 Reservations/));

			expect(screen.getByText(/Are you sure you want to cancel/)).toBeInTheDocument();
		});

		it("should not show cancel button when all selected are already cancelled", () => {
			const reservations = createReservations(3, "cancelled");
			const selectedIds = toIdSet(reservations);

			renderWithProviders(
				<MultiSelectDetailPanel
					selectedIds={selectedIds}
					totalCount={3}
					reservations={reservations}
					onSelectAll={mockOnSelectAll}
					onClearSelection={mockOnClearSelection}
				/>,
			);

			expect(screen.queryByText(/Cancel.*Reservation/)).not.toBeInTheDocument();
		});
	});

	describe("Clear Selection", () => {
		it("should call onClearSelection when clear button clicked", () => {
			const reservations = createReservations(3);
			const selectedIds = toIdSet(reservations);

			renderWithProviders(
				<MultiSelectDetailPanel
					selectedIds={selectedIds}
					totalCount={3}
					reservations={reservations}
					onSelectAll={mockOnSelectAll}
					onClearSelection={mockOnClearSelection}
				/>,
			);

			fireEvent.click(screen.getByText("Clear Selection"));
			expect(mockOnClearSelection).toHaveBeenCalled();
		});
	});

	describe("Select All", () => {
		it("should call onSelectAll when select all button clicked", () => {
			const reservations = createReservations(5);
			const selectedIds = toIdSet(reservations.slice(0, 3));

			renderWithProviders(
				<MultiSelectDetailPanel
					selectedIds={selectedIds}
					totalCount={5}
					reservations={reservations}
					onSelectAll={mockOnSelectAll}
					onClearSelection={mockOnClearSelection}
				/>,
			);

			fireEvent.click(screen.getByText(/Select all 5/));
			expect(mockOnSelectAll).toHaveBeenCalled();
		});
	});
});
