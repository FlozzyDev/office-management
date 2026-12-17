/**
 * User Factory
 *
 * Factory functions for creating test users with proper permissions.
 * Uses DEFAULT_ROLE_PERMISSIONS from core-domain as single source of truth.
 */

import type { CurrentUser } from "@/lib/api";
import {
	DEFAULT_ROLE_PERMISSIONS,
	type Permission,
	SYSTEM_ROLE_NAMES,
	type SystemRoleName,
} from "@app/core-domain";

/**
 * Role key mapping from display name to DEFAULT_ROLE_PERMISSIONS key
 */
const ROLE_KEY_MAP: Record<SystemRoleName, keyof typeof DEFAULT_ROLE_PERMISSIONS> = {
	Owner: "owner",
	"Organization Admin": "organizationAdmin",
	"Site Manager": "siteManager",
	Member: "member",
	Visitor: "visitor",
	"Attendee Only": "attendeeOnly",
};

/**
 * Create a mock CurrentUser for testing
 *
 * @param role - System role name
 * @param overrides - Optional overrides for any CurrentUser field
 * @returns CurrentUser with correct permissions for the role
 *
 * @example
 * const owner = createUser("Owner");
 * const member = createUser("Member", { id: "custom-id" });
 */
export function createUser(role: SystemRoleName, overrides?: Partial<CurrentUser>): CurrentUser {
	const roleKey = ROLE_KEY_MAP[role];
	const permissions = [...DEFAULT_ROLE_PERMISSIONS[roleKey]];

	return {
		id: `test-user-${role.toLowerCase().replace(/\s+/g, "-")}`,
		email: `${role.toLowerCase().replace(/\s+/g, ".")}@test.com`,
		name: `Test ${role}`,
		roleId: `role-${role.toLowerCase().replace(/\s+/g, "-")}`,
		roleName: role,
		permissions,
		isOwner: role === "Owner",
		weekStartDay: "monday",
		...overrides,
	};
}

/**
 * Get all system role names for parameterized tests
 */
export const ALL_ROLE_NAMES = [...SYSTEM_ROLE_NAMES];

/**
 * Get all roles that have a specific permission
 */
export function getRolesWithPermission(permission: Permission): SystemRoleName[] {
	return ALL_ROLE_NAMES.filter((role) => {
		const roleKey = ROLE_KEY_MAP[role];
		return DEFAULT_ROLE_PERMISSIONS[roleKey].includes(permission);
	});
}

/**
 * Get all roles that do NOT have a specific permission
 */
export function getRolesWithoutPermission(permission: Permission): SystemRoleName[] {
	return ALL_ROLE_NAMES.filter((role) => {
		const roleKey = ROLE_KEY_MAP[role];
		return !DEFAULT_ROLE_PERMISSIONS[roleKey].includes(permission);
	});
}

/**
 * Permission sets for common test scenarios
 */
export const TEST_PERMISSION_SETS = {
	/** Roles that can manage spaces (edit maps) */
	canManageSpaces: getRolesWithPermission("manage_spaces"),
	/** Roles that cannot manage spaces */
	cannotManageSpaces: getRolesWithoutPermission("manage_spaces"),
	/** Roles that can manage places (create sites/buildings/floors, access onboarding) */
	canManagePlaces: getRolesWithPermission("manage_places"),
	/** Roles that cannot manage places */
	cannotManagePlaces: getRolesWithoutPermission("manage_places"),
	/** Roles with admin access (view_admin permission) */
	adminAccess: getRolesWithPermission("view_admin"),
	/** Roles without admin access */
	noAdminAccess: getRolesWithoutPermission("view_admin"),
	/** Admin roles (Owner and Org Admin) */
	adminRoles: ["Owner", "Organization Admin"] as SystemRoleName[],
	/** Non-admin roles */
	nonAdminRoles: ["Site Manager", "Member", "Visitor"] as SystemRoleName[],
};

/**
 * Create mock auth store state for testing
 */
export function createMockAuthState(user: CurrentUser | null): {
	user: CurrentUser | null;
	status: "ready" | "loading";
} {
	return {
		user,
		status: user ? "ready" : "loading",
	};
}
