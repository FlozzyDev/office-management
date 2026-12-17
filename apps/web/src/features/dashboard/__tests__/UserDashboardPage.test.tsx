/**
 * Integration tests for UserDashboardPage
 *
 * Tests dynamic date range fetching, navigation, and cache behavior.
 */

import { describe, it, expect, vi, beforeEach } from "vitest";
import { render, screen, fireEvent, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { MemoryRouter } from "react-router-dom";
import { UserDashboardPage } from "../UserDashboardPage";
import { createUser, createMockAuthState } from "@/__tests__/factories";
import { calculateDashboardDateRange } from "../utils";
import type { WorkingHoursConfig } from "@/lib/api";
import { DEFAULT_WEEKLY_SCHEDULE } from "@app/core-domain";

// Mock API modules
const mockGetMy = vi.fn();
const mockGetStatusRange = vi.fn();
const mockGetDefaults = vi.fn();
const mockList = vi.fn();
const mockSpaceTypesList = vi.fn();
const mockSpacesList = vi.fn();
const mockGetWorkingHours = vi.fn();
let mockFavoriteFloorId: string | undefined;
let mockEditingReservation: { location: { floor: { _id: string } } } | null = null;

vi.mock("@/lib/api", () => ({
	reservationsApi: {
		getMy: (params: unknown) => mockGetMy(params),
		cancel: vi.fn(),
		checkIn: vi.fn(),
		checkOut: vi.fn(),
	},
	userStatusApi: {
		getStatusRange: (from: string, to: string) => mockGetStatusRange(from, to),
		getDefaults: () => mockGetDefaults(),
		setStatus: vi.fn(),
		clearStatus: vi.fn(),
	},
	placesApi: {
		list: () => mockList(),
		getWorkingHours: (id: string) => mockGetWorkingHours(id),
	},
	spaceTypesApi: { list: () => mockSpaceTypesList() },
	spacesApi: { list: () => mockSpacesList() },
	usersApi: { getByIds: vi.fn().mockResolvedValue([]) },
}));

// Mock auth store
vi.mock("@/lib/store", () => ({
	useAuthStore: vi.fn(),
}));
import { useAuthStore } from "@/lib/store";

// Mock sonner
vi.mock("sonner", () => ({
	toast: { success: vi.fn(), error: vi.fn() },
}));

// Mock the Who's In section (has its own hooks/queries — isolate page logic)
vi.mock("../whos-in", () => ({
	WhosInView: () => <div data-testid="whos-in-view" />,
}));

// Mock complex child components to isolate page logic
vi.mock("../components", () => ({
	DashboardHeader: (props: {
		viewMode: string;
		onViewModeChange: (mode: string) => void;
		periodOffset: number;
		onPeriodOffsetChange: (n: number) => void;
		isFetching?: boolean;
	}) => (
		<div data-testid="dashboard-header">
			<span data-testid="view-mode">{props.viewMode}</span>
			<span data-testid="period-offset">{props.periodOffset}</span>
			<span data-testid="is-fetching">{props.isFetching ? "true" : "false"}</span>
			<button
				type="button"
				data-testid="next-period"
				onClick={() => props.onPeriodOffsetChange(props.periodOffset + 1)}
			>
				Next
			</button>
			<button
				type="button"
				data-testid="prev-period"
				onClick={() => props.onPeriodOffsetChange(props.periodOffset - 1)}
			>
				Prev
			</button>
			<button
				type="button"
				data-testid="switch-month"
				onClick={() => props.onViewModeChange("month")}
			>
				Month
			</button>
		</div>
	),
	DashboardLeftSidebar: () => <div data-testid="left-sidebar" />,
	DashboardWeekView: () => <div data-testid="week-view" />,
	CalendarView: (props: { workingHoursConfig?: WorkingHoursConfig }) => (
		<div data-testid="calendar-view">{props.workingHoursConfig?.schedule?.monday.start}</div>
	),
}));

// Mock layout components
vi.mock("@/components/layout", () => ({
	Sidebar: ({ children }: { children: React.ReactNode }) => <>{children}</>,
	SidebarLayout: ({
		children,
		leftSidebar,
	}: { children: React.ReactNode; leftSidebar: React.ReactNode }) => (
		<>
			{leftSidebar}
			{children}
		</>
	),
}));

// Mock modals and map components
vi.mock("@/components/modals", () => ({
	ConfirmModal: () => null,
}));
vi.mock("@/features/maps/components/reservations/ReservationEditModal", () => ({
	ReservationEditModal: (props: { workingHoursConfig?: WorkingHoursConfig }) => (
		<div data-testid="edit-modal">{props.workingHoursConfig?.schedule?.monday.start}</div>
	),
}));
vi.mock("@/features/maps/hooks/useReservationEdit", () => ({
	useReservationEdit: () => ({
		startEdit: vi.fn(),
		closeAll: vi.fn(),
		handleEditSave: vi.fn(),
		editingReservation: mockEditingReservation,
		isEditModalOpen: false,
		isLoading: false,
	}),
}));

// Mock user favorites
vi.mock("../hooks", () => ({
	useUserFavorites: () => ({
		favorites: { placeId: undefined, spaceId: undefined },
	}),
	useEffectiveFavoriteFloor: () => ({
		effectiveFloorId: mockFavoriteFloorId,
		isExplicit: false,
	}),
}));

// Mock the store
vi.mock("../store", () => ({
	useUserDashboardStore: vi.fn(() => ({
		selectedDate: null,
		setSelectedDate: vi.fn(),
		selectedReservationId: null,
		setSelectedReservationId: vi.fn(),
		reset: vi.fn(),
	})),
}));

function renderPage() {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
			mutations: { retry: false },
		},
	});

	return render(
		<MemoryRouter>
			<QueryClientProvider client={queryClient}>
				<UserDashboardPage />
			</QueryClientProvider>
		</MemoryRouter>,
	);
}

