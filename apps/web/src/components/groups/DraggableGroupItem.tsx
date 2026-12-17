import { useEffect, useRef, useState, type ReactNode } from "react";
import { useDraggable } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { cn } from "@/lib/utils";
import { GripVertical, Check } from "lucide-react";

interface DraggableGroupItemProps {
	/** Group data - must have _id, name, and optional color */
	group: {
		_id: string;
		name: string;
		color?: string | null;
	};
	/** Count to display (e.g., member count, space count) */
	count: number;
	/** Custom count display renderer (e.g., with icon) */
	countDisplay?: (count: number) => ReactNode;

	// Selection (non-filter mode)
	/** Whether this group is currently selected */
	isSelected?: boolean;
	/** Callback when group is clicked (non-filter mode) */
	onClick?: () => void;

	// Filter mode
	/** Whether filter mode is active */
	isFilterMode?: boolean;
	/** Whether this group is selected in filter mode */
	isFilterSelected?: boolean;
	/** Callback when filter selection is toggled */
	onFilterSelect?: (groupId: string) => void;

	// Sortable (optional)
	/** Enable drag-handle for reordering */
	sortable?: boolean;

	// Behavior
	/** Show shake animation when entering filter mode */
	animateOnFilterMode?: boolean;
}

/**
 * DraggableGroupItem - Unified group item component for drag-to-assign and filter selection
 *
 * Features:
 * - Drag-to-assign: Drag the item body to assign the group
 * - Filter mode: Checkbox selection for filtering
 * - Sortable (optional): Drag handle for reordering
 * - Selection state: Highlight when selected
 */
export function DraggableGroupItem({
	group,
	count,
	countDisplay,
	isSelected = false,
	onClick,
	isFilterMode = false,
	isFilterSelected = false,
	onFilterSelect,
	sortable = false,
	animateOnFilterMode = false,
}: DraggableGroupItemProps) {
	const [shouldShake, setShouldShake] = useState(false);
	const prevFilterMode = useRef(isFilterMode);

	// Trigger shake animation when entering filter mode
	useEffect(() => {
		if (animateOnFilterMode && isFilterMode && !prevFilterMode.current) {
			setShouldShake(true);
			const timer = setTimeout(() => setShouldShake(false), 400);
			return () => clearTimeout(timer);
		}
		prevFilterMode.current = isFilterMode;
	}, [isFilterMode, animateOnFilterMode]);

	// Sortable for reordering (handle only)
	const {
		attributes: sortableAttributes,
		listeners: sortableListeners,
		setNodeRef: setSortableRef,
		transform: sortableTransform,
		transition: sortableTransition,
		isDragging: isSortDragging,
	} = useSortable({
		id: group._id,
		disabled: !sortable || isFilterMode,
	});

	// Draggable for assigning
	const {
		attributes: draggableAttributes,
		listeners: draggableListeners,
		setNodeRef: setDraggableRef,
		isDragging: isAssignDragging,
	} = useDraggable({
		id: `assign-group:${group._id}`,
		data: {
			type: "group",
			groupId: group._id,
			groupName: group.name,
		},
		disabled: isFilterMode,
	});

	const isDragging = isSortDragging || isAssignDragging;

	const style = sortable
		? {
				transform: CSS.Transform.toString(sortableTransform),
				transition: sortableTransition,
				zIndex: isDragging ? 100 : undefined,
			}
		: undefined;

	const handleClick = () => {
		if (isFilterMode && onFilterSelect) {
			onFilterSelect(group._id);
		} else if (onClick) {
			onClick();
		}
	};

	// Determine which ref to use for the container
	const containerRef = sortable ? setSortableRef : setDraggableRef;

	// For non-sortable, the entire container is draggable
	const containerDragProps =
		!sortable && !isFilterMode ? { ...draggableAttributes, ...draggableListeners } : {};

	return (
		<div
			ref={containerRef}
			style={style}
			{...containerDragProps}
			className={cn(
				"group flex items-center gap-2 px-2 py-2 rounded-lg",
				"transition-colors duration-150",
				"hover:bg-muted",
				!sortable && !isFilterMode && "cursor-grab active:cursor-grabbing",
				isSelected && !isFilterMode && "bg-muted ring-1 ring-brand-pop",
				isFilterSelected && "bg-primary-50 ring-1 ring-primary-300",
				isDragging && "opacity-50 bg-muted shadow-lg",
				shouldShake && "filter-mode-shake",
			)}
			onClick={!sortable ? handleClick : undefined}
			onKeyDown={
				!sortable
					? (e) => {
							if (e.key === "Enter" || e.key === " ") {
								e.preventDefault();
								handleClick();
							}
						}
					: undefined
			}
			tabIndex={!sortable ? 0 : undefined}
		>
			{/* Filter mode: Checkbox | Sortable mode: Drag handle | Simple: nothing */}
			{isFilterMode ? (
				<button
					type="button"
					onClick={handleClick}
					className={cn(
						"w-5 h-5 rounded border-2 flex items-center justify-center transition-all flex-shrink-0",
						isFilterSelected
							? "bg-primary-500 border-primary-500"
							: "border-muted-foreground/40 bg-background hover:border-muted-foreground",
					)}
				>
					{isFilterSelected && <Check className="w-3 h-3 text-white" aria-hidden="true" />}
				</button>
			) : sortable ? (
				<div
					{...sortableAttributes}
					{...sortableListeners}
					className={cn(
						"p-1 rounded cursor-grab active:cursor-grabbing flex-shrink-0",
						"opacity-40 group-hover:opacity-100 transition-opacity",
						"hover:bg-muted-foreground/10",
					)}
					onClick={(e) => e.stopPropagation()}
				>
					<GripVertical className="w-3 h-3 text-muted-foreground" aria-hidden="true" />
				</div>
			) : null}

			{/* Group color dot */}
			<div
				className="w-3 h-3 rounded-full shrink-0"
				style={{ backgroundColor: group.color || "#6b7280" }}
			/>

			{/* Group info - for sortable, this is the draggable area */}
			{sortable ? (
				<div
					ref={setDraggableRef}
					{...(!isFilterMode ? draggableAttributes : {})}
					{...(!isFilterMode ? draggableListeners : {})}
					className={cn(
						"flex-1 min-w-0 cursor-pointer",
						!isFilterMode && "cursor-grab active:cursor-grabbing",
					)}
					onClick={handleClick}
					onKeyDown={(e) => {
						if (e.key === "Enter" || e.key === " ") {
							e.preventDefault();
							handleClick();
						}
					}}
					// biome-ignore lint/a11y/noNoninteractiveTabindex: div is interactive
					tabIndex={0}
				>
					<div className="text-sm font-medium text-foreground truncate">{group.name}</div>
				</div>
			) : (
				<span className="text-sm flex-1 truncate">{group.name}</span>
			)}

			{/* Count display */}
			<div className="flex items-center gap-1 text-xs text-muted-foreground flex-shrink-0">
				{countDisplay ? countDisplay(count) : `(${count})`}
			</div>
		</div>
	);
}
