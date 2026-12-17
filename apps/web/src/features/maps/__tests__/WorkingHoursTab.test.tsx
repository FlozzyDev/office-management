/**
 * Tests for WorkingHoursTab Component
 *
 * Tests schedule editing, exception management, draft state,
 * and the critical save-entire-config behavior.
 */

import type { Place, WorkingHoursConfig } from "@/lib/api";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { WorkingHoursTab } from "../components/detail/settings-tabs/WorkingHoursTab";

// Mock the API
const mockGetWorkingHours = vi.fn();
const mockUpdateWorkingHours = vi.fn();

vi.mock("@/lib/api", () => ({
	placesApi: {
		getWorkingHours: (id: string) => mockGetWorkingHours(id),
		updateWorkingHours: (id: string, config: unknown) => mockUpdateWorkingHours(id, config),
	},
}));

// Mock sonner toast
vi.mock("sonner", () => ({
	toast: {
		success: vi.fn(),
		error: vi.fn(),
	},
}));

// Mock child components — paths are relative to THIS test file location
vi.mock("../components/settings/WorkingHoursEditor", () => ({
	WorkingHoursEditor: ({
		config,
		inheritedFrom,
		isSite,
		alwaysInherits,
		onChange,
		parentConfig,
	}: {
		config: WorkingHoursConfig | undefined;
		inheritedFrom: unknown;
		isSite: boolean;
		alwaysInherits?: boolean;
		onChange: (update: Partial<WorkingHoursConfig>) => void;
		parentConfig: WorkingHoursConfig | undefined;
		isSaving: boolean;
	}) => (
		<div data-testid="working-hours-editor">
			<span data-testid="editor-timezone">{config?.timezone}</span>
			<span data-testid="editor-parent-monday">{parentConfig?.schedule?.monday.start}</span>
			<span data-testid="editor-is-site">{String(isSite)}</span>
			<span data-testid="editor-always-inherits">{String(!!alwaysInherits)}</span>
			{inheritedFrom && <span data-testid="editor-inherited">inherited</span>}
			<button
				data-testid="change-timezone"
				type="button"
				onClick={() => onChange({ timezone: "Europe/London" })}
			>
				Change TZ
			</button>
			<button
				data-testid="toggle-inherits"
				type="button"
				onClick={() => onChange({ inherits: false })}
			>
				Stop Inheriting
			</button>
		</div>
	),
}));

vi.mock("../components/settings/ExceptionsEditor", () => ({
	ExceptionsEditor: ({
		exceptions,
		onAdd,
		onRemove,
		readOnly,
	}: {
		readOnly?: boolean;
		exceptions: unknown[];
		onAdd: (exc: unknown) => void;
		onRemove: (date: string) => void;
		isLoading: boolean;
	}) => (
		<div data-testid="exceptions-editor">
			<span data-testid="exception-count">{exceptions.length}</span>
			<span data-testid="exceptions-read-only">{String(!!readOnly)}</span>
			<button
				data-testid="add-exception"
				type="button"
				onClick={() =>
					onAdd({
						date: "2025-12-25",
						type: "closed",
						description: "Christmas",
					})
				}
			>
				Add
			</button>
			<button data-testid="remove-exception" type="button" onClick={() => onRemove("2025-12-25")}>
				Remove
			</button>
		</div>
	),
}));

// Mock useWorkingHours hook — the component imports from "@/hooks"
const mockUseWorkingHoursReturn = {
	config: undefined as WorkingHoursConfig | undefined,
	inheritedFrom: null as { _id: string; name: string; type: string } | null,
	isLoading: false,
	error: null,
	refetch: vi.fn(),
};

// Effective hours answered per place id; any other id gets the default return.
const mockHoursByPlace = new Map<string, WorkingHoursConfig>();

vi.mock("@/hooks", async (importOriginal) => {
	const actual = (await importOriginal()) as Record<string, unknown>;
	return {
		...actual,
		useWorkingHours: (placeId: string | undefined) => {
			const config = placeId ? mockHoursByPlace.get(placeId) : undefined;
			return config ? { ...mockUseWorkingHoursReturn, config } : mockUseWorkingHoursReturn;
		},
	};
});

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

const defaultConfig: WorkingHoursConfig = {
	timezone: "America/New_York",
	inherits: false,
	schedule: {
		sunday: { isOpen: false },
		monday: { isOpen: true, start: "08:00", end: "18:00" },
		tuesday: { isOpen: true, start: "08:00", end: "18:00" },
		wednesday: { isOpen: true, start: "08:00", end: "18:00" },
		thursday: { isOpen: true, start: "08:00", end: "18:00" },
		friday: { isOpen: true, start: "08:00", end: "18:00" },
		saturday: { isOpen: false },
	},
	exceptions: [],
};

