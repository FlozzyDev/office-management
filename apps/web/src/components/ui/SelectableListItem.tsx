import { GripVertical } from "lucide-react";

interface SelectableListItemProps {
	/** Display name/label for the item */
	name: string;
	/** Optional numbered index (displayed in a badge) */
	index?: number;
	/** Whether this item is currently selected */
	isSelected: boolean;
	/** Called when the item is clicked - event passed for Ctrl+click detection */
	onClick: (e: React.MouseEvent) => void;
	/** Optional icon to display on the left */
	icon?: React.ReactNode;
	/** Optional drag handle props from @dnd-kit/sortable */
	dragHandleProps?: Record<string, unknown>;
	/** Whether this item is currently being dragged for reordering */
	isDragging?: boolean;
}

/**
 * SelectableListItem - Clickable list item with selection highlighting
 *
 * Used in navigation panels for selectable items like spaces or sections.
 * Supports optional numbered index badge and custom icon.
 *
 * Selection styling uses brand-pop colors for consistency.
 */
export function SelectableListItem({
	name,
	index,
	isSelected,
	onClick,
	icon,
	dragHandleProps,
	isDragging,
}: SelectableListItemProps) {
	// Determine background based on state
	const getBackgroundClass = () => {
		if (isDragging) {
			return "bg-orange-100 ring-2 ring-orange-500 border-transparent";
		}
		if (isSelected) {
			return "bg-pop-100 border-brand-pop";
		}
		return "hover:bg-muted border-transparent";
	};

	return (
		<div
			className={`w-full flex items-center gap-1.5 px-1 py-1.5 rounded text-left transition-colors border ${getBackgroundClass()}`}
		>
			{/* Drag handle (only shown if dragHandleProps provided) */}
			{dragHandleProps && (
				<div
					{...dragHandleProps}
					className="flex-shrink-0 cursor-grab active:cursor-grabbing p-0.5 rounded hover:bg-muted"
					title="Drag to reorder"
				>
					<GripVertical className="h-4 w-4 text-muted-foreground/50" aria-hidden="true" />
				</div>
			)}

			{/* Clickable content area */}
			<button
				type="button"
				onClick={onClick}
				className="flex items-center gap-2 flex-1 min-w-0 text-left"
			>
				{index !== undefined && (
					<span
						className={`w-5 h-5 flex items-center justify-center rounded text-xs font-medium ${
							isSelected ? "bg-brand-pop text-pop-contrast" : "bg-muted text-muted-foreground"
						}`}
					>
						{index}
					</span>
				)}
				{icon && !index && (
					<span className="w-5 h-5 flex items-center justify-center shrink-0">{icon}</span>
				)}
				<span className="text-sm text-foreground truncate flex-1">{name}</span>
			</button>
		</div>
	);
}
