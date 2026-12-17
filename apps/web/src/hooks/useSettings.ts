import { settingsApi } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";

export const SETTINGS_QUERY_KEY = ["settings"];

/** Organization settings: name, logo, default timezone. */
export function useSettings() {
	return useQuery({
		queryKey: SETTINGS_QUERY_KEY,
		queryFn: settingsApi.get,
		staleTime: 5 * 60 * 1000,
	});
}
