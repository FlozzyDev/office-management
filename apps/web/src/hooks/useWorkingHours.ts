import { useQuery } from "@tanstack/react-query";
import { placesApi } from "@/lib/api";
import type { WorkingHoursConfig } from "@/lib/api";

interface UseWorkingHoursResult {
	/** The effective working hours config (resolved inheritance) */
	config: WorkingHoursConfig | undefined;
	/** The place this config was inherited from (null if own config) */
	inheritedFrom: { _id: string; name: string; type: string } | null;
	/** Whether the data is still loading */
	isLoading: boolean;
	/** Error if any */
	error: Error | null;
	/** Refetch the working hours */
	refetch: () => void;
}

/**
 * Hook to get effective working hours for a place
 *
 * Uses the API endpoint that resolves inheritance up the hierarchy.
 * Works for any place type (Site, Building, Floor).
 *
 * @param placeId - The ID of the place to get working hours for
 * @returns Working hours configuration with inheritance info
 *
 * @example
 * ```tsx
 * const { config, inheritedFrom, isLoading } = useWorkingHours(floorId);
 *
 * if (config) {
 *   const isWorking = isWorkingDay(selectedDate, config);
 *   const hours = getWorkingHoursForDate(selectedDate, config);
 * }
 * ```
 */
export function useWorkingHours(placeId: string | undefined): UseWorkingHoursResult {
	const { data, isLoading, error, refetch } = useQuery({
		queryKey: ["working-hours", placeId],
		queryFn: () => placesApi.getWorkingHours(placeId ?? ""),
		enabled: !!placeId,
		// Working hours rarely change, cache for longer
		staleTime: 5 * 60 * 1000, // 5 minutes
	});

	return {
		config: data?.config,
		inheritedFrom: data?.inheritedFrom ?? null,
		isLoading,
		error: error as Error | null,
		refetch,
	};
}

/**
 * Hook to get working hours from a pre-fetched place object
 *
 * Use this when you already have the place data and just need to
 * access the working hours config. Does NOT resolve inheritance.
 *
 * @param place - The place object (or undefined)
 * @returns The working hours config directly from the place
 */
export function useWorkingHoursFromPlace(
	place: { working_hours_config?: WorkingHoursConfig } | undefined,
): WorkingHoursConfig | undefined {
	return place?.working_hours_config;
}
