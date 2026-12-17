import { z } from "zod";
import { PERMISSIONS, type Permission } from "./permission";

/**
 * Role Schema
 *
 * Defines a role with a set of permissions. Roles are assigned directly
 * to users via `user.roleId`. Whether a user can access admin areas is
 * gated by the `view_admin` permission, not a separate access level.
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   name: "Owner",
 *   description: "Organization owner with full access",
 *   permissions: [...allPermissions],
 *   isSystem: true,
 *   isDefault: false,
 *   isOwner: true
 * }
 */
export const RoleSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Display name (unique per org) */
	name: z.string().min(1).max(100),
	/** Optional description of the role's purpose */
	description: z.string().max(500).optional(),
	/** Array of permission identifiers */
	permissions: z.array(z.enum(PERMISSIONS)),
	/** System roles cannot be deleted */
	isSystem: z.boolean().default(false),
	/** Default role is assigned to new users (SCIM, invites) */
	isDefault: z.boolean().default(false),
	/** Owner role - only ONE user per org can have this */
	isOwner: z.boolean().default(false),
	/** When this role was created */
	createdAt: z.date(),
	/** When this role was last updated */
	updatedAt: z.date(),
});
export type Role = z.infer<typeof RoleSchema>;

/**
 * Create Role Schema
 *
 * For creating new roles. Omits auto-generated fields.
 */
export const CreateRoleSchema = RoleSchema.omit({
	_id: true,
	createdAt: true,
	updatedAt: true,
}).extend({
	description: z.string().max(500).optional(),
	isSystem: z.boolean().optional(),
	isDefault: z.boolean().optional(),
	isOwner: z.boolean().optional(),
});
export type CreateRoleInput = z.infer<typeof CreateRoleSchema>;

/**
 * Update Role Schema
 *
 * For partial updates to roles.
 */
export const UpdateRoleSchema = CreateRoleSchema.partial();
export type UpdateRoleInput = z.infer<typeof UpdateRoleSchema>;

/**
 * Role Summary Schema
 *
 * Lightweight version for dropdowns and lists.
 */
export const RoleSummarySchema = z.object({
	_id: z.string(),
	name: z.string(),
	isSystem: z.boolean(),
	isDefault: z.boolean(),
	permissionCount: z.number(),
});
export type RoleSummary = z.infer<typeof RoleSummarySchema>;

/**
 * Check if a role has a specific permission
 */
export function roleHasPermission(role: Role, permission: Permission): boolean {
	return role.permissions.includes(permission);
}

/**
 * Get the union of permissions from multiple roles
 */
export function mergeRolePermissions(roles: Role[]): Permission[] {
	const permissionSet = new Set<Permission>();
	for (const role of roles) {
		for (const permission of role.permissions) {
			permissionSet.add(permission);
		}
	}
	return Array.from(permissionSet);
}
