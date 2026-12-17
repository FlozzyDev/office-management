import { z } from "zod";

/**
 * User Department Schema
 *
 * Represents a department in the organization hierarchy.
 * Departments can originate from Google OrgUnits (sync) or be created manually.
 * Supports a tree structure with up to 3 levels (depth 0-2).
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   name: "Frontend",
 *   description: "Frontend engineering team",
 *   parentId: "507f1f77bcf86cd799439010",
 *   depth: 2,
 *   path: "Engineering > Platform > Frontend",
 *   syncSource: "google",
 *   externalId: "/Engineering/Platform/Frontend"
 * }
 */

export const UserDepartmentSyncSourceSchema = z.enum(["google", "manual"]);
export type UserDepartmentSyncSource = z.infer<typeof UserDepartmentSyncSourceSchema>;

export const UserDepartmentSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Display name */
	name: z.string().min(1).max(200),
	/** Optional description */
	description: z.string().max(500).optional(),
	/** Parent department ID (null for root departments) */
	parentId: z.string().nullable().default(null),
	/** Depth in the tree (0-2) */
	depth: z.number().int().min(0).max(2).default(0),
	/** Human-readable path (e.g., "Engineering > Platform > Frontend") */
	path: z.string().default(""),
	/** Where this department originated from */
	syncSource: UserDepartmentSyncSourceSchema.default("manual"),
	/** External identifier for synced departments (e.g., orgUnitId) */
	externalId: z.string().optional(),
	/** When this department was created */
	createdAt: z.date(),
	/** When this department was last updated */
	updatedAt: z.date(),
});
export type UserDepartment = z.infer<typeof UserDepartmentSchema>;

/**
 * Create User Department Schema
 *
 * For creating new departments. Omits auto-generated fields.
 */
export const CreateUserDepartmentSchema = UserDepartmentSchema.omit({
	_id: true,
	createdAt: true,
	updatedAt: true,
}).extend({
	parentId: z.string().nullable().optional(),
	depth: z.number().int().min(0).max(2).optional(),
	path: z.string().optional(),
	syncSource: UserDepartmentSyncSourceSchema.optional(),
	externalId: z.string().optional(),
});
export type CreateUserDepartmentInput = z.infer<typeof CreateUserDepartmentSchema>;

/**
 * Update User Department Schema
 *
 * For partial updates to departments.
 */
export const UpdateUserDepartmentSchema = CreateUserDepartmentSchema.partial();
export type UpdateUserDepartmentInput = z.infer<typeof UpdateUserDepartmentSchema>;
