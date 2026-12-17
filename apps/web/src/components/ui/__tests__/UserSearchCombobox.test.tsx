/**
 * Tests for UserSearchCombobox — focused on the browse-first mode
 * (roster preloaded, opens on focus, client-side filtering).
 */

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { UserSearchCombobox } from "../UserSearchCombobox";

const mockSearch = vi.fn();
const mockList = vi.fn();

vi.mock("@/lib/api", () => ({
	usersApi: {
		search: (...args: unknown[]) => mockSearch(...args),
		list: (...args: unknown[]) => mockList(...args),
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

const roster = [
	{ _id: "u-zoe", name: "Zoe Adams", email: "zoe@example.com" },
	{ _id: "u-amy", name: "Amy Brown", email: "amy@example.com" },
	{ _id: "u-bob", name: "Bob Wilson", email: "bob.w@example.com" },
];

describe("UserSearchCombobox — browseFirst", () => {
	const onSelect = vi.fn();

	beforeEach(() => {
		vi.clearAllMocks();
		mockList.mockResolvedValue(roster);
		mockSearch.mockResolvedValue([]);
	});

	it("opens on focus with the full roster, alphabetically sorted", async () => {
		renderWithProviders(
			<UserSearchCombobox browseFirst onSelect={onSelect} placeholder="Search people..." />,
		);

		fireEvent.focus(screen.getByPlaceholderText("Search people..."));

		await waitFor(() => {
			expect(screen.getByText("Amy Brown")).toBeInTheDocument();
		});
		const names = screen
			.getAllByRole("button")
			.map((b) => b.textContent ?? "")
			.filter((t) => t.length > 0);
		expect(names[0]).toContain("Amy Brown");
		expect(names[1]).toContain("Bob Wilson");
		expect(names[2]).toContain("Zoe Adams");
	});

	it("filters by name and email substring, without calling the search API", async () => {
		renderWithProviders(
			<UserSearchCombobox browseFirst onSelect={onSelect} placeholder="Search people..." />,
		);

		const input = screen.getByPlaceholderText("Search people...");
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "ZoE" } });

		await waitFor(() => {
			expect(screen.getByText("Zoe Adams")).toBeInTheDocument();
		});
		expect(screen.queryByText("Amy Brown")).not.toBeInTheDocument();

		// Email substring match
		fireEvent.change(input, { target: { value: "bob.w@" } });
		await waitFor(() => {
			expect(screen.getByText("Bob Wilson")).toBeInTheDocument();
		});
		expect(screen.queryByText("Zoe Adams")).not.toBeInTheDocument();

		expect(mockSearch).not.toHaveBeenCalled();
	});

	it("hides excluded user ids", async () => {
		renderWithProviders(
			<UserSearchCombobox
				browseFirst
				onSelect={onSelect}
				excludeUserIds={["u-amy"]}
				placeholder="Search people..."
			/>,
		);

		fireEvent.focus(screen.getByPlaceholderText("Search people..."));

		await waitFor(() => {
			expect(screen.getByText("Zoe Adams")).toBeInTheDocument();
		});
		expect(screen.queryByText("Amy Brown")).not.toBeInTheDocument();
	});

	it("shows the empty state when nothing matches", async () => {
		renderWithProviders(
			<UserSearchCombobox browseFirst onSelect={onSelect} placeholder="Search people..." />,
		);

		const input = screen.getByPlaceholderText("Search people...");
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "nobody-matches" } });

		await waitFor(() => {
			expect(screen.getByText("No matching people")).toBeInTheDocument();
		});
	});

	it("select fires onSelect, clears the input, closes; re-focus reopens the roster", async () => {
		renderWithProviders(
			<UserSearchCombobox browseFirst onSelect={onSelect} placeholder="Search people..." />,
		);

		const input = screen.getByPlaceholderText("Search people...");
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "Zoe" } });

		await waitFor(() => {
			expect(screen.getByText("Zoe Adams")).toBeInTheDocument();
		});
		fireEvent.click(screen.getByText("Zoe Adams"));

		expect(onSelect).toHaveBeenCalledWith(
			expect.objectContaining({ _id: "u-zoe", email: "zoe@example.com" }),
		);
		expect((input as HTMLInputElement).value).toBe("");
		expect(screen.queryByText("Bob Wilson")).not.toBeInTheDocument();

		fireEvent.focus(input);
		await waitFor(() => {
			expect(screen.getByText("Bob Wilson")).toBeInTheDocument();
		});
	});

	it("regression: default (server-search) mode stays closed below minChars and never loads the roster", async () => {
		renderWithProviders(<UserSearchCombobox onSelect={onSelect} placeholder="Search people..." />);

		const input = screen.getByPlaceholderText("Search people...");
		fireEvent.focus(input);
		fireEvent.change(input, { target: { value: "Z" } });

		expect(screen.queryByText("Zoe Adams")).not.toBeInTheDocument();
		expect(mockList).not.toHaveBeenCalled();
	});
});
