import type { ReservationCardData } from "@/components/reservations";
import { parseLocalDate } from "@/lib/utils";
import { useMemo } from "react";
import type { ReservationsUrlState } from "./useReservationsUrlState";

export interface FilteredReservationsResult {
	/** Reservations after all client-side filters applied */
	filteredReservations: ReservationCardData[];
	/** Status tab counts (computed from all transformed data, before filtering) */
	statusCounts: { confirmed: number; tentative: number; cancelled: number };
}

/**
 * Applies client-side filtering to transformed reservations.
 *
 * Filters include:
 * - Status tab (confirmed/tentative/cancelled)
 * - Day-of-week filter
 * - Space type filter (multi-select)
 * - User filter (multi-select)
 * - Text search (space name, user name, title)
 */
export function useReservationFilters(
	transformedReservations: ReservationCardData[],
	urlState: ReservationsUrlState,
): FilteredReservationsResult {
	// ============================================
	// STATUS TAB COUNTS (computed from all loaded data)
	// ============================================

	const statusCounts = useMemo(() => {
		const counts = { confirmed: 0, tentative: 0, cancelled: 0 };
		for (const r of transformedReservations) {
			if (r.status in counts) {
				counts[r.status as keyof typeof counts]++;
			}
		}
		return counts;
	}, [transformedReservations]);

	// ============================================
	// CLIENT-SIDE FILTERING
	// ============================================

	const filteredReservations = useMemo(() => {
		let result = transformedReservations;

		// Filter by active status tab
		result = result.filter((r) => r.status === urlState.status);

		// Filter by selected days
		if (urlState.days.length > 0 && urlState.days.length < 7) {
			result = result.filter((r) => {
				const localDateStr = r.date;
				if (!localDateStr) return true;
				const date = parseLocalDate(localDateStr);
				// Convert JS day (Sun=0) to our index (Mon=0)
				const dayIndex = (date.getDay() + 6) % 7;
				return urlState.days.includes(dayIndex);
			});
		}

		// Filter by space type IDs (multi-select)
		if (urlState.spaceTypeIds.length > 0) {
			result = result.filter((r) => urlState.spaceTypeIds.includes(r.space.space_type_id ?? ""));
		}

		// Filter by user IDs (multi-select)
		if (urlState.userIds.length > 0) {
			result = result.filter((r) => urlState.userIds.includes(r.organizer.user_id ?? ""));
		}

		// Filter by search query
		if (urlState.search) {
			const query = urlState.search.toLowerCase();
			result = result.filter((r) => {
				const spaceName = (r.space.label || r.space.name).toLowerCase();
				const userName = (r.organizer.display_name || r.organizer.email).toLowerCase();
				const title = (r.title || "").toLowerCase();
				return spaceName.includes(query) || userName.includes(query) || title.includes(query);
			});
		}

		return result;
	}, [transformedReservations, urlState]);

	return { filteredReservations, statusCounts };
}
