/**
 * Permission System
 *
 * Defines the available permissions for the RBAC system.
 * Permissions are grouped by category for UI organization.
 */

/**
 * All available permissions in the system
 */
export const PERMISSIONS = [
	"view_admin",
	"manage_users",
	"view_users",
	"manage_user_groups",
	"manage_places",
	"manage_spaces",
	"manage_roles",
	"manage_settings",
	"manage_organization",
	"book_spaces",
	"book_for_others",
	"manage_reservations",
	"view_maps",
] as const;

export type Permission = (typeof PERMISSIONS)[number];

/**
 * Permission metadata for UI display
 */
export interface PermissionMeta {
	/** Permission identifier */
	id: Permission;
	/** Human-readable label */
	label: string;
	/** Description of what the permission grants */
	description: string;
	/** Category for grouping in UI */
	category: "admin" | "spaces" | "users";
}

/**
 * Permission metadata keyed by permission ID
 */
export const PERMISSION_META: Record<Permission, PermissionMeta> = {
	view_admin: {
		id: "view_admin",
		label: "View Admin Dashboard",
		description: "Access the admin dashboard and view organization settings",
		category: "admin",
	},
	manage_users: {
		id: "manage_users",
		label: "Manage Users",
		description: "Create, edit, and deactivate user accounts",
		category: "users",
	},
	view_users: {
		id: "view_users",
		label: "View Users",
		description: "View user directory and profiles (read-only)",
		category: "users",
	},
	manage_user_groups: {
		id: "manage_user_groups",
		label: "Manage User Groups",
		description: "Create and manage user groups and their memberships",
		category: "users",
	},
	manage_roles: {
		id: "manage_roles",
		label: "Manage Roles",
		description: "Create, edit, and delete custom roles and their permissions",
		category: "users",
	},
	manage_places: {
		id: "manage_places",
		label: "Manage Places",
		description: "Create and configure campuses, buildings, floors, and rooms",
		category: "spaces",
	},
	manage_spaces: {
		id: "manage_spaces",
		label: "Manage Spaces",
		description: "Configure space types, groups, and bookable resources",
		category: "spaces",
	},
	manage_settings: {
		id: "manage_settings",
		label: "Manage Settings",
		description: "Configure organization-wide settings and integrations",
		category: "admin",
	},
	manage_organization: {
		id: "manage_organization",
		label: "Manage Organization",
		description: "Transfer ownership and other owner-only actions",
		category: "admin",
	},
	book_spaces: {
		id: "book_spaces",
		label: "Book Spaces",
		description: "Create and manage space bookings and reservations",
		category: "spaces",
	},
	book_for_others: {
		id: "book_for_others",
		label: "Book for Others",
		description: "Create reservations on behalf of other users",
		category: "spaces",
	},
	manage_reservations: {
		id: "manage_reservations",
		label: "Manage Reservations",
		description: "Edit, cancel, check in/out, and reassign reservations for other users",
		category: "spaces",
	},
	view_maps: {
		id: "view_maps",
		label: "View Maps",
		description: "View interactive floor maps and space locations",
		category: "spaces",
	},
};

/**
 * Permission categories for UI grouping
 */
export const PERMISSION_CATEGORIES = {
	admin: {
		label: "Administration",
		permissions: ["view_admin", "manage_settings", "manage_organization"] as Permission[],
	},
	users: {
		label: "User Management",
		permissions: [
			"manage_users",
			"view_users",
			"manage_user_groups",
			"manage_roles",
		] as Permission[],
	},
	spaces: {
		label: "Space Management",
		permissions: [
			"manage_places",
			"manage_spaces",
			"book_spaces",
			"book_for_others",
			"manage_reservations",
			"view_maps",
		] as Permission[],
	},
};

/**
 * Default permissions for system roles
 *
 * System roles: Owner, Organization Admin, Site Manager, Member, Visitor, Attendee Only
 */
export const DEFAULT_ROLE_PERMISSIONS = {
	/** Owner gets every permission */
	owner: [...PERMISSIONS] as Permission[],
	/** Organization Admin gets all except organization management */
	organizationAdmin: PERMISSIONS.filter((p) => p !== "manage_organization") as Permission[],
	/** Site Manager gets scoped place/space management + user management */
	siteManager: [
		"view_admin",
		"manage_users",
		"view_users",
		"manage_places",
		"manage_spaces",
		"book_spaces",
		"book_for_others",
		"manage_reservations",
		"view_maps",
	] as Permission[],
	/** Member gets view users, book spaces and view maps */
	member: ["view_users", "book_spaces", "view_maps"] as Permission[],
	/** Visitor gets book spaces and view maps only (no user directory) */
	visitor: ["book_spaces", "view_maps"] as Permission[],
	/** Attendee Only — zero permissions, placeholder for calendar sync */
	attendeeOnly: [] as Permission[],
};

/**
 * System role names
 */
export const SYSTEM_ROLE_NAMES = [
	"Owner",
	"Organization Admin",
	"Site Manager",
	"Member",
	"Visitor",
	"Attendee Only",
] as const;

export type SystemRoleName = (typeof SYSTEM_ROLE_NAMES)[number];

/**
 * Role hierarchy levels - higher number = more authority
 */
export const ROLE_HIERARCHY: Record<SystemRoleName, number> = {
	Owner: 100,
	"Organization Admin": 80,
	"Site Manager": 60,
	Member: 20,
	Visitor: 10,
	"Attendee Only": 5,
};

/**
 * Check if assigner can assign target role to a user
 *
 * Rules:
 * - Owner can assign ANY role (including promoting someone to Owner)
 * - Others can only assign roles BELOW their level
 * - Cannot assign your own level or above
 *
 * @param assignerRoleName - The role name of the user attempting to assign
 * @param targetRoleName - The role name being assigned
 * @returns true if the assignment is allowed
 */
export function canAssignRole(assignerRoleName: string, targetRoleName: string): boolean {
	// Owner can do anything
	if (assignerRoleName === "Owner") return true;

	const assignerLevel = ROLE_HIERARCHY[assignerRoleName as SystemRoleName] ?? 0;
	const targetLevel = ROLE_HIERARCHY[targetRoleName as SystemRoleName] ?? 0;

	// Can only assign roles strictly below your level
	return assignerLevel > targetLevel;
}
