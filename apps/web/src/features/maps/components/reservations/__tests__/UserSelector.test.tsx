/**
 * Tests for UserSelector Component
 *
 * Tests the search-and-select user component for delegate booking.
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserSelector } from "../UserSelector";

// Mock the API
const mockSearch = vi.fn();
const mockList = vi.fn();
const mockGetById = vi.fn();

vi.mock("@/lib/api", () => ({
	usersApi: {
		search: (...args: unknown[]) => mockSearch(...args),
		list: (...args: unknown[]) => mockList(...args),
		getById: (...args: unknown[]) => mockGetById(...args),
	},
}));

function renderWithProviders(ui: React.ReactElement) {
	const queryClient = new QueryClient({
		defaultOptions: {
			queries: { retry: false },
			mutations: { retry: false },
		},
	});

	return render(<QueryClientProvider client={queryClient}>{ui}</QueryClientProvider>);
}

describe("UserSelector", () => {
	const mockOnChange = vi.fn();
	const currentUserId = "current-user-1";

	const defaultProps = {
		value: null as string | null,
		onChange: mockOnChange,
		currentUserId,
		placeholder: "Search users...",
	};

	const mockUsers = [
		{
			_id: "user-2",
			firstName: "Jane",
			lastName: "Smith",
			email: "jane@example.com",
			name: "Jane Smith",
		},
		{
			_id: "user-3",
			firstName: "Bob",
			lastName: "Wilson",
			email: "bob@example.com",
			name: "Bob Wilson",
		},
		{
			_id: "current-user-1",
			firstName: "Current",
			lastName: "User",
			email: "current@example.com",
			name: "Current User",
		},
	];

	beforeEach(() => {
		vi.clearAllMocks();
		mockList.mockResolvedValue(mockUsers);
		mockSearch.mockResolvedValue(mockUsers);
		mockGetById.mockResolvedValue(mockUsers[0]);
	});

	it("renders search input with placeholder", () => {
		renderWithProviders(<UserSelector {...defaultProps} />);

		expect(screen.getByPlaceholderText("Search users...")).toBeInTheDocument();
	});

	it("dropdown opens on focus with the full roster (browse-first, no min chars)", async () => {
		renderWithProviders(<UserSelector {...defaultProps} />);

		const input = screen.getByPlaceholderText("Search users...");
		fireEvent.focus(input);

		await waitFor(() => {
			expect(screen.getByText("Jane Smith")).toBeInTheDocument();
			expect(screen.getByText("Bob Wilson")).toBeInTheDocument();
		});
	});

	it("typing filters the roster client-side", async () => {
		renderWithProviders(<UserSelector {...defaultProps} />);

		const input = screen.getByPlaceholderText("Search users...");
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "Ja" } });

		await waitFor(() => {
			expect(screen.getByText("Jane Smith")).toBeInTheDocument();
		});
		expect(screen.queryByText("Bob Wilson")).not.toBeInTheDocument();
	});

	it("results show name and email", async () => {
		renderWithProviders(<UserSelector {...defaultProps} />);

		const input = screen.getByPlaceholderText("Search users...");
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "Ja" } });

		await waitFor(() => {
			expect(screen.getByText("Jane Smith")).toBeInTheDocument();
			expect(screen.getByText("jane@example.com")).toBeInTheDocument();
		});
	});

	it("current user filtered out of results", async () => {
		renderWithProviders(<UserSelector {...defaultProps} />);

		const input = screen.getByPlaceholderText("Search users...");
		fireEvent.focus(input);

		await waitFor(() => {
			expect(screen.getByText("Jane Smith")).toBeInTheDocument();
		});
		expect(screen.queryByText("Current User")).not.toBeInTheDocument();
	});

	it("clicking user calls onChange with userId", async () => {
		renderWithProviders(<UserSelector {...defaultProps} />);

		const input = screen.getByPlaceholderText("Search users...");
		fireEvent.focus(input);

		await waitFor(() => {
			expect(screen.getByText("Jane Smith")).toBeInTheDocument();
		});

		fireEvent.click(screen.getByText("Jane Smith"));

		expect(mockOnChange).toHaveBeenCalledWith("user-2");
	});

	it("selected user shows name and clear button", async () => {
		renderWithProviders(<UserSelector {...defaultProps} value="user-2" />);

		await waitFor(() => {
			expect(screen.getByText("Jane Smith")).toBeInTheDocument();
		});

		expect(screen.getByRole("button", { name: /clear selection/i })).toBeInTheDocument();
	});

	it("clear button resets to search input", async () => {
		renderWithProviders(<UserSelector {...defaultProps} value="user-2" />);

		await waitFor(() => {
			expect(screen.getByText("Jane Smith")).toBeInTheDocument();
		});

		fireEvent.click(screen.getByRole("button", { name: /clear selection/i }));

		expect(mockOnChange).toHaveBeenCalledWith(null);
	});

	it('"No matching people" when the filter matches nobody', async () => {
		renderWithProviders(<UserSelector {...defaultProps} />);

		const input = screen.getByPlaceholderText("Search users...");
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "zzz" } });

		await waitFor(() => {
			expect(screen.getByText("No matching people")).toBeInTheDocument();
		});
	});

	it("display name fallback: firstName+lastName", async () => {
		mockGetById.mockResolvedValue({
			_id: "user-2",
			firstName: "Jane",
			lastName: "Smith",
			email: "jane@example.com",
		});

		renderWithProviders(<UserSelector {...defaultProps} value="user-2" />);

		await waitFor(() => {
			expect(screen.getByText("Jane Smith")).toBeInTheDocument();
		});
	});
});
