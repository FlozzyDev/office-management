import { useQuery } from "@tanstack/react-query";
import { userGroupsApi } from "@/lib/api";
import type { UserGroup } from "@/lib/api";

/**
 * Shared hook for fetching user groups with 5-minute cache.
 * Use this instead of directly calling userGroupsApi.list in components.
 *
 * User groups change moderately often, so we use a balanced cache
 * time to reduce redundant requests while staying reasonably fresh.
 *
 * @example
 * const { userGroups, isLoading, getUserGroup } = useUserGroups();
 *
 * // Get a specific group
 * const engineeringGroup = getUserGroup(groupId);
 */
export function useUserGroups() {
	const {
		data: userGroups = [],
		isLoading,
		error,
	} = useQuery<UserGroup[]>({
		queryKey: ["user-groups"],
		queryFn: userGroupsApi.list,
		staleTime: 5 * 60 * 1000, // 5 minutes
		gcTime: 10 * 60 * 1000, // 10 minutes
	});

	// Helper to find a user group by ID
	const getUserGroup = (id: string | undefined): UserGroup | undefined => {
		if (!id) return undefined;
		return userGroups.find((g) => g._id === id);
	};

	return { userGroups, isLoading, error, getUserGroup };
}
