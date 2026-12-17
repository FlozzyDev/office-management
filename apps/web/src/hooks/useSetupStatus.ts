import { meApi } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";

/** Which optional parts of the install are configured (GET /api/setup/status). */
export function useSetupStatus() {
	return useQuery({
		queryKey: ["setup-status"],
		queryFn: meApi.getSetupStatus,
		staleTime: 5 * 60 * 1000,
	});
}
