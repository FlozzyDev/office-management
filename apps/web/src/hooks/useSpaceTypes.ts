import { useQuery } from "@tanstack/react-query";
import { spaceTypesApi } from "@/lib/api";
import type { SpaceType } from "@/lib/api";

/**
 * Shared hook for fetching space types with 30-minute cache.
 * Use this instead of directly calling spaceTypesApi.list in components.
 *
 * Space types rarely change, so we cache aggressively to avoid
 * unnecessary network requests across the app.
 *
 * @example
 * const { spaceTypes, isLoading, getSpaceType } = useSpaceTypes();
 *
 * // Get a specific space type
 * const deskType = getSpaceType(space.space_type_id);
 */
export function useSpaceTypes() {
	const {
		data: spaceTypes = [],
		isLoading,
		error,
	} = useQuery<SpaceType[]>({
		queryKey: ["spaceTypes"],
		queryFn: spaceTypesApi.list,
		staleTime: 30 * 60 * 1000, // 30 minutes
		gcTime: 60 * 60 * 1000, // 1 hour (formerly cacheTime)
	});

	// Helper to find a space type by ID
	const getSpaceType = (id: string | undefined): SpaceType | undefined => {
		if (!id) return undefined;
		return spaceTypes.find((t) => t._id === id);
	};

	// Helper to find a space type by name
	const getSpaceTypeByName = (name: string): SpaceType | undefined => {
		return spaceTypes.find((t) => t.name.toLowerCase() === name.toLowerCase());
	};

	return {
		spaceTypes,
		isLoading,
		error,
		getSpaceType,
		getSpaceTypeByName,
	};
}
