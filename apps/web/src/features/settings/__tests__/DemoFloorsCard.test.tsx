import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { DemoFloorsCard } from "../components/organization/DemoFloorsCard";

const loadDemoFloors = vi.fn();
const success = vi.fn();
const error = vi.fn();

vi.mock("@/lib/api", () => ({ settingsApi: { loadDemoFloors: () => loadDemoFloors() } }));
vi.mock("sonner", () => ({
	toast: { success: (m: string) => success(m), error: (m: string) => error(m) },
}));

function renderCard() {
	return render(
		<QueryClientProvider client={new QueryClient()}>
			<DemoFloorsCard />
		</QueryClientProvider>,
	);
}

describe("DemoFloorsCard", () => {
	beforeEach(() => {
		loadDemoFloors.mockReset();
		success.mockReset();
		error.mockReset();
	});

	it("loads the demo floors and says how many were added", async () => {
		loadDemoFloors.mockResolvedValue({
			site: { _id: "s", name: "Demo Office" },
			floors: [
				{ _id: "a", name: "1", imported: true },
				{ _id: "b", name: "2", imported: true },
			],
		});
		renderCard();
		fireEvent.click(screen.getByRole("button", { name: /load/i }));
		await waitFor(() =>
			expect(success).toHaveBeenCalledWith('Added 2 demo floors under "Demo Office"'),
		);
	});

	it("says so when the floors are already there", async () => {
		loadDemoFloors.mockResolvedValue({
			site: { _id: "s", name: "Demo Office" },
			floors: [{ _id: "a", name: "1", imported: false }],
		});
		renderCard();
		fireEvent.click(screen.getByRole("button", { name: /load/i }));
		await waitFor(() =>
			expect(success).toHaveBeenCalledWith('The demo floors are already in "Demo Office"'),
		);
	});

	it("shows the error when loading fails", async () => {
		loadDemoFloors.mockRejectedValue(new Error("Forbidden"));
		renderCard();
		fireEvent.click(screen.getByRole("button", { name: /load/i }));
		await waitFor(() => expect(error).toHaveBeenCalledWith("Forbidden"));
	});
});
