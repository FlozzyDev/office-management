import { type ReactNode, useMemo } from "react";
import { Search, List, LayoutGrid, ChevronDown, ArrowUp, ArrowDown, X } from "lucide-react";
import { Button, Input } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { FilterConfig, SortDirection } from "../data-table/types";

interface FilterValue {
	id: string;
	value: string | string[];
}

interface DataViewHeaderProps {
	/** Search placeholder text */
	searchPlaceholder?: string;
	/** Current search value */
	searchValue: string;
	/** Search change callback */
	onSearchChange: (value: string) => void;

	/** Filter configurations */
	filters?: FilterConfig[];
	/** Current filter values */
	filterValues?: FilterValue[];
	/** Filter change callback */
	onFilterChange?: (id: string, value: string | string[] | undefined) => void;

	/** Sort options (value: label pairs) */
	sortOptions?: { value: string; label: string }[];
	/** Current sort value */
	sortValue?: string;
	/** Current sort direction */
	sortDirection?: SortDirection;
	/** Sort change callback */
	onSortChange?: (value: string, direction: SortDirection) => void;

	/** Current view mode */
	viewMode?: "table" | "canvas";
	/** View mode change callback */
	onViewModeChange?: (mode: "table" | "canvas") => void;

	/** Additional actions (e.g., Create button) */
	actions?: ReactNode;

	/** Additional class name */
	className?: string;
}

/**
 * Shared header component for data views (Users, Spaces, Reservations, etc.)
 * Includes search, filters, sort controls, and view mode toggle.
 */
