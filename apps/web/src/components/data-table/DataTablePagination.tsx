import { ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui";
import type { DataTablePaginationProps } from "./types";

/**
 * Pagination controls for DataTable using cursor-based pagination.
 */
export function DataTablePagination({
	pagination,
	onPageChange,
	displayedCount,
	isLoading = false,
}: DataTablePaginationProps) {
	const { prevCursor, nextCursor, total } = pagination;

	// Don't show pagination if no data
	if (total === 0) return null;

	// Calculate display range (approximate for cursor-based pagination)
	const hasNext = !!nextCursor;
	const hasPrev = !!prevCursor;

	return (
		<div className="flex items-center justify-between px-4 py-3 border-t border-border bg-background">
			{/* Item count */}
			<div className="text-sm text-muted-foreground">
				Showing <span className="font-medium">{displayedCount}</span> of{" "}
				<span className="font-medium">{total}</span> items
			</div>

			{/* Pagination buttons */}
			<div className="flex items-center gap-2">
				<Button
					variant="outline"
					size="sm"
					onClick={() => onPageChange(undefined)}
					disabled={!hasPrev || isLoading}
					className="gap-1"
				>
					<ChevronLeft className="w-4 h-4" aria-hidden="true" />
					Previous
				</Button>
				<Button
					variant="outline"
					size="sm"
					onClick={() => onPageChange(nextCursor ?? undefined)}
					disabled={!hasNext || isLoading}
					className="gap-1"
				>
					Next
					<ChevronRight className="w-4 h-4" aria-hidden="true" />
				</Button>
			</div>
		</div>
	);
}
