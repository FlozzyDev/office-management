import { useQuery } from "@tanstack/react-query";
import { rolesApi } from "@/lib/api";
import type { Role } from "@/lib/api";

/**
 * Shared hook for fetching roles with 30-minute cache.
 * Use this instead of directly calling rolesApi.list in components.
 *
 * Roles rarely change, so we cache aggressively to avoid
 * unnecessary network requests across the app.
 *
 * @example
 * const { roles, isLoading, getRole } = useRoles();
 *
 * // Get a specific role
 * const adminRole = getRole(user.roleId);
 */
export function useRoles() {
	const {
		data: roles = [],
		isLoading,
		error,
	} = useQuery<Role[]>({
		queryKey: ["roles"],
		queryFn: rolesApi.list,
		staleTime: 30 * 60 * 1000, // 30 minutes
		gcTime: 60 * 60 * 1000, // 1 hour (formerly cacheTime)
	});

	// Helper to find a role by ID
	const getRole = (id: string | undefined): Role | undefined => {
		if (!id) return undefined;
		return roles.find((r) => r._id === id);
	};

	return { roles, isLoading, error, getRole };
}
