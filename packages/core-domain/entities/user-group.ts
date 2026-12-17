import { z } from "zod";

/**
 * User Group Schema
 *
 * Represents a group of users for organizational purposes.
 * Groups can be used for:
 * - Organizational structure (teams, departments)
 * - Directory sync (SCIM groups from IdP)
 * - Map area reservations (color-coded neighborhoods)
 *
 * Note: Roles are assigned directly to users, not inherited from groups.
 * Departments are now in a separate UserDepartment collection.
 *
 * Membership lives ONLY on the user side (`User.groupIds`) — the single
 * source of truth. Member lists and counts are derived by querying users,
 * never stored on the group document.
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   name: "Engineering",
 *   description: "Engineering team members",
 *   color: "#6366f1"
 * }
 */
export const UserGroupSourceSchema = z.enum([
	"manual",
	"google-group",
	"entra-group",
	"okta-group",
]);
export type UserGroupSource = z.infer<typeof UserGroupSourceSchema>;

export const UserGroupSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Display name (unique per org) */
	name: z.string().min(1).max(100),
	/** Optional description of the group's purpose */
	description: z.string().max(500).optional(),
	/** Hex color for visual identification (labels, map areas) */
	color: z
		.string()
		.regex(/^#[0-9A-Fa-f]{6}$/)
		.optional(),
	/** Where this group originated from */
	source: UserGroupSourceSchema.default("manual"),
	/** Email address for the group (e.g., Google Groups email) */
	email: z.string().email().optional(),
	/** External identifier for synced groups (e.g., Google Group ID) */
	externalId: z.string().optional(),
	/** When this group was created */
	createdAt: z.date(),
	/** When this group was last updated */
	updatedAt: z.date(),
});
export type UserGroup = z.infer<typeof UserGroupSchema>;

/**
 * Create User Group Schema
 *
 * For creating new user groups. Omits auto-generated fields.
 */
export const CreateUserGroupSchema = UserGroupSchema.omit({
	_id: true,
	createdAt: true,
	updatedAt: true,
}).extend({
	description: z.string().max(500).optional(),
	source: UserGroupSourceSchema.optional(),
	email: z.string().email().optional(),
	externalId: z.string().optional(),
});
export type CreateUserGroupInput = z.infer<typeof CreateUserGroupSchema>;

/**
 * Update User Group Schema
 *
 * For partial updates to user groups.
 */
export const UpdateUserGroupSchema = CreateUserGroupSchema.partial();
export type UpdateUserGroupInput = z.infer<typeof UpdateUserGroupSchema>;

/**
 * User Group Summary Schema
 *
 * Lightweight version for dropdowns and lists.
 */
export const UserGroupSummarySchema = z.object({
	_id: z.string(),
	name: z.string(),
	memberCount: z.number(),
});
export type UserGroupSummary = z.infer<typeof UserGroupSummarySchema>;

/**
 * UserGroup enriched with a computed member count
 * (derived from User.groupIds — see userGroupRepository.getAll)
 */
export const UserGroupWithCountSchema = UserGroupSchema.extend({
	memberCount: z.number(),
});
export type UserGroupWithCount = z.infer<typeof UserGroupWithCountSchema>;
