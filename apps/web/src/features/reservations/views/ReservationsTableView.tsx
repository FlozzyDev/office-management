import { useMemo } from "react";
import { DataTable, DataTablePagination } from "@/components/data-table";
import type { SortState, PaginationState } from "@/components/data-table";
import type { ReservationCardData } from "@/components/reservations";
import { createReservationColumns } from "../columns";

interface ReservationsTableViewProps {
	/** Reservations to display (current page slice) */
	reservations: ReservationCardData[];
	/** Selected reservation IDs */
	selectedIds: string[];
	/** Selection change callback */
	onSelectionChange: (ids: string[]) => void;
	/** Row click callback */
	onRowClick: (reservation: ReservationCardData) => void;
	/** Current sort state */
	sort: SortState;
	/** Sort change callback */
	onSortChange: (sort: SortState) => void;
	/** Total count of filtered reservations (for pagination display) */
	totalFiltered: number;
	/** Whether there is a next page */
	hasNextPage: boolean;
	/** Whether there is a previous page */
	hasPreviousPage: boolean;
	/** Go to next page */
	onNextPage: () => void;
	/** Go to previous page */
	onPreviousPage: () => void;
	/** Loading state */
	isLoading?: boolean;
	/** Whether user has admin permission */
	isAdmin?: boolean;
	/** Starting row index for display numbering */
	startIndex?: number;
}

/**
 * Table view for reservations list with sorting, selection, and pagination.
 * Pagination is client-side offset-based.
 */
export function ReservationsTableView({
	reservations,
	selectedIds,
	onSelectionChange,
	onRowClick,
	sort,
	onSortChange,
	totalFiltered,
	hasNextPage,
	hasPreviousPage,
	onNextPage,
	onPreviousPage,
	isLoading = false,
	isAdmin = false,
	startIndex = 0,
}: ReservationsTableViewProps) {
	// Create columns
	const columns = useMemo(() => createReservationColumns(), []);

	// Build pagination state compatible with DataTablePagination
	const paginationState: PaginationState = useMemo(
		() => ({
			total: totalFiltered,
			pageSize: reservations.length || 50,
			nextCursor: hasNextPage ? "next" : null,
			prevCursor: hasPreviousPage ? "prev" : null,
		}),
		[totalFiltered, reservations.length, hasNextPage, hasPreviousPage],
	);

	const handlePageChange = (cursor?: string) => {
		if (cursor === undefined) {
			onPreviousPage();
		} else {
			onNextPage();
		}
	};

	return (
		<div className="flex flex-col h-full bg-background">
			{/* Table */}
			<div className="flex-1 min-h-0 overflow-auto">
				<DataTable
					data={reservations}
					columns={columns}
					getRowId={(reservation) => reservation._id}
					selectedIds={selectedIds}
					onSelectionChange={onSelectionChange}
					selectable={isAdmin}
					onRowClick={onRowClick}
					sort={sort}
					onSortChange={onSortChange}
					isLoading={isLoading}
					emptyMessage="No reservations found"
					isAdmin={isAdmin}
					showRowIndex
					startIndex={startIndex}
				/>
			</div>

			{/* Pagination */}
			<DataTablePagination
				pagination={paginationState}
				onPageChange={handlePageChange}
				displayedCount={reservations.length}
				isLoading={isLoading}
			/>
		</div>
	);
}
