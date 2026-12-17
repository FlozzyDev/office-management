import { useQuery } from "@tanstack/react-query";
import { amenitiesApi } from "@/lib/api";
import type { Amenity } from "@/lib/api";

/**
 * Shared hook for fetching amenities with 30-minute cache.
 * Use this instead of directly calling amenitiesApi.list in components.
 *
 * Amenities rarely change, so we cache aggressively to avoid
 * unnecessary network requests across the app.
 *
 * @example
 * const { amenities, isLoading, getAmenity, getAmenityNames } = useAmenities();
 *
 * // Get amenity names for a space
 * const amenityNames = getAmenityNames(space.amenity_ids);
 */
export function useAmenities() {
	const {
		data: amenities = [],
		isLoading,
		error,
	} = useQuery<Amenity[]>({
		queryKey: ["amenities"],
		queryFn: amenitiesApi.list,
		staleTime: 30 * 60 * 1000, // 30 minutes
		gcTime: 60 * 60 * 1000, // 1 hour (formerly cacheTime)
	});

	// Helper to find an amenity by ID
	const getAmenity = (id: string | undefined): Amenity | undefined => {
		if (!id) return undefined;
		return amenities.find((a) => a._id === id);
	};

	// Helper to get amenity names from an array of IDs
	const getAmenityNames = (ids: string[] | undefined): string[] => {
		if (!ids || ids.length === 0) return [];
		return ids
			.map((id) => amenities.find((a) => a._id === id)?.name)
			.filter((name): name is string => !!name);
	};

	return {
		amenities,
		isLoading,
		error,
		getAmenity,
		getAmenityNames,
	};
}
