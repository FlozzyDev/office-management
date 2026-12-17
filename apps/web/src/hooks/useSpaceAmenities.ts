import { useState, useCallback, useEffect } from "react";

interface UseSpaceAmenitiesOptions {
	initialAmenityIds: string[];
	onUpdate: (data: { amenity_ids: string[] }) => void;
}

/**
 * Hook for managing space amenities state and handlers.
 * Extracts common logic from SpaceDetailPanel and SpaceDetailContent.
 */
export function useSpaceAmenities({ initialAmenityIds, onUpdate }: UseSpaceAmenitiesOptions) {
	const [selectedIds, setSelectedIds] = useState<string[]>(initialAmenityIds);

	// Sync from props when they change
	useEffect(() => {
		setSelectedIds(initialAmenityIds);
	}, [initialAmenityIds]);

	const handleToggle = useCallback(
		(amenityId: string) => {
			const newIds = selectedIds.includes(amenityId)
				? selectedIds.filter((id) => id !== amenityId)
				: [...selectedIds, amenityId];
			setSelectedIds(newIds);
			onUpdate({ amenity_ids: newIds });
		},
		[selectedIds, onUpdate],
	);

	return {
		selectedIds,
		handleToggle,
	};
}
