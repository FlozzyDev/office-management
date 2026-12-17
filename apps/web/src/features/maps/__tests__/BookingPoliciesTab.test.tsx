/**
 * Tests for BookingPoliciesTab Component
 *
 * The tab shows EFFECTIVE policies pre-filled (defaults → space-type base →
 * saved building policy), excludes AOI types, and saves COMPLETE policy
 * objects for edited types.
 */

import type { Place } from "@/lib/api";
import type { ResolvedBookingPolicy } from "@/features/places/components/detail/BookingPolicyForm";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { BookingPoliciesTab } from "../components/detail/settings-tabs/BookingPoliciesTab";

// Mock the API
const mockPlacesUpdate = vi.fn();
const mockSpaceTypesList = vi.fn();

vi.mock("@/lib/api", () => ({
	placesApi: {
		update: (id: string, data: unknown) => mockPlacesUpdate(id, data),
	},
	spaceTypesApi: {
		list: () => mockSpaceTypesList(),
	},
}));

// Mock sonner toast
const mockToastSuccess = vi.fn();
const mockToastError = vi.fn();

vi.mock("sonner", () => ({
	toast: {
		success: (msg: string) => mockToastSuccess(msg),
		error: (msg: string) => mockToastError(msg),
	},
}));

// Mock BuildingPolicyEditor — probes the effective policies and lets tests
// simulate a full-policy edit for one type.
vi.mock("@/features/places/components/detail", () => ({
	BuildingPolicyEditor: ({
		spaceTypes,
		effectivePolicies,
		onChange,
		isLoading,
	}: {
		spaceTypes: Array<{ _id: string; name: string }>;
		effectivePolicies: Record<string, ResolvedBookingPolicy>;
		onChange: (spaceTypeId: string, policy: ResolvedBookingPolicy) => void;
		isLoading: boolean;
	}) => (
		<div data-testid="policy-editor">
			<span data-testid="space-type-count">{spaceTypes.length}</span>
			<span data-testid="st1-window-days">
				{effectivePolicies["st-1"]?.booking_window_days ?? "none"}
			</span>
			<span data-testid="st1-check-in">
				{String(effectivePolicies["st-1"]?.check_in_required ?? "none")}
			</span>
			<span data-testid="is-loading">{String(isLoading)}</span>
			<button
				data-testid="change-policy"
				type="button"
				onClick={() => onChange("st-1", { ...effectivePolicies["st-1"], check_in_required: true })}
			>
				Change
			</button>
		</div>
	),
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function createMockPlace(overrides?: Partial<Place>): Place {
	return {
		_id: "place-1",
		type: "Building",
		name: "Test Building",
		parent_id: "site-1",
		orderKey: "a0",
		is_hidden: false,
		is_available: true,
		spaceTypeCounts: {},
		space_type_policies: {},
		...overrides,
	} as Place;
}

const mockSpaceTypes = [
	{ _id: "st-1", name: "Desk", prefix: "D", category: "workspace" },
	{ _id: "st-2", name: "Meeting Room", prefix: "MR", category: "room" },
	// AOI must be filtered out of the editor — never bookable
	{ _id: "st-3", name: "Area of Interest", prefix: "AOI", category: "aoi" },
];

function renderWithProviders(ui: React.ReactElement) {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
			mutations: { retry: false },
		},
	});

	return render(
		<MemoryRouter>
			<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
		</MemoryRouter>,
	);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("BookingPoliciesTab", () => {
	const place = createMockPlace();

	beforeEach(() => {
		vi.clearAllMocks();
		mockSpaceTypesList.mockResolvedValue(mockSpaceTypes);
		mockPlacesUpdate.mockResolvedValue(place);
	});

	describe("Rendering", () => {
		it("renders non-AOI space types only", async () => {
			renderWithProviders(<BookingPoliciesTab place={place} />);

			await waitFor(() => {
				expect(screen.getByTestId("space-type-count")).toHaveTextContent("2");
			});
		});

		it("pre-fills EFFECTIVE values — saved building policy over defaults", async () => {
			const placeWithPolicies = createMockPlace({
				space_type_policies: {
					"st-1": { booking_window_enabled: true, booking_window_days: 30 },
				},
			});

			renderWithProviders(<BookingPoliciesTab place={placeWithPolicies} />);

			await waitFor(() => {
				// Building policy value wins over the default (14)
				expect(screen.getByTestId("st1-window-days")).toHaveTextContent("30");
				// Unset fields resolve to defaults (check-in off)
				expect(screen.getByTestId("st1-check-in")).toHaveTextContent("false");
			});
		});
	});

	describe("Changes", () => {
		it("shows footer when a policy is edited", async () => {
			renderWithProviders(<BookingPoliciesTab place={place} />);

			await waitFor(() => {
				expect(screen.getByTestId("policy-editor")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByTestId("change-policy"));

			expect(screen.getByText("Save Changes")).toBeInTheDocument();
			expect(screen.getByText("Discard")).toBeInTheDocument();
		});

		it("saves the COMPLETE policy for the edited type (critical)", async () => {
			renderWithProviders(<BookingPoliciesTab place={place} />);

			// Wait for the space-types query to resolve — the effective policies
			// are only populated once the types are loaded.
			await waitFor(() => {
				expect(screen.getByTestId("space-type-count")).toHaveTextContent("2");
			});

			fireEvent.click(screen.getByTestId("change-policy"));
			fireEvent.click(screen.getByText("Save Changes"));

			await waitFor(() => {
				expect(mockPlacesUpdate).toHaveBeenCalledTimes(1);
			});
			const [placeId, payload] = mockPlacesUpdate.mock.calls[0] as [
				string,
				{ space_type_policies: Record<string, ResolvedBookingPolicy> },
			];
			expect(placeId).toBe("place-1");
			const saved = payload.space_type_policies["st-1"];
			// The edit is present…
			expect(saved.check_in_required).toBe(true);
			// …and the rest of the policy is COMPLETE (defaults resolved, not a sparse diff)
			expect(saved.allowed_booking_modes).toBeDefined();
			expect(saved.booking_window_enabled).toBeDefined();
			expect(saved.auto_release_enabled).toBeDefined();
		});

		it("discards changes and hides the footer", async () => {
			renderWithProviders(<BookingPoliciesTab place={place} />);

			await waitFor(() => {
				expect(screen.getByTestId("policy-editor")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByTestId("change-policy"));
			expect(screen.getByText("Save Changes")).toBeInTheDocument();

			fireEvent.click(screen.getByText("Discard"));

			expect(screen.queryByText("Save Changes")).not.toBeInTheDocument();
		});
	});

	describe("Feedback", () => {
		it("shows success toast on save", async () => {
			renderWithProviders(<BookingPoliciesTab place={place} />);

			await waitFor(() => {
				expect(screen.getByTestId("policy-editor")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByTestId("change-policy"));
			fireEvent.click(screen.getByText("Save Changes"));

			await waitFor(() => {
				expect(mockToastSuccess).toHaveBeenCalledWith("Booking policies saved");
			});
		});

		it("shows error toast on failure", async () => {
			mockPlacesUpdate.mockRejectedValue(new Error("Server error"));

			renderWithProviders(<BookingPoliciesTab place={place} />);

			await waitFor(() => {
				expect(screen.getByTestId("policy-editor")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByTestId("change-policy"));
			fireEvent.click(screen.getByText("Save Changes"));

			await waitFor(() => {
				expect(mockToastError).toHaveBeenCalledWith("Server error");
			});
		});
	});
});
