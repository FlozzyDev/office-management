import { Navigate } from "react-router-dom";
import type { Permission } from "@app/core-domain";
import { usePermissions } from "@/hooks/usePermissions";

interface RoleBasedRouteProps {
	/** Permission(s) required to access this route */
	permission?: Permission | Permission[];
	/** If true, require admin dashboard access (not "none") */
	requireAdmin?: boolean;
	/** If true, require ALL permissions. If false, require ANY. Default: true */
	requireAll?: boolean;
	/** Where to redirect if access denied. Default: "/my-dashboard" */
	redirectTo?: string;
	/** Content to render if access granted */
	children: React.ReactNode;
}

/**
 * Route protection component based on user permissions
 *
 * Redirects to a fallback route if the user doesn't have required permissions.
 *
 * @example
 * // Require admin access
 * <Route path="/users" element={
 *   <RoleBasedRoute requireAdmin permission="manage_users">
 *     <UsersPage />
 *   </RoleBasedRoute>
 * } />
 *
 * @example
 * // Require specific permission only
 * <Route path="/maps/*" element={
 *   <RoleBasedRoute permission="view_maps">
 *     <MapsRoutes />
 *   </RoleBasedRoute>
 * } />
 */
export function RoleBasedRoute({
	permission,
	requireAdmin = false,
	requireAll = true,
	redirectTo = "/my-dashboard",
	children,
}: RoleBasedRouteProps) {
	const { hasAllPermissions, hasAnyPermission, canAccessAdminDashboard } = usePermissions();

	// Check admin access requirement
	if (requireAdmin && !canAccessAdminDashboard) {
		return <Navigate to={redirectTo} replace />;
	}

	// Check specific permission requirement
	if (permission) {
		const perms = Array.isArray(permission) ? permission : [permission];
		const hasAccess = requireAll ? hasAllPermissions(...perms) : hasAnyPermission(...perms);

		if (!hasAccess) {
			return <Navigate to={redirectTo} replace />;
		}
	}

	return <>{children}</>;
}
