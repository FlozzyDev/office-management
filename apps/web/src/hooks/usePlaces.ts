import { useQuery } from "@tanstack/react-query";
import { placesApi } from "@/lib/api";
import type { Place } from "@/lib/api";

/**
 * Shared hook for fetching places with 5-minute cache.
 * Use this instead of directly calling placesApi.list in components.
 *
 * Places change more often than roles or space types, so we use
 * a shorter cache time while still reducing redundant requests.
 *
 * @example
 * const { places, sites, buildings, floors, getPlace } = usePlaces();
 *
 * // Get a specific place
 * const floor = getPlace(space.place_id);
 *
 * // Get all sites
 * const allSites = sites;
 */
export function usePlaces() {
	const {
		data: places = [],
		isLoading,
		error,
	} = useQuery<Place[]>({
		queryKey: ["places"],
		queryFn: placesApi.list,
		staleTime: 5 * 60 * 1000, // 5 minutes
		gcTime: 10 * 60 * 1000, // 10 minutes
	});

	// Helper to find a place by ID
	const getPlace = (id: string | undefined): Place | undefined => {
		if (!id) return undefined;
		return places.find((p) => p._id === id);
	};

	// Filtered subsets by type
	const sites = places.filter((p) => p.type === "Site");
	const buildings = places.filter((p) => p.type === "Building");
	const floors = places.filter((p) => p.type === "Floor");

	return { places, isLoading, error, getPlace, sites, buildings, floors };
}
