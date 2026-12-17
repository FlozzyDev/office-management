import { EmptyState } from "@/components/feedback/EmptyState";
import { Spinner } from "@/components/ui";
import { cn } from "@/lib/utils";
import { ChevronDown, ChevronUp, ChevronsUpDown } from "lucide-react";
import { useCallback, useMemo } from "react";
import type { ColumnDef, DataTableProps } from "./types";

/**
 * Reusable data table component with sorting, selection, and pagination support.
 * Used for Users, Spaces, Reservations, etc.
 */
export function DataTable<T>({
	data,
	columns,
	getRowId,
	selectedIds = [],
	onSelectionChange,
	selectable = false,
	onRowClick,
	sort,
	onSortChange,
	isLoading = false,
	emptyMessage = "No data found",
	isAdmin = false,
	className,
	showRowIndex = false,
	startIndex = 0,
}: DataTableProps<T>) {
	// Filter columns based on admin access and visibility
	const visibleColumns = useMemo(() => {
		return columns.filter((col) => {
			if (col.adminOnly && !isAdmin) return false;
			if (col.defaultHidden) return false;
			return true;
		});
	}, [columns, isAdmin]);

	// Check if all items are selected
	const allSelected = useMemo(() => {
		if (data.length === 0) return false;
		return data.every((item) => selectedIds.includes(getRowId(item)));
	}, [data, selectedIds, getRowId]);

	// Check if some items are selected
	const someSelected = useMemo(() => {
		if (data.length === 0) return false;
		const selectedCount = data.filter((item) => selectedIds.includes(getRowId(item))).length;
		return selectedCount > 0 && selectedCount < data.length;
	}, [data, selectedIds, getRowId]);

	// Handle select all toggle
	const handleSelectAll = useCallback(() => {
		if (!onSelectionChange) return;
		if (allSelected) {
			// Deselect all
			onSelectionChange([]);
		} else {
			// Select all
			onSelectionChange(data.map(getRowId));
		}
	}, [allSelected, data, getRowId, onSelectionChange]);

	// Handle single row selection
	const handleRowSelect = useCallback(
		(id: string, e: React.MouseEvent) => {
			if (!onSelectionChange) return;
			e.stopPropagation();

			if (e.shiftKey && selectedIds.length > 0) {
				// Shift+click for range selection
				const lastSelected = selectedIds[selectedIds.length - 1];
				const ids = data.map(getRowId);
				const lastIndex = ids.indexOf(lastSelected);
				const currentIndex = ids.indexOf(id);
				const start = Math.min(lastIndex, currentIndex);
				const end = Math.max(lastIndex, currentIndex);
				const rangeIds = ids.slice(start, end + 1);
				onSelectionChange([...new Set([...selectedIds, ...rangeIds])]);
			} else if (e.ctrlKey || e.metaKey) {
				// Ctrl/Cmd+click for toggle
				if (selectedIds.includes(id)) {
					onSelectionChange(selectedIds.filter((i) => i !== id));
				} else {
					onSelectionChange([...selectedIds, id]);
				}
			} else {
				// Simple click - toggle
				if (selectedIds.includes(id)) {
					onSelectionChange(selectedIds.filter((i) => i !== id));
				} else {
					onSelectionChange([...selectedIds, id]);
				}
			}
		},
		[data, getRowId, selectedIds, onSelectionChange],
	);

	// Handle row click
	const handleRowClick = useCallback(
		(item: T, e: React.MouseEvent) => {
			// Don't trigger row click if clicking on checkbox
			if ((e.target as HTMLElement).closest('input[type="checkbox"]')) return;

			const id = getRowId(item);

			// Ctrl/Cmd+click for multi-select (add to selection)
			if ((e.ctrlKey || e.metaKey) && onSelectionChange && selectable) {
				e.preventDefault();
				if (selectedIds.includes(id)) {
					// Already selected - remove from selection
					onSelectionChange(selectedIds.filter((i) => i !== id));
				} else {
					// Add to selection
					onSelectionChange([...selectedIds, id]);
				}
				return;
			}

			// Shift+click for range selection
			if (e.shiftKey && onSelectionChange && selectable && selectedIds.length > 0) {
				e.preventDefault();
				const lastSelected = selectedIds[selectedIds.length - 1];
				const ids = data.map(getRowId);
				const lastIndex = ids.indexOf(lastSelected);
				const currentIndex = ids.indexOf(id);
				const start = Math.min(lastIndex, currentIndex);
				const end = Math.max(lastIndex, currentIndex);
				const rangeIds = ids.slice(start, end + 1);
				onSelectionChange([...new Set([...selectedIds, ...rangeIds])]);
				return;
			}

			// Normal click - call onRowClick handler
			onRowClick?.(item);
		},
		[onRowClick, getRowId, onSelectionChange, selectable, selectedIds, data],
	);

	// Handle sort click
	const handleSortClick = useCallback(
		(column: ColumnDef<T>) => {
			if (!column.sortable || !onSortChange) return;
			const sortKey = column.sortKey ?? column.id;
			if (sort?.column === sortKey) {
				// Toggle direction
				onSortChange({
					column: sortKey,
					direction: sort.direction === "asc" ? "desc" : "asc",
				});
			} else {
				// New sort column
				onSortChange({ column: sortKey, direction: "asc" });
			}
		},
		[sort, onSortChange],
	);

	// Render sort icon
	const renderSortIcon = (column: ColumnDef<T>) => {
		if (!column.sortable) return null;
		const sortKey = column.sortKey ?? column.id;
		if (sort?.column !== sortKey) {
			return <ChevronsUpDown className="w-4 h-4 text-muted-foreground" aria-hidden="true" />;
		}
		return sort.direction === "asc" ? (
			<ChevronUp className="w-4 h-4 text-primary-600" aria-hidden="true" />
		) : (
			<ChevronDown className="w-4 h-4 text-primary-600" aria-hidden="true" />
		);
	};

	// Loading state
	if (isLoading && data.length === 0) {
		return (
			<div className="flex items-center justify-center h-64">
				<Spinner />
			</div>
		);
	}

	// Empty state
	if (!isLoading && data.length === 0) {
		return (
			<div className="h-64">
				<EmptyState title={emptyMessage} compact />
			</div>
		);
	}

	return (
		<div className={cn("overflow-auto", className)}>
			<table className="w-full border-collapse">
				<thead className="sticky top-0 z-10">
					<tr className="border-b border-border bg-muted/50">
						{/* Row index column */}
						{showRowIndex && (
							<th className="w-12 px-3 py-3 text-center text-sm font-medium text-muted-foreground bg-muted/50">
								#
							</th>
						)}
						{/* Selection checkbox column */}
						{selectable && isAdmin && (
							<th className="w-10 px-4 py-3 text-left bg-muted/50">
								<input
									type="checkbox"
									checked={allSelected}
									ref={(el) => {
										if (el) el.indeterminate = someSelected;
									}}
									onChange={handleSelectAll}
									className="w-4 h-4 rounded border-border accent-pop-500 focus:ring-pop-500"
									aria-label="Select all"
								/>
							</th>
						)}
						{/* Data columns */}
						{visibleColumns.map((column) => (
							<th
								key={column.id}
								className={cn(
									"px-4 py-3 text-left text-sm font-medium text-muted-foreground bg-muted/50",
									column.sortable && "cursor-pointer select-none hover:text-foreground",
									column.align === "center" && "text-center",
									column.align === "right" && "text-right",
								)}
								style={{
									width: column.width,
									minWidth: column.minWidth,
								}}
								onClick={() => handleSortClick(column)}
								onKeyDown={(e) => {
									if (e.key === "Enter" || e.key === " ") {
										e.preventDefault();
										handleSortClick(column);
									}
								}}
								tabIndex={column.sortable ? 0 : undefined}
								role={column.sortable ? "button" : undefined}
							>
								<div
									className={cn(
										"flex items-center gap-1",
										column.align === "center" && "justify-center",
										column.align === "right" && "justify-end",
									)}
								>
									<span>{column.header}</span>
									{renderSortIcon(column)}
								</div>
							</th>
						))}
					</tr>
				</thead>
				<tbody>
					{data.map((item, index) => {
						const id = getRowId(item);
						const isSelected = selectedIds.includes(id);
						const rowNumber = startIndex + index + 1;
						return (
							<tr
								key={id}
								className={cn(
									"border-b border-border border-l-2 border-l-transparent transition-colors bg-background",
									onRowClick && "cursor-pointer hover:bg-muted/50",
									isSelected && "bg-pop-50 border-l-pop-500",
								)}
								onClick={(e) => handleRowClick(item, e)}
								onKeyDown={(e) => {
									if (onRowClick && (e.key === "Enter" || e.key === " ")) {
										e.preventDefault();
										onRowClick(item);
									}
								}}
								tabIndex={onRowClick ? 0 : undefined}
							>
								{/* Row index */}
								{showRowIndex && (
									<td className="px-3 py-3 text-sm text-muted-foreground text-center w-12">
										{rowNumber}
									</td>
								)}
								{/* Selection checkbox */}
								{selectable && isAdmin && (
									<td className="px-4 py-3">
										<input
											type="checkbox"
											checked={isSelected}
											onChange={() => {}}
											onClick={(e) => handleRowSelect(id, e)}
											className="w-4 h-4 rounded border-border accent-pop-500 focus:ring-pop-500"
											aria-label={`Select row ${id}`}
										/>
									</td>
								)}
								{/* Data cells */}
								{visibleColumns.map((column) => (
									<td
										key={column.id}
										className={cn(
											"px-4 py-3 text-sm",
											column.align === "center" && "text-center",
											column.align === "right" && "text-right",
										)}
										style={{
											width: column.width,
											minWidth: column.minWidth,
										}}
									>
										{column.cell(item)}
									</td>
								))}
							</tr>
						);
					})}
				</tbody>
			</table>
			{/* Loading overlay for pagination */}
			{isLoading && data.length > 0 && (
				<div className="absolute inset-0 bg-background/50 flex items-center justify-center">
					<Spinner />
				</div>
			)}
		</div>
	);
}
