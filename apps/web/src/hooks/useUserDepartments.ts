import { useQuery } from "@tanstack/react-query";
import { userDepartmentsApi } from "@/lib/api";
import type { UserDepartment } from "@/lib/api";

/**
 * Shared hook for fetching user departments with 5-minute cache.
 * Use this instead of directly calling userDepartmentsApi.list in components.
 *
 * User departments change moderately often, so we use a balanced cache
 * time to reduce redundant requests while staying reasonably fresh.
 *
 * @example
 * const { userDepartments, isLoading, getUserDepartment } = useUserDepartments();
 *
 * // Get a specific department
 * const engineering = getUserDepartment(user.departmentId);
 */
export function useUserDepartments() {
	const {
		data: userDepartments = [],
		isLoading,
		error,
	} = useQuery<UserDepartment[]>({
		queryKey: ["user-departments"],
		queryFn: userDepartmentsApi.list,
		staleTime: 5 * 60 * 1000, // 5 minutes
		gcTime: 10 * 60 * 1000, // 10 minutes
	});

	// Helper to find a user department by ID
	const getUserDepartment = (id: string | undefined): UserDepartment | undefined => {
		if (!id) return undefined;
		return userDepartments.find((d) => d._id === id);
	};

	return { userDepartments, isLoading, error, getUserDepartment };
}
