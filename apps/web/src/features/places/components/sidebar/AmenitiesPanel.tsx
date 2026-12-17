import { Button, FilterByButton, Spinner } from "@/components";
import { useAmenities } from "@/hooks/useAmenities";
import type { Amenity, Space } from "@/lib/api";
import { sortAlphabetically } from "@/lib/sorting";
import { Plus } from "lucide-react";
import { useMemo } from "react";
import { usePlacesUIStore } from "../../store";
import { DraggableAmenityItem } from "./DraggableAmenityItem";

interface AmenitiesPanelProps {
	spaces: Space[];
	isLoading?: boolean;
	onCreateAmenity: () => void;
	// Filter mode props
	isFilterMode?: boolean;
	selectedFilterIds?: string[];
	onEnterFilterMode?: () => void;
	onSelectFilter?: (amenityId: string) => void;
	onClearFilter?: () => void;
}

/**
 * AmenitiesPanel - Amenities list with filter and add support
 *
 * Features:
 * - FilterByButton to filter spaces by amenity
 * - Add button to create new amenities
 * - Drag amenities to assign to spaces
 * - Click amenity to view details
 * - Shows space count per amenity
 */
export function AmenitiesPanel({
	spaces,
	isLoading = false,
	onCreateAmenity,
	isFilterMode = false,
	selectedFilterIds = [],
	onEnterFilterMode,
	onSelectFilter,
	onClearFilter,
}: AmenitiesPanelProps) {
	const { openAmenityDetail } = usePlacesUIStore();

	// Fetch amenities
	const { amenities, isLoading: amenitiesLoading } = useAmenities();

	// Count spaces per amenity
	const amenityCounts = useMemo(() => {
		const counts = new Map<string, number>();
		for (const space of spaces) {
			for (const amenityId of space.amenity_ids || []) {
				counts.set(amenityId, (counts.get(amenityId) || 0) + 1);
			}
		}
		return counts;
	}, [spaces]);

	const hasActiveFilter = isFilterMode && selectedFilterIds.length > 0;

	// Sort amenities alphabetically
	const sortedAmenities = useMemo(() => sortAlphabetically(amenities), [amenities]);

	const handleClick = (amenity: Amenity) => {
		if (isFilterMode && onSelectFilter) {
			onSelectFilter(amenity._id);
		} else {
			openAmenityDetail(amenity._id);
		}
	};

	if (isLoading || amenitiesLoading) {
		return (
			<div className="flex items-center justify-center py-8">
				<Spinner size="sm" />
			</div>
		);
	}

	return (
		<div className="space-y-3">
			{/* Header with filter and add buttons */}
			<div className="flex items-center justify-between px-1">
				{onEnterFilterMode && onClearFilter ? (
					<FilterByButton
						isFilterMode={isFilterMode}
						hasActiveFilter={hasActiveFilter}
						onEnterFilterMode={onEnterFilterMode}
						onClearFilter={onClearFilter}
					/>
				) : (
					<span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
						Drag to assign
					</span>
				)}
				<Button variant="ghost" size="sm" onClick={onCreateAmenity} className="h-7 px-2">
					<Plus className="w-3 h-3 mr-1" />
					Add
				</Button>
			</div>

			{/* Amenities list */}
			<div className="space-y-1">
				{sortedAmenities.length === 0 ? (
					<div className="text-center py-6 text-sm text-muted-foreground">
						No amenities defined yet
					</div>
				) : (
					sortedAmenities.map((amenity) => (
						<DraggableAmenityItem
							key={amenity._id}
							amenity={amenity}
							spaceCount={amenityCounts.get(amenity._id) || 0}
							isFilterMode={isFilterMode}
							isFilterSelected={selectedFilterIds.includes(amenity._id)}
							onFilterSelect={isFilterMode ? onSelectFilter : () => handleClick(amenity)}
						/>
					))
				)}
			</div>

			{/* Info footer */}
			<div className="px-1 pt-2 border-t border-border">
				<p className="text-xs text-muted-foreground">
					{isFilterMode
						? "Select amenities to filter spaces"
						: "Drag to assign, click to view details"}
				</p>
			</div>
		</div>
	);
}
