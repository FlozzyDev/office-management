import type { ReactNode } from "react";

/**
 * Column definition for DataTable
 */
export interface ColumnDef<T> {
	/** Unique column identifier */
	id: string;
	/** Header label */
	header: string;
	/** Cell renderer function */
	cell: (item: T) => ReactNode;
	/** Width (CSS value like "40px", "auto", "150px") */
	width?: string;
	/** Minimum width (CSS value) */
	minWidth?: string;
	/** Whether column can be sorted */
	sortable?: boolean;
	/** Key to use for sorting (defaults to id) */
	sortKey?: string;
	/** Whether column can be filtered */
	filterable?: boolean;
	/** Only show for admin users (hide for non-admins) */
	adminOnly?: boolean;
	/** Hide by default (user can show) */
	defaultHidden?: boolean;
	/** Alignment: left (default), center, right */
	align?: "left" | "center" | "right";
}

/**
 * Sort direction
 */
export type SortDirection = "asc" | "desc";

/**
 * Sort state
 */
export interface SortState {
	column: string;
	direction: SortDirection;
}

/**
 * Filter configuration
 */
export interface FilterConfig {
	id: string;
	label: string;
	type: "select" | "multiselect" | "search";
	options?: { value: string; label: string }[];
	placeholder?: string;
}

/**
 * Pagination state for cursor-based pagination
 */
export interface PaginationState {
	cursor?: string;
	prevCursor?: string | null;
	nextCursor?: string | null;
	total: number;
	pageSize: number;
}

/**
 * Props for DataTable component
 */
export interface DataTableProps<T> {
	/** Data items to display */
	data: T[];
	/** Column definitions */
	columns: ColumnDef<T>[];
	/** Get unique key for each item */
	getRowId: (item: T) => string;
	/** Currently selected IDs */
	selectedIds?: string[];
	/** Callback when selection changes */
	onSelectionChange?: (ids: string[]) => void;
	/** Whether to show selection checkboxes */
	selectable?: boolean;
	/** Callback when row is clicked */
	onRowClick?: (item: T) => void;
	/** Current sort state */
	sort?: SortState;
	/** Callback when sort changes */
	onSortChange?: (sort: SortState) => void;
	/** Loading state */
	isLoading?: boolean;
	/** Empty state message */
	emptyMessage?: string;
	/** Whether table is in admin mode (shows admin-only columns) */
	isAdmin?: boolean;
	/** Custom class for table container */
	className?: string;
	/** Whether to show row index numbers */
	showRowIndex?: boolean;
	/** Starting index for row numbers (for pagination, default 0) */
	startIndex?: number;
}

/**
 * Props for DataTablePagination component
 */
export interface DataTablePaginationProps {
	/** Pagination state */
	pagination: PaginationState;
	/** Callback when page changes */
	onPageChange: (cursor?: string) => void;
	/** Number of currently displayed items */
	displayedCount: number;
	/** Whether loading */
	isLoading?: boolean;
}

/**
 * Bulk action definition
 */
export interface BulkAction<T> {
	id: string;
	label: string;
	icon?: ReactNode;
	variant?: "default" | "warning" | "danger";
	/** Check if action should be visible for selected items */
	isVisible?: (items: T[]) => boolean;
	/** Check if action is disabled for selected items */
	isDisabled?: (items: T[]) => boolean;
	/** Confirmation message (if needed) */
	confirm?: (count: number) => string;
	/** Action handler */
	onAction: (items: T[]) => void | Promise<void>;
}
