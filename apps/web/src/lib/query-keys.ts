import type { QueryClient } from "@tanstack/react-query";

/**
 * Every query prefix that is derived from reservation data. Each entry is a
 * PREFIX — TanStack matches `["reservations"]` against
 * `["reservations", "by-place", placeId, date]`, so the map, the dashboard, the
 * admin reservations table, the check-in banner, the daily-status pills, the
 * viewer-access verdicts and Who's In all refetch from one call.
 *
 * Invalidating a prefix with no mounted query is free (it is only marked stale),
 * so mutation sites never need to know which screens are open.
 */
export const RESERVATION_QUERY_PREFIXES: readonly (readonly string[])[] = [
	["reservations"],
	["my-reservations"],
	["admin-reservations"],
	["checkin-due"],
	["my-status"],
	["spaceViewerAccess"],
	["whos-in"],
];

/**
 * Call after ANY reservation mutation (create / edit / cancel / check-in /
 * check-out / reassign). Never invalidate reservation keys
 * inline — a hand-written key that doesn't prefix-match the map's query is how
 * "book a desk, node doesn't update until hard refresh" happened.
 */
export function invalidateReservationQueries(queryClient: QueryClient): Promise<void> {
	return Promise.all(
		RESERVATION_QUERY_PREFIXES.map((queryKey) =>
			queryClient.invalidateQueries({ queryKey: [...queryKey] }),
		),
	).then(() => undefined);
}
