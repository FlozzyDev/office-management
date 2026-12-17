import type { Permission } from "@app/core-domain";
import { usePermissions } from "@/hooks/usePermissions";

interface PermissionGateProps {
	/** Permission(s) required to render children */
	permission: Permission | Permission[];
	/** If true, require ALL permissions. If false, require ANY. Default: true */
	requireAll?: boolean;
	/** Content to render if permission check fails */
	fallback?: React.ReactNode;
	/** Content to render if permission check passes */
	children: React.ReactNode;
}

/**
 * Conditionally renders children based on user permissions
 *
 * @example
 * // Single permission
 * <PermissionGate permission="manage_users">
 *   <UserManagementPanel />
 * </PermissionGate>
 *
 * @example
 * // Multiple permissions - require ALL
 * <PermissionGate permission={["manage_users", "manage_roles"]} requireAll>
 *   <AdminPanel />
 * </PermissionGate>
 *
 * @example
 * // Multiple permissions - require ANY
 * <PermissionGate permission={["manage_places", "view_maps"]} requireAll={false}>
 *   <MapControls />
 * </PermissionGate>
 */
export function PermissionGate({
	permission,
	requireAll = true,
	fallback = null,
	children,
}: PermissionGateProps) {
	const { hasAnyPermission, hasAllPermissions } = usePermissions();

	const perms = Array.isArray(permission) ? permission : [permission];
	const hasAccess = requireAll ? hasAllPermissions(...perms) : hasAnyPermission(...perms);

	return hasAccess ? <>{children}</> : <>{fallback}</>;
}
