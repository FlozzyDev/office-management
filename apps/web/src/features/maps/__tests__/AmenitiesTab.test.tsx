/**
 * Tests for AmenitiesTab Component
 *
 * Tests amenity listing, CRUD operations, usage counting,
 * expand/collapse editing, and confirmation dialogs.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { AmenitiesTab } from "../components/detail/settings-tabs/AmenitiesTab";

// Mock the API
const mockAmenitiesList = vi.fn();
const mockAmenitiesCreate = vi.fn();
const mockAmenitiesUpdate = vi.fn();
const mockAmenitiesDelete = vi.fn();
const mockSpacesList = vi.fn();

vi.mock("@/lib/api", () => ({
	amenitiesApi: {
		list: () => mockAmenitiesList(),
		create: (data: unknown) => mockAmenitiesCreate(data),
		update: (id: string, data: unknown) => mockAmenitiesUpdate(id, data),
		delete: (id: string) => mockAmenitiesDelete(id),
	},
	spacesApi: {
		list: () => mockSpacesList(),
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

// Mock lucide-react icons
vi.mock("lucide-react", () => ({
	Sparkles: (props: Record<string, unknown>) => <svg data-testid="sparkles-icon" {...props} />,
	Trash2: (props: Record<string, unknown>) => <svg data-testid="trash-icon" {...props} />,
	ChevronDown: (props: Record<string, unknown>) => <svg data-testid="chevron-icon" {...props} />,
	Plus: (props: Record<string, unknown>) => <svg data-testid="plus-icon" {...props} />,
}));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const mockAmenities = [
	{ _id: "am-1", name: "Monitor", description: "24-inch display" },
	{ _id: "am-2", name: "Standing Desk", description: "" },
	{ _id: "am-3", name: "Whiteboard", description: "Wall-mounted whiteboard" },
];

const mockSpaces = [
	{ _id: "s-1", amenity_ids: ["am-1", "am-2"] },
	{ _id: "s-2", amenity_ids: ["am-1"] },
	{ _id: "s-3", amenity_ids: ["am-3"] },
	{ _id: "s-4", amenity_ids: [] },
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

describe("AmenitiesTab", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		mockAmenitiesList.mockResolvedValue(mockAmenities);
		mockSpacesList.mockResolvedValue(mockSpaces);
		mockAmenitiesCreate.mockResolvedValue({
			_id: "am-new",
			name: "New Amenity",
		});
		mockAmenitiesUpdate.mockResolvedValue({ _id: "am-1", name: "Updated" });
		mockAmenitiesDelete.mockResolvedValue({ success: true });
		// Mock window.confirm
		vi.spyOn(window, "confirm").mockReturnValue(true);
	});

	describe("Loading", () => {
		it("should show spinner while loading", () => {
			mockAmenitiesList.mockReturnValue(new Promise(() => {}));

			renderWithProviders(<AmenitiesTab />);

			expect(document.querySelector(".animate-spin")).toBeInTheDocument();
		});
	});

	describe("Empty state", () => {
		it('should show "No amenities" message when list is empty', async () => {
			mockAmenitiesList.mockResolvedValue([]);

			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("No amenities defined yet")).toBeInTheDocument();
			});
		});
	});

	describe("List", () => {
		it("should display amenity names", async () => {
			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("Monitor")).toBeInTheDocument();
			});

			expect(screen.getByText("Standing Desk")).toBeInTheDocument();
			expect(screen.getByText("Whiteboard")).toBeInTheDocument();
		});

		it("should display amenity descriptions", async () => {
			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("24-inch display")).toBeInTheDocument();
			});

			expect(screen.getByText("Wall-mounted whiteboard")).toBeInTheDocument();
		});

		it("should display usage count from spaces", async () => {
			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("Monitor")).toBeInTheDocument();
			});

			// Monitor is used in 2 spaces
			expect(screen.getByText("2 spaces")).toBeInTheDocument();
			// Standing Desk and Whiteboard each used in 1 space
			const oneSpaceElements = screen.getAllByText("1 space");
			expect(oneSpaceElements).toHaveLength(2);
		});

		it("should expand to edit on click", async () => {
			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("Monitor")).toBeInTheDocument();
			});

			// Click on the Monitor row
			fireEvent.click(screen.getByText("Monitor"));

			// Should show edit form with Save/Cancel
			await waitFor(() => {
				expect(screen.getByText("Save")).toBeInTheDocument();
				expect(screen.getByText("Cancel")).toBeInTheDocument();
			});
		});
	});

	describe("Create", () => {
		it("should show create form when Add Amenity is clicked", async () => {
			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("Add Amenity")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByText("Add Amenity"));

			expect(screen.getByLabelText("Name")).toBeInTheDocument();
			expect(screen.getByText("Create")).toBeInTheDocument();
		});

		it("should call API on create submit", async () => {
			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("Add Amenity")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByText("Add Amenity"));

			const nameInput = screen.getByLabelText("Name");
			fireEvent.change(nameInput, { target: { value: "Power Outlet" } });

			fireEvent.click(screen.getByText("Create"));

			await waitFor(() => {
				expect(mockAmenitiesCreate).toHaveBeenCalledWith({
					name: "Power Outlet",
					description: undefined,
				});
			});
		});

		it("should disable Create button when name is empty", async () => {
			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("Add Amenity")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByText("Add Amenity"));

			const createBtn = screen.getByText("Create");
			expect(createBtn).toBeDisabled();
		});
	});

	describe("Update", () => {
		it("should populate edit form with current values", async () => {
			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("Monitor")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByText("Monitor"));

			await waitFor(() => {
				const nameInput = screen.getByDisplayValue("Monitor");
				expect(nameInput).toBeInTheDocument();
			});

			const descInput = screen.getByDisplayValue("24-inch display");
			expect(descInput).toBeInTheDocument();
		});

		it("should call API on save", async () => {
			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("Monitor")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByText("Monitor"));

			await waitFor(() => {
				expect(screen.getByText("Save")).toBeInTheDocument();
			});

			// Change name
			const nameInput = screen.getByDisplayValue("Monitor");
			fireEvent.change(nameInput, { target: { value: "Large Monitor" } });

			fireEvent.click(screen.getByText("Save"));

			await waitFor(() => {
				expect(mockAmenitiesUpdate).toHaveBeenCalledWith("am-1", {
					name: "Large Monitor",
					description: "24-inch display",
				});
			});
		});
	});

	describe("Delete", () => {
		it("should show affected count in confirmation", async () => {
			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("Monitor")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByText("Monitor"));

			await waitFor(() => {
				expect(screen.getByText("Delete")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByText("Delete"));

			// Monitor is used in 2 spaces
			expect(window.confirm).toHaveBeenCalledWith(
				'Delete "Monitor"? It will be removed from 2 spaces.',
			);
		});

		it("should call API after confirmation", async () => {
			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("Monitor")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByText("Monitor"));

			await waitFor(() => {
				expect(screen.getByText("Delete")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByText("Delete"));

			await waitFor(() => {
				expect(mockAmenitiesDelete).toHaveBeenCalledWith("am-1");
			});
		});
	});

	describe("Feedback", () => {
		it("should show success toast on create", async () => {
			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("Add Amenity")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByText("Add Amenity"));

			const nameInput = screen.getByLabelText("Name");
			fireEvent.change(nameInput, { target: { value: "USB-C Hub" } });
			fireEvent.click(screen.getByText("Create"));

			await waitFor(() => {
				expect(mockToastSuccess).toHaveBeenCalledWith("Amenity created");
			});
		});

		it("should show error toast on create failure", async () => {
			mockAmenitiesCreate.mockRejectedValue(new Error("Duplicate amenity name"));

			renderWithProviders(<AmenitiesTab />);

			await waitFor(() => {
				expect(screen.getByText("Add Amenity")).toBeInTheDocument();
			});

			fireEvent.click(screen.getByText("Add Amenity"));

			const nameInput = screen.getByLabelText("Name");
			fireEvent.change(nameInput, { target: { value: "Monitor" } });
			fireEvent.click(screen.getByText("Create"));

			await waitFor(() => {
				expect(mockToastError).toHaveBeenCalledWith("Duplicate amenity name");
			});
		});
	});
});