const HOURS_START: Record<string, string> = {
	"site-1": "09:00",
	"floor-fav": "07:00",
	"floor-booked": "06:00",
};

function hoursStartingAt(start: string): WorkingHoursConfig {
	return {
		timezone: "Europe/Berlin",
		inherits: true,
		schedule: { ...DEFAULT_WEEKLY_SCHEDULE, monday: { isOpen: true, start, end: "18:00" } },
		exceptions: [],
	};
}

describe("UserDashboardPage", () => {
	const mockUser = createUser("Member");

	beforeEach(() => {
		vi.clearAllMocks();

		vi.mocked(useAuthStore).mockImplementation((selector: unknown) => {
			const state = createMockAuthState(mockUser);
			return typeof selector === "function"
				? (selector as (s: typeof state) => unknown)(state)
				: state;
		});

		// Default mock responses
		mockGetMy.mockResolvedValue([]);
		mockGetStatusRange.mockResolvedValue([]);
		mockGetDefaults.mockResolvedValue({ statusDefaults: undefined });
		mockList.mockResolvedValue([]);
		mockSpaceTypesList.mockResolvedValue([]);
		mockSpacesList.mockResolvedValue([]);
		mockFavoriteFloorId = undefined;
		mockEditingReservation = null;
		mockGetWorkingHours.mockImplementation((id: string) =>
			Promise.resolve({ config: hoursStartingAt(HOURS_START[id] ?? "08:00"), inheritedFrom: null }),
		);
	});

	it("should fetch correct date range on initial load (week view)", async () => {
		renderPage();

		await waitFor(() => {
			expect(mockGetMy).toHaveBeenCalled();
		});

		// Verify the initial call uses the calculated range for week view, offset 0
		const expectedRange = calculateDashboardDateRange("week", 0, "monday");
		expect(mockGetMy).toHaveBeenCalledWith({
			date_from: expectedRange.dateFrom,
			date_to: expectedRange.dateTo,
			status: "confirmed,tentative",
		});
	});

	it("should prefetch adjacent periods on initial load", async () => {
		renderPage();

		// Wait for all queries including prefetches to settle
		await waitFor(() => {
			// Prefetch fires for offset -1 and +1 from the useEffect
			const nextRange = calculateDashboardDateRange("week", 1, "monday");
			const prevRange = calculateDashboardDateRange("week", -1, "monday");

			expect(mockGetMy).toHaveBeenCalledWith({
				date_from: nextRange.dateFrom,
				date_to: nextRange.dateTo,
				status: "confirmed,tentative",
			});
			expect(mockGetMy).toHaveBeenCalledWith({
				date_from: prevRange.dateFrom,
				date_to: prevRange.dateTo,
				status: "confirmed,tentative",
			});
		});
	});

	it("should update period offset when navigating forward", async () => {
		renderPage();

		await waitFor(() => {
			expect(screen.getByTestId("period-offset").textContent).toBe("0");
		});

		fireEvent.click(screen.getByTestId("next-period"));

		await waitFor(() => {
			expect(screen.getByTestId("period-offset").textContent).toBe("1");
		});
	});

	it("should update period offset when navigating backward", async () => {
		renderPage();

		await waitFor(() => {
			expect(screen.getByTestId("period-offset").textContent).toBe("0");
		});

		fireEvent.click(screen.getByTestId("prev-period"));

		await waitFor(() => {
			expect(screen.getByTestId("period-offset").textContent).toBe("-1");
		});
	});

	it("should serve adjacent periods from cache (no new fetch)", async () => {
		renderPage();

		// Wait for initial load + prefetch to complete
		await waitFor(() => {
			const nextRange = calculateDashboardDateRange("week", 1, "monday");
			expect(mockGetMy).toHaveBeenCalledWith({
				date_from: nextRange.dateFrom,
				date_to: nextRange.dateTo,
				status: "confirmed,tentative",
			});
		});

		const callCountAfterPrefetch = mockGetMy.mock.calls.length;

		// Navigate to offset +1 — this should be served from prefetch cache
		fireEvent.click(screen.getByTestId("next-period"));

		await waitFor(() => {
			expect(screen.getByTestId("period-offset").textContent).toBe("1");
		});

		// The only new calls should be prefetches for offset +2 (offset 0 is already cached)
		// The main query for offset +1 should NOT trigger a new fetch
		const newCalls = mockGetMy.mock.calls.slice(callCountAfterPrefetch);
		const offset1Range = calculateDashboardDateRange("week", 1, "monday");
		const hasNewFetchForOffset1 = newCalls.some(
			(call) =>
				call[0]?.date_from === offset1Range.dateFrom && call[0]?.date_to === offset1Range.dateTo,
		);
		expect(hasNewFetchForOffset1).toBe(false);
	});

	it("should reset offset and fetch 3-month range when switching to month view", async () => {
		renderPage();

		await waitFor(() => {
			expect(mockGetMy).toHaveBeenCalled();
		});

		// Switch to month view
		fireEvent.click(screen.getByTestId("switch-month"));

		await waitFor(() => {
			expect(screen.getByTestId("view-mode").textContent).toBe("month");
			expect(screen.getByTestId("period-offset").textContent).toBe("0");
		});

		// Month view, offset 0 (reset by handleViewModeChange)
		const expectedRange = calculateDashboardDateRange("month", 0, "monday");
		expect(mockGetMy).toHaveBeenCalledWith({
			date_from: expectedRange.dateFrom,
			date_to: expectedRange.dateTo,
			status: "confirmed,tentative",
		});
	});

	it("should pass isFetching to header", async () => {
		// Make the query stay in-flight
		mockGetMy.mockReturnValue(new Promise(() => {}));

		renderPage();

		// While the query is in-flight, isFetching should be true
		await waitFor(() => {
			expect(screen.getByTestId("is-fetching").textContent).toBe("true");
		});
	});
	describe("working hours", () => {
		it("should give the month calendar the favorite floor's effective hours", async () => {
			mockFavoriteFloorId = "floor-fav";
			mockList.mockResolvedValue([{ _id: "site-1", type: "Site", name: "HQ", parent_id: null }]);

			renderPage();
			await waitFor(() => expect(mockGetMy).toHaveBeenCalled());
			fireEvent.click(screen.getByTestId("switch-month"));

			await waitFor(() => {
				expect(screen.getByTestId("calendar-view").textContent).toBe("07:00");
			});
			expect(mockGetWorkingHours).not.toHaveBeenCalledWith("site-1");
		});

		it("should fall back to the first site when there is no favorite floor", async () => {
			mockList.mockResolvedValue([{ _id: "site-1", type: "Site", name: "HQ", parent_id: null }]);

			renderPage();
			await waitFor(() => expect(mockGetMy).toHaveBeenCalled());
			fireEvent.click(screen.getByTestId("switch-month"));

			await waitFor(() => {
				expect(screen.getByTestId("calendar-view").textContent).toBe("09:00");
			});
		});

		it("should give the edit modal the hours of the reservation's own floor", async () => {
			mockFavoriteFloorId = "floor-fav";
			mockEditingReservation = { location: { floor: { _id: "floor-booked" } } };

			renderPage();

			await waitFor(() => {
				expect(screen.getByTestId("edit-modal").textContent).toBe("06:00");
			});
		});
	});
});
