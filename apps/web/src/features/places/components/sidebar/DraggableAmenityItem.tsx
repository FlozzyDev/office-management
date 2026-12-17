import { useDraggable } from "@dnd-kit/core";
import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import type { Amenity } from "@/lib/api";

interface DraggableAmenityItemProps {
	amenity: Amenity;
	spaceCount: number;
	// Filter mode props
	isFilterMode?: boolean;
	isFilterSelected?: boolean;
	onFilterSelect?: (amenityId: string) => void;
}

export function DraggableAmenityItem({
	amenity,
	spaceCount,
	isFilterMode = false,
	isFilterSelected = false,
	onFilterSelect,
}: DraggableAmenityItemProps) {
	// Draggable for assigning to spaces
	const {
		attributes: draggableAttributes,
		listeners: draggableListeners,
		setNodeRef: setDraggableRef,
		isDragging,
	} = useDraggable({
		id: `assign-amenity:${amenity._id}`,
		data: {
			type: "amenity",
			amenityId: amenity._id,
			amenityName: amenity.name,
		},
		disabled: isFilterMode,
	});

	const handleClick = () => {
		if (isFilterMode && onFilterSelect) {
			onFilterSelect(amenity._id);
		}
	};

	return (
		<div
			ref={setDraggableRef}
			{...(!isFilterMode ? draggableAttributes : {})}
			{...(!isFilterMode ? draggableListeners : {})}
			className={cn(
				"flex items-center gap-2 p-2 rounded-lg",
				"transition-colors duration-150",
				isFilterMode
					? "hover:bg-muted cursor-pointer"
					: "cursor-grab active:cursor-grabbing hover:bg-muted",
				isFilterSelected && "bg-primary-50 ring-1 ring-primary-300",
				isDragging && "opacity-50 bg-muted shadow-lg",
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
			{/* Checkbox (filter mode) */}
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
					{isFilterSelected && <Check className="w-3 h-3 text-white" />}
				</button>
			) : null}

			{/* Amenity info */}
			<span className="text-sm flex-1">{amenity.name}</span>

			{/* Space count */}
			<span className="text-xs text-muted-foreground flex-shrink-0">({spaceCount})</span>
		</div>
	);
}
