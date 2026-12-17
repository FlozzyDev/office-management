import { QueryClient } from "@tanstack/react-query";
import { describe, expect, it, vi } from "vitest";
import { RESERVATION_QUERY_PREFIXES, invalidateReservationQueries } from "../query-keys";

describe("invalidateReservationQueries", () => {
	it("invalidates every reservation-derived prefix once", async () => {
		const queryClient = new QueryClient();
		const spy = vi.spyOn(queryClient, "invalidateQueries").mockResolvedValue(undefined);

		await invalidateReservationQueries(queryClient);

		expect(spy).toHaveBeenCalledTimes(RESERVATION_QUERY_PREFIXES.length);
		for (const prefix of RESERVATION_QUERY_PREFIXES) {
			expect(spy).toHaveBeenCalledWith({ queryKey: [...prefix] });
		}
	});

	it("prefix-matches the map viewer's by-place query so the node refetches", async () => {
		const queryClient = new QueryClient();
		const mapKey = ["reservations", "by-place", "floor-1", "2026-09-08"];
		const accessKey = ["spaceViewerAccess", "floor-1", "2026-09-08"];
		queryClient.setQueryData(mapKey, []);
		queryClient.setQueryData(accessKey, {});

		await invalidateReservationQueries(queryClient);

		expect(queryClient.getQueryState(mapKey)?.isInvalidated).toBe(true);
		expect(queryClient.getQueryState(accessKey)?.isInvalidated).toBe(true);
	});
});
