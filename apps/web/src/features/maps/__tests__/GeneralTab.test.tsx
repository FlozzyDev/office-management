/**
 * Tests for GeneralTab Component
 *
 * Tests name editing, disabled state, inherited disabled banner,
 * save/discard behavior, and API integration.
 */

import type { Place } from "@/lib/api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GeneralTab } from "../components/detail/settings-tabs/GeneralTab";

// Mock the API
const mockPlacesUpdate = vi.fn();

vi.mock("@/lib/api", () => ({
	placesApi: {
		update: (id: string, data: unknown) => mockPlacesUpdate(id, data),
	},
}));

// Mock place-status utility — path relative to THIS test file
vi.mock("../utils/place-status", () => ({
	getEffectiveDisabledState: (place: Place, allPlaces: Place[]) => {
		if (place.is_hidden) {
			return {
				isDisabled: true,
				isDirectlyDisabled: true,
				isInherited: false,
				inheritedFrom: null,
			};
		}
		const parent = allPlaces.find((p) => p._id === place.parent_id);
		if (parent?.is_hidden) {
			return {
				isDisabled: true,
				isDirectlyDisabled: false,
				isInherited: true,
				inheritedFrom: parent,
			};
		}
		return {
			isDisabled: false,
			isDirectlyDisabled: false,
			isInherited: false,
			inheritedFrom: null,
		};
	},
}));