export function DataViewHeader({
	searchPlaceholder = "Search...",
	searchValue,
	onSearchChange,
	filters = [],
	filterValues = [],
	onFilterChange,
	sortOptions = [],
	sortValue,
	sortDirection = "asc",
	onSortChange,
	viewMode = "table",
	onViewModeChange,
	actions,
	className,
}: DataViewHeaderProps) {
	// Get current filter value by id
	const getFilterValue = (id: string): string | string[] | undefined => {
		const filter = filterValues.find((f) => f.id === id);
		return filter?.value;
	};

	// Count active filters
	const activeFilterCount = useMemo(() => {
		return filterValues.filter((f) => {
			if (Array.isArray(f.value)) return f.value.length > 0;
			return !!f.value;
		}).length;
	}, [filterValues]);

	// Clear all filters
	const handleClearFilters = () => {
		if (!onFilterChange) return;
		for (const filter of filters) {
			onFilterChange(filter.id, undefined);
		}
	};

	// Handle sort click with direction toggle
	const handleSortClick = (value: string) => {
		if (!onSortChange) return;
		if (sortValue === value) {
			// Toggle direction
			onSortChange(value, sortDirection === "asc" ? "desc" : "asc");
		} else {
			// New sort
			onSortChange(value, "asc");
		}
	};

	return (
		<div
			className={cn(
				"flex flex-wrap items-center gap-3 px-4 py-3 border-b border-border bg-background",
				className,
			)}
		>
			{/* Search */}
			<div className="relative flex-1 min-w-[200px] max-w-xs">
				<Search
					className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground"
					aria-hidden="true"
				/>
				<Input
					type="text"
					placeholder={searchPlaceholder}
					value={searchValue}
					onChange={(e) => onSearchChange(e.target.value)}
					className="pl-9 pr-8"
				/>
				{searchValue && (
					<button
						type="button"
						onClick={() => onSearchChange("")}
						className="absolute right-2 top-1/2 -translate-y-1/2 p-1 hover:bg-muted rounded"
					>
						<X className="w-3 h-3 text-muted-foreground" aria-hidden="true" />
					</button>
				)}
			</div>

			{/* Filters */}
			{filters.length > 0 && (
				<div className="flex items-center gap-2">
					{filters.map((filter) => {
						const value = getFilterValue(filter.id);
						const hasValue = Array.isArray(value) ? value.length > 0 : !!value;
						const selectedValue = Array.isArray(value) ? value[0] : value;
						const selectedLabel = filter.options?.find((opt) => opt.value === selectedValue)?.label;

						return hasValue && selectedLabel ? (
							<span
								key={filter.id}
								className="inline-flex items-center gap-1.5 text-sm rounded-full border border-brand-pop bg-accent px-3 py-1.5 text-accent-foreground"
							>
								{selectedLabel}
								<button
									type="button"
									onClick={() => onFilterChange?.(filter.id, undefined)}
									className="hover:bg-muted rounded-full p-0.5 transition-colors"
									aria-label={`Clear ${filter.label} filter`}
								>
									<X className="w-3 h-3" aria-hidden="true" />
								</button>
							</span>
						) : (
							<div key={filter.id} className="relative">
								<select
									value=""
									onChange={(e) => onFilterChange?.(filter.id, e.target.value || undefined)}
									disabled={!filter.options?.length}
									title={
										!filter.options?.length ? `No ${filter.label.toLowerCase()}s exist` : undefined
									}
									className={cn(
										"appearance-none text-sm rounded-full border px-3 py-1.5 pr-7 bg-background",
										"focus:outline-none focus:ring-2 focus:ring-brand-pop/30 focus:border-brand-pop",
										"border-border text-muted-foreground",
										!filter.options?.length ? "opacity-50 cursor-not-allowed" : "cursor-pointer",
									)}
								>
									<option value="" disabled>
										{filter.label}
									</option>
									{filter.options?.map((opt) => (
										<option key={opt.value} value={opt.value}>
											{opt.label}
										</option>
									))}
								</select>
								<ChevronDown
									className="absolute right-2 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground pointer-events-none"
									aria-hidden="true"
								/>
							</div>
						);
					})}

					{/* Clear filters button */}
					{activeFilterCount > 0 && (
						<Button variant="ghost" size="sm" onClick={handleClearFilters}>
							Clear ({activeFilterCount})
						</Button>
					)}
				</div>
			)}

			{/* Sort */}
			{sortOptions.length > 0 && (
				<div className="flex items-center gap-1">
					<span className="text-sm text-muted-foreground">Sort:</span>
					<div className="flex items-center gap-1 border border-border rounded-lg p-0.5 bg-muted">
						{sortOptions.map((option) => {
							const isActive = sortValue === option.value;
							return (
								<button
									key={option.value}
									type="button"
									onClick={() => handleSortClick(option.value)}
									className={cn(
										"flex items-center gap-1 px-2 py-1 text-sm rounded-md transition-colors",
										isActive
											? "bg-background shadow-sm text-foreground"
											: "text-muted-foreground hover:text-foreground",
									)}
								>
									{option.label}
									{isActive &&
										(sortDirection === "asc" ? (
											<ArrowUp className="w-3 h-3" aria-hidden="true" />
										) : (
											<ArrowDown className="w-3 h-3" aria-hidden="true" />
										))}
								</button>
							);
						})}
					</div>
				</div>
			)}

			{/* Spacer */}
			<div className="flex-1" />

			{/* View mode toggle */}
			{onViewModeChange && (
				<div className="flex items-center border border-border rounded-lg p-0.5 bg-muted">
					<button
						type="button"
						onClick={() => onViewModeChange("table")}
						className={cn(
							"p-1.5 rounded-md transition-colors",
							viewMode === "table"
								? "bg-background shadow-sm text-foreground"
								: "text-muted-foreground hover:text-foreground",
						)}
						aria-label="Table view"
					>
						<List className="w-4 h-4" aria-hidden="true" />
					</button>
					<button
						type="button"
						onClick={() => onViewModeChange("canvas")}
						className={cn(
							"p-1.5 rounded-md transition-colors",
							viewMode === "canvas"
								? "bg-background shadow-sm text-foreground"
								: "text-muted-foreground hover:text-foreground",
						)}
						aria-label="Canvas view"
					>
						<LayoutGrid className="w-4 h-4" aria-hidden="true" />
					</button>
				</div>
			)}

			{/* Actions */}
			{actions}
		</div>
	);
}