function createQueryClient() {
	return new QueryClient({
		defaultOptions: {
			queries: { retry: false },
			mutations: { retry: false },
		},
	});
}

function renderWithProviders(ui: React.ReactElement, queryClient = createQueryClient()) {
	return render(
		<MemoryRouter>
			<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>
		</MemoryRouter>,
	);
}

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe("WorkingHoursTab", () => {
	const place = createMockPlace();

	beforeEach(() => {
		vi.clearAllMocks();
		mockHoursByPlace.clear();
		// Set default return for useWorkingHours
		mockUseWorkingHoursReturn.config = defaultConfig;
		mockUseWorkingHoursReturn.inheritedFrom = null;
		mockUseWorkingHoursReturn.isLoading = false;
		mockUseWorkingHoursReturn.error = null;
		mockUpdateWorkingHours.mockResolvedValue({ success: true });
	});

	describe("Loading", () => {
		it("should show spinner while fetching", () => {
			mockUseWorkingHoursReturn.config = undefined;
			mockUseWorkingHoursReturn.isLoading = true;

			renderWithProviders(<WorkingHoursTab place={place} />);

			expect(document.querySelector(".animate-spin")).toBeInTheDocument();
		});
	});

	describe("Rendering", () => {
		it("should render the working hours editor with config", () => {
			renderWithProviders(<WorkingHoursTab place={place} />);

			expect(screen.getByTestId("working-hours-editor")).toBeInTheDocument();
			expect(screen.getByTestId("editor-timezone")).toHaveTextContent("America/New_York");
		});

		it("should render exceptions editor", () => {
			renderWithProviders(<WorkingHoursTab place={place} />);

			expect(screen.getByTestId("exceptions-editor")).toBeInTheDocument();
			expect(screen.getByTestId("exception-count")).toHaveTextContent("0");
		});

		it("should not show footer when no changes", () => {
			renderWithProviders(<WorkingHoursTab place={place} />);

			expect(screen.queryByText("Save Changes")).not.toBeInTheDocument();
			expect(screen.queryByText("Discard")).not.toBeInTheDocument();
		});
	});

	describe("Draft state", () => {
		it("should show footer when draft differs from server", () => {
			renderWithProviders(<WorkingHoursTab place={place} />);

			fireEvent.click(screen.getByTestId("change-timezone"));

			expect(screen.getByText("Save Changes")).toBeInTheDocument();
			expect(screen.getByText("Discard")).toBeInTheDocument();
		});

		it("should reset to server state when discard is clicked", () => {
			renderWithProviders(<WorkingHoursTab place={place} />);

			fireEvent.click(screen.getByTestId("change-timezone"));
			expect(screen.getByText("Save Changes")).toBeInTheDocument();

			fireEvent.click(screen.getByText("Discard"));

			expect(screen.queryByText("Save Changes")).not.toBeInTheDocument();
		});

		it("should strip timezone from save payload for non-Site places", async () => {
			renderWithProviders(<WorkingHoursTab place={place} />);

			fireEvent.click(screen.getByTestId("change-timezone"));
			fireEvent.click(screen.getByText("Save Changes"));

			await waitFor(() => {
				expect(mockUpdateWorkingHours).toHaveBeenCalledWith(
					"place-1",
					expect.objectContaining({
						schedule: expect.any(Object),
					}),
				);
				// Timezone should NOT be in the payload for a Building
				const callArgs = mockUpdateWorkingHours.mock.calls[0][1];
				expect(callArgs).not.toHaveProperty("timezone");
			});
		});

		it("should include timezone in save payload for Site places", async () => {
			const sitePlace = createMockPlace({
				_id: "site-1",
				type: "Site",
				name: "HQ",
				parent_id: null,
			});

			renderWithProviders(<WorkingHoursTab place={sitePlace} />);

			fireEvent.click(screen.getByTestId("change-timezone"));
			fireEvent.click(screen.getByText("Save Changes"));

			await waitFor(() => {
				expect(mockUpdateWorkingHours).toHaveBeenCalledWith(
					"site-1",
					expect.objectContaining({
						timezone: "Europe/London",
						schedule: expect.any(Object),
					}),
				);
			});
		});
	});

	describe("Inheritance", () => {
		it("should pass isSite=false for non-Site places", () => {
			renderWithProviders(<WorkingHoursTab place={place} />);

			expect(screen.getByTestId("editor-is-site")).toHaveTextContent("false");
		});

		it("should pass isSite=true for Site places", () => {
			const sitePlace = createMockPlace({
				_id: "site-1",
				type: "Site",
				name: "HQ",
				parent_id: null,
			});

			renderWithProviders(<WorkingHoursTab place={sitePlace} />);

			expect(screen.getByTestId("editor-is-site")).toHaveTextContent("true");
		});

		it("should show a floor its building's effective hours as the inherited schedule", () => {
			const floor = createMockPlace({
				_id: "floor-1",
				type: "Floor",
				name: "Level 2",
				parent_id: "building-1",
			});
			mockHoursByPlace.set("building-1", {
				...defaultConfig,
				schedule: defaultConfig.schedule && {
					...defaultConfig.schedule,
					monday: { isOpen: true, start: "07:00", end: "20:00" },
				},
			});

			renderWithProviders(<WorkingHoursTab place={floor} />);

			expect(screen.getByTestId("editor-parent-monday")).toHaveTextContent("07:00");
		});

		it("should give a floor a read-only view that cannot be saved", () => {
			const floor = createMockPlace({
				_id: "floor-1",
				type: "Floor",
				name: "Level 2",
				parent_id: "building-1",
			});
			mockUseWorkingHoursReturn.config = {
				...defaultConfig,
				inherits: true,
				exceptions: [{ date: "2026-12-25", type: "closed", description: "Christmas" }],
			};
			mockUseWorkingHoursReturn.inheritedFrom = {
				_id: "building-1",
				name: "Tower",
				type: "Building",
			};

			renderWithProviders(<WorkingHoursTab place={floor} />);

			expect(screen.getByTestId("editor-always-inherits")).toHaveTextContent("true");
			expect(screen.getByTestId("editor-inherited")).toBeInTheDocument();
			expect(screen.getByTestId("exceptions-read-only")).toHaveTextContent("true");
			expect(screen.getByTestId("exception-count")).toHaveTextContent("1");

			fireEvent.click(screen.getByTestId("toggle-inherits"));
			fireEvent.click(screen.getByTestId("add-exception"));

			expect(screen.queryByText("Save Changes")).not.toBeInTheDocument();
			expect(screen.getByTestId("exception-count")).toHaveTextContent("1");
			expect(mockUpdateWorkingHours).not.toHaveBeenCalled();
		});

		it("should keep the inherit switch and the editors for a building", () => {
			renderWithProviders(<WorkingHoursTab place={place} />);

			expect(screen.getByTestId("editor-always-inherits")).toHaveTextContent("false");
			expect(screen.getByTestId("exceptions-read-only")).toHaveTextContent("false");

			fireEvent.click(screen.getByTestId("add-exception"));

			expect(screen.getByTestId("exception-count")).toHaveTextContent("1");
			expect(screen.getByText("Save Changes")).toBeInTheDocument();
		});

		it("should refresh every place's effective hours after a save", async () => {
			const queryClient = createQueryClient();
			queryClient.setQueryData(["working-hours", "floor-under-place-1"], {
				config: defaultConfig,
				inheritedFrom: null,
			});

			renderWithProviders(<WorkingHoursTab place={place} />, queryClient);

			fireEvent.click(screen.getByTestId("change-timezone"));
			fireEvent.click(screen.getByText("Save Changes"));

			await waitFor(() => {
				expect(
					queryClient.getQueryState(["working-hours", "floor-under-place-1"])?.isInvalidated,
				).toBe(true);
			});
		});
	});

	describe("Exceptions", () => {
		it("should update draft locally when adding exception (no API call)", () => {
			renderWithProviders(<WorkingHoursTab place={place} />);

			fireEvent.click(screen.getByTestId("add-exception"));

			expect(screen.getByTestId("exception-count")).toHaveTextContent("1");
			expect(screen.getByText("Save Changes")).toBeInTheDocument();
			expect(mockUpdateWorkingHours).not.toHaveBeenCalled();
		});

		it("should dedup exceptions by date", () => {
			renderWithProviders(<WorkingHoursTab place={place} />);

			fireEvent.click(screen.getByTestId("add-exception"));
			fireEvent.click(screen.getByTestId("add-exception"));

			expect(screen.getByTestId("exception-count")).toHaveTextContent("1");
		});

		it("should remove exception from draft", () => {
			renderWithProviders(<WorkingHoursTab place={place} />);

			fireEvent.click(screen.getByTestId("add-exception"));
			expect(screen.getByTestId("exception-count")).toHaveTextContent("1");

			fireEvent.click(screen.getByTestId("remove-exception"));
			expect(screen.getByTestId("exception-count")).toHaveTextContent("0");
		});
	});
});
