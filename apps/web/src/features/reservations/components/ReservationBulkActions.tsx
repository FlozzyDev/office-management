import type { BulkAction } from "@/components/data-table";
import type { ReservationCardData } from "@/components/reservations";

/**
 * Returns an empty bulk action list for the reservations toolbar.
 * The toolbar only displays selected count + "Select All" button.
 * Bulk cancel is handled from the MultiSelectDetailPanel sidebar.
 */
export function useReservationBulkActions(): BulkAction<ReservationCardData>[] {
	return [];
}
