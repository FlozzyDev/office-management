/**
 * SortablePlaceItem - Sortable wrapper for place items using @dnd-kit
 */

import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { SelectableListItem } from "@/components";
import type { Place } from "@/lib/api";

interface SortablePlaceItemProps {
	place: Place;
	index: number;
	isSelected: boolean;
	onClick: () => void;
}

export function SortablePlaceItem({ place, index, isSelected, onClick }: SortablePlaceItemProps) {
	const { attributes, listeners, setNodeRef, transform, transition, isDragging } = useSortable({
		id: place._id,
	});

	const style = {
		transform: CSS.Transform.toString(transform),
		transition,
		opacity: isDragging ? 0.5 : 1,
	};

	return (
		<div ref={setNodeRef} style={style}>
			<SelectableListItem
				name={place.name}
				index={index}
				isSelected={isSelected}
				onClick={onClick}
				dragHandleProps={{ ...attributes, ...listeners }}
				isDragging={isDragging}
			/>
		</div>
	);
}
