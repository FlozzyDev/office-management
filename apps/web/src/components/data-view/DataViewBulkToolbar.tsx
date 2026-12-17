import { X } from "lucide-react";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";
import type { BulkAction } from "../data-table/types";

interface DataViewBulkToolbarProps<T> {
	/** Selected items */
	selectedItems: T[];
	/** Total item count (for "Select all" display) */
	totalCount: number;
	/** Callback to clear selection */
	onClearSelection: () => void;
	/** Callback to select all items */
	onSelectAll?: () => void;
	/** Available bulk actions */
	actions: BulkAction<T>[];
	/** Custom class name */
	className?: string;
}

/**
 * Floating toolbar that appears when items are selected.
 * Shows selection count and available bulk actions.
 */
export function DataViewBulkToolbar<T>({
	selectedItems,
	totalCount,
	onClearSelection,
	onSelectAll,
	actions,
	className,
}: DataViewBulkToolbarProps<T>) {
	const selectedCount = selectedItems.length;

	// Don't show if nothing selected
	if (selectedCount === 0) return null;

	// Filter visible actions
	const visibleActions = actions.filter((action) => {
		if (action.isVisible) {
			return action.isVisible(selectedItems);
		}
		return true;
	});

	return (
		<div
			className={cn(
				"fixed bottom-6 left-1/2 -translate-x-1/2 z-50",
				"flex items-center gap-3 px-4 py-3",
				"bg-gray-900 text-white rounded-xl shadow-xl",
				"animate-in slide-in-from-bottom-4 duration-200",
				className,
			)}
		>
			{/* Selection count */}
			<div className="flex items-center gap-2 pr-3 border-r border-gray-700">
				<span className="text-sm font-medium">{selectedCount} selected</span>
				{onSelectAll && selectedCount < totalCount && (
					<button
						type="button"
						onClick={onSelectAll}
						className="text-xs text-primary-400 hover:text-primary-300"
					>
						Select all {totalCount}
					</button>
				)}
			</div>

			{/* Bulk actions */}
			<div className="flex items-center gap-2">
				{visibleActions.map((action) => {
					const isDisabled = action.isDisabled?.(selectedItems) ?? false;
					return (
						<Button
							key={action.id}
							variant={
								action.variant === "danger"
									? "destructive"
									: action.variant === "warning"
										? "outline"
										: "secondary"
							}
							size="sm"
							disabled={isDisabled}
							onClick={() => action.onAction(selectedItems)}
							className={cn(
								"gap-1.5",
								action.variant === "warning" &&
									"border-orange-500 text-orange-500 hover:bg-orange-50",
							)}
						>
							{action.icon}
							{action.label}
						</Button>
					);
				})}
			</div>

			{/* Close button */}
			<button
				type="button"
				onClick={onClearSelection}
				className="ml-2 p-1 hover:bg-gray-800 rounded-lg transition-colors"
				aria-label="Clear selection"
			>
				<X className="w-4 h-4" aria-hidden="true" />
			</button>
		</div>
	);
}