// Mock AdminSettingsSection — absolute path, should resolve correctly
vi.mock("@/components/layout/AdminSettingsPanel", () => ({
	AdminSettingsSection: ({
		title,
		children,
	}: {
		title: string;
		description?: string;
		children: React.ReactNode;
	}) => (
		<div data-testid={`section-${title.toLowerCase()}`}>
			<h3>{title}</h3>
			{children}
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
		...overrides,
	} as Place;
}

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

describe("GeneralTab", () => {
	const onSaved = vi.fn();
	const sitePlace = createMockPlace({
		_id: "site-1",
		type: "Site",
		name: "HQ Site",
		parent_id: null,
	});
	const buildingPlace = createMockPlace();
	const allPlaces: Place[] = [sitePlace, buildingPlace];

	beforeEach(() => {
		vi.clearAllMocks();
		mockPlacesUpdate.mockResolvedValue(buildingPlace);
	});

	describe("Rendering", () => {
		it("should show name input with current value", () => {
			renderWithProviders(
				<GeneralTab place={buildingPlace} places={allPlaces} onSaved={onSaved} />,
			);

			const input = screen.getByLabelText("Name") as HTMLInputElement;
			expect(input.value).toBe("Test Building");
		});

		it("should show disable checkbox", () => {
			renderWithProviders(
				<GeneralTab place={buildingPlace} places={allPlaces} onSaved={onSaved} />,
			);

			expect(screen.getByText("Disable and hide")).toBeInTheDocument();
		});

		it("should show place type icon area", () => {
			renderWithProviders(
				<GeneralTab place={buildingPlace} places={allPlaces} onSaved={onSaved} />,
			);

			const svgs = document.querySelectorAll("svg[aria-hidden='true']");
			expect(svgs.length).toBeGreaterThan(0);
		});
	});

	describe("Name editing", () => {
		it("should show footer when name is changed", () => {
			renderWithProviders(
				<GeneralTab place={buildingPlace} places={allPlaces} onSaved={onSaved} />,
			);

			const input = screen.getByLabelText("Name");
			fireEvent.change(input, { target: { value: "New Name" } });

			expect(screen.getByText("Save Changes")).toBeInTheDocument();
			expect(screen.getByText("Discard")).toBeInTheDocument();
		});

		it("should hide footer when name is reset to original", () => {
			renderWithProviders(
				<GeneralTab place={buildingPlace} places={allPlaces} onSaved={onSaved} />,
			);

			const input = screen.getByLabelText("Name");
			fireEvent.change(input, { target: { value: "New Name" } });
			expect(screen.getByText("Save Changes")).toBeInTheDocument();

			fireEvent.change(input, { target: { value: "Test Building" } });
			expect(screen.queryByText("Save Changes")).not.toBeInTheDocument();
		});

		it("should disable save button when name is empty", () => {
			renderWithProviders(
				<GeneralTab place={buildingPlace} places={allPlaces} onSaved={onSaved} />,
			);

			const input = screen.getByLabelText("Name");
			fireEvent.change(input, { target: { value: "" } });

			const saveBtn = screen.getByText("Save Changes");
			expect(saveBtn).toBeDisabled();
		});

		it("should send only changed fields on save", async () => {
			renderWithProviders(
				<GeneralTab place={buildingPlace} places={allPlaces} onSaved={onSaved} />,
			);

			const input = screen.getByLabelText("Name");
			fireEvent.change(input, {
				target: { value: "Renamed Building" },
			});
			fireEvent.click(screen.getByText("Save Changes"));

			await waitFor(() => {
				expect(mockPlacesUpdate).toHaveBeenCalledWith("place-1", {
					name: "Renamed Building",
				});
			});
		});
	});

	describe("Disabled state", () => {
		it("should show inherited disabled banner from parent", () => {
			const hiddenSite = createMockPlace({
				_id: "site-1",
				type: "Site",
				name: "HQ Site",
				parent_id: null,
				is_hidden: true,
			});
			const places = [hiddenSite, buildingPlace];

			renderWithProviders(<GeneralTab place={buildingPlace} places={places} onSaved={onSaved} />);

			expect(screen.getByText(/Inherited/)).toBeInTheDocument();
			expect(screen.getByText(/HQ Site/)).toBeInTheDocument();
		});

		it("should show effects list when directly disabled", () => {
			const disabledBuilding = createMockPlace({
				is_hidden: true,
				is_available: false,
			});

			renderWithProviders(
				<GeneralTab
					place={disabledBuilding}
					places={[sitePlace, disabledBuilding]}
					onSaved={onSaved}
				/>,
			);

			expect(screen.getByText(/What happens when disabled/)).toBeInTheDocument();
		});

		it("should disable checkbox when disabled is inherited", () => {
			const hiddenSite = createMockPlace({
				_id: "site-1",
				type: "Site",
				name: "HQ Site",
				parent_id: null,
				is_hidden: true,
			});

			renderWithProviders(
				<GeneralTab place={buildingPlace} places={[hiddenSite, buildingPlace]} onSaved={onSaved} />,
			);

			const checkbox = document.querySelector('input[type="checkbox"]');
			expect(checkbox).toBeDisabled();
		});
	});

	describe("Save/Discard", () => {
		it("should call API on save and trigger onSaved callback", async () => {
			renderWithProviders(
				<GeneralTab place={buildingPlace} places={allPlaces} onSaved={onSaved} />,
			);

			const input = screen.getByLabelText("Name");
			fireEvent.change(input, { target: { value: "Updated" } });
			fireEvent.click(screen.getByText("Save Changes"));

			await waitFor(() => {
				expect(mockPlacesUpdate).toHaveBeenCalled();
			});

			await waitFor(() => {
				expect(onSaved).toHaveBeenCalled();
			});
		});

		it("should discard all changes", () => {
			renderWithProviders(
				<GeneralTab place={buildingPlace} places={allPlaces} onSaved={onSaved} />,
			);

			const input = screen.getByLabelText("Name") as HTMLInputElement;
			fireEvent.change(input, { target: { value: "Changed" } });
			expect(screen.getByText("Save Changes")).toBeInTheDocument();

			fireEvent.click(screen.getByText("Discard"));

			expect(screen.queryByText("Save Changes")).not.toBeInTheDocument();
			expect(input.value).toBe("Test Building");
		});
	});
});
