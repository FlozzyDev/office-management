import { useAuthStore } from "@/lib/store";
import type { Permission } from "@app/core-domain";

/**
 * Hook for checking user permissions
 *
 * Provides utilities for checking if the current user has specific permissions
 * based on their role's permission array stored in the auth store.
 */
export function usePermissions() {
	const { user } = useAuthStore();
	const permissions = user?.permissions ?? [];

	/**
	 * Check if user has a specific permission
	 */
	const hasPermission = (perm: Permission): boolean => permissions.includes(perm);

	/**
	 * Check if user has any of the specified permissions
	 */
	const hasAnyPermission = (...perms: Permission[]): boolean =>
		perms.some((p) => permissions.includes(p));

	/**
	 * Check if user has all of the specified permissions
	 */
	const hasAllPermissions = (...perms: Permission[]): boolean =>
		perms.every((p) => permissions.includes(p));

	/**
	 * Whether user can access admin areas
	 */
	const canAccessAdminDashboard = permissions.includes("view_admin");

	/**
	 * Whether user is the organization Owner
	 */
	const isOwner = user?.roleName === "Owner";

	/**
	 * Whether user is an admin (Owner or Organization Admin)
	 */
	const isAdmin = user?.roleName === "Owner" || user?.roleName === "Organization Admin";

	return {
		permissions,
		hasPermission,
		hasAnyPermission,
		hasAllPermissions,
		canAccessAdminDashboard,
		isOwner,
		isAdmin,
		roleName: user?.roleName,
	};
}
