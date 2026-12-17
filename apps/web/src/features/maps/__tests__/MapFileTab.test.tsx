import type { Place } from "@/lib/api";
import { ApiError } from "@/lib/api/client";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { MapFileTab } from "../components/detail/settings-tabs/MapFileTab";

const api = vi.hoisted(() => ({ importFile: vi.fn(), getTrace: vi.fn() }));

vi.mock("@/lib/api", async (importOriginal) => ({
	...(await importOriginal<typeof import("@/lib/api")>()),
	mapsApi: { importFile: api.importFile },
	tracesApi: { getByPlaceId: api.getTrace },
}));

const FLOOR = { _id: "floor-1", type: "Floor", name: "Level 2" } as Place;

const counts = (created: number, deleted = 0) => ({ created, updated: 0, deleted });

const SUMMARY = {
	spaces: counts(26, 3),
	objects: counts(12),
	icons: counts(7),
	labels: counts(0, 1),
	cancelledReservations: 2,
	affectedUsers: 1,
};

function mapFile(text = '{"format":"shell-map/1.0"}') {
	return Object.assign(new File([text], "map.json", { type: "application/json" }), {
		text: async () => text,
	});
}

function setup() {
	const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
	const invalidate = vi.spyOn(queryClient, "invalidateQueries");
	render(
		<QueryClientProvider client={queryClient}>
			<MapFileTab place={FLOOR} />
		</QueryClientProvider>,
	);
	return { invalidate };
}

function choose(file: File) {
	fireEvent.change(screen.getByLabelText("Map file"), { target: { files: [file] } });
}

describe("MapFileTab", () => {
	beforeEach(() => {
		vi.clearAllMocks();
		api.getTrace.mockResolvedValue({ error: "Trace not found" });
	});

	it("imports into an empty floor, shows the counts and refreshes the map", async () => {
		api.importFile.mockResolvedValue({ floor: {}, ids: {}, summary: SUMMARY });
		const { invalidate } = setup();

		expect(screen.getByRole("button", { name: "Import" })).toBeDisabled();
		choose(mapFile());
		fireEvent.click(screen.getByRole("button", { name: "Import" }));

		expect(await screen.findByText("Map imported.")).toBeInTheDocument();
		expect(api.importFile).toHaveBeenCalledWith("floor-1", { format: "shell-map/1.0" });
		expect(screen.getByText("Created: 26 spaces, 12 objects, 7 icons.")).toBeInTheDocument();
		expect(
			screen.getByText("Removed: 3 spaces, 0 objects, 0 icons, 1 label; 2 reservations cancelled."),
		).toBeInTheDocument();
		await waitFor(() => expect(invalidate).toHaveBeenCalledWith({ queryKey: ["trace"] }));
		expect(invalidate).toHaveBeenCalledWith({ queryKey: ["spaces"] });
	});

	it("asks before replacing a floor that has a map", async () => {
		api.getTrace.mockResolvedValue({ _id: "t", place_id: "floor-1", foundation: { vertices: [] } });
		api.importFile.mockResolvedValue({ floor: {}, ids: {}, summary: SUMMARY });
		setup();

		const replace = await screen.findByRole("button", { name: "Replace floor" });
		choose(mapFile());
		fireEvent.click(replace);
		expect(await screen.findByText("Replace floor?")).toBeInTheDocument();
		expect(api.importFile).not.toHaveBeenCalled();

		const buttons = screen.getAllByRole("button", { name: "Replace floor" });
		fireEvent.click(buttons[buttons.length - 1] as HTMLElement);
		expect(await screen.findByText("Map imported.")).toBeInTheDocument();
		expect(api.importFile).toHaveBeenCalledTimes(1);
	});

	it("lists the reasons the API refused the file", async () => {
		api.importFile.mockRejectedValue(
			new ApiError(400, "The map cannot be imported.", {
				error: "The map cannot be imported.",
				details: ['i1: unknown template "desk/missing"', 'i2: unknown template "desk/gone"'],
			}),
		);
		setup();

		choose(mapFile());
		fireEvent.click(screen.getByRole("button", { name: "Import" }));

		expect(await screen.findByText("The map cannot be imported.")).toBeInTheDocument();
		expect(screen.getByText('i1: unknown template "desk/missing"')).toBeInTheDocument();
		expect(screen.getByText('i2: unknown template "desk/gone"')).toBeInTheDocument();
		expect(screen.queryByText("Map imported.")).not.toBeInTheDocument();
	});

	it("refuses a file that is not JSON without calling the API", async () => {
		setup();
		choose(mapFile("not json {"));
		fireEvent.click(screen.getByRole("button", { name: "Import" }));

		expect(await screen.findByText("map.json is not a JSON file.")).toBeInTheDocument();
		expect(api.importFile).not.toHaveBeenCalled();
	});
});
