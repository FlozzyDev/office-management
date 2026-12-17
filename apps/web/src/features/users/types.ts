/**
 * Types for the Users feature
 *
 * Re-exports API types and adds UI-specific types for the visual Users UX.
 */

// Re-export API types for convenience
export type {
	User,
	Role,
	UserGroup,
	Permission,
	CreateUserRequest,
	UpdateUserRequest,
	CreateRoleRequest,
	UpdateRoleRequest,
	CreateUserGroupRequest,
	UpdateUserGroupRequest,
} from "@/lib/api";

// Role zone styling
export interface RoleStyle {
	bg: string;
	bgDark: string;
	text: string;
	textDark: string;
	border: string;
	borderDark: string;
}

export const ROLE_STYLES: Record<string, RoleStyle> = {
	admin: {
		bg: "bg-violet-600",
		bgDark: "",
		text: "text-white",
		textDark: "",
		border: "border-violet-600",
		borderDark: "",
	},
	manager: {
		bg: "bg-teal-600",
		bgDark: "",
		text: "text-white",
		textDark: "",
		border: "border-teal-600",
		borderDark: "",
	},
	member: {
		bg: "bg-gray-500",
		bgDark: "",
		text: "text-white",
		textDark: "",
		border: "border-gray-500",
		borderDark: "",
	},
	// Fallback for custom roles
	default: {
		bg: "bg-blue-600",
		bgDark: "",
		text: "text-white",
		textDark: "",
		border: "border-blue-600",
		borderDark: "",
	},
};

// Get role style by name (case-insensitive)
export function getRoleStyle(roleName: string): RoleStyle {
	const lower = roleName.toLowerCase();
	if (lower === "admin") return ROLE_STYLES.admin;
	if (lower === "manager") return ROLE_STYLES.manager;
	if (lower === "member") return ROLE_STYLES.member;
	return ROLE_STYLES.default;
}

// Permission metadata for display
export interface PermissionMeta {
	key: string;
	label: string;
	description: string;
	category: "admin" | "users" | "spaces" | "content";
}

export const PERMISSION_METADATA: PermissionMeta[] = [
	{
		key: "view_admin",
		label: "View Admin Dashboard",
		description: "Access the admin dashboard",
		category: "admin",
	},
	{
		key: "manage_users",
		label: "Manage Users",
		description: "Create, edit, and delete users",
		category: "users",
	},
	{
		key: "manage_user_groups",
		label: "Manage Groups",
		description: "Create and manage user groups",
		category: "users",
	},
	{
		key: "manage_roles",
		label: "Manage Roles",
		description: "Create and edit roles and permissions",
		category: "admin",
	},
	{
		key: "manage_places",
		label: "Manage Places",
		description: "Create and edit campuses, buildings, floors, rooms",
		category: "spaces",
	},
	{
		key: "manage_spaces",
		label: "Manage Spaces",
		description: "Configure space settings and availability",
		category: "spaces",
	},
	{
		key: "manage_settings",
		label: "Manage Settings",
		description: "Configure organization settings",
		category: "admin",
	},
	{
		key: "book_spaces",
		label: "Book Spaces",
		description: "Reserve meeting rooms and workspaces",
		category: "spaces",
	},
	{
		key: "view_maps",
		label: "View Maps",
		description: "Access campus and building maps",
		category: "content",
	},
];

// Group permissions by category for organized display
export function getPermissionsByCategory(): Record<string, PermissionMeta[]> {
	const categories: Record<string, PermissionMeta[]> = {
		admin: [],
		users: [],
		spaces: [],
		content: [],
	};

	for (const perm of PERMISSION_METADATA) {
		categories[perm.category].push(perm);
	}

	return categories;
}
