import { z } from "zod";
import { AssignmentSchema } from "./space";

/**
 * Space Group Schema
 *
 * Admin-defined groups for organizing spaces within a floor ("Executive
 * Desks", "Sales Pod"). Member spaces render the group's color as a small
 * tag on the map. Assignments attached to the group are inherited by every
 * member space (union with the space's own assignments) — see
 * `evaluateSpaceAccess` in apps/api access-control.service.
 * Spaces from different types CAN share the same group.
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   place_id: "507f1f77bcf86cd799439022", // Floor ID
 *   name: "North Wing Desks",
 *   description: "Desks in the north wing area",
 *   color: "#5C9069"
 * }
 */
export const SpaceGroupSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Reference to the Floor this group belongs to */
	place_id: z.string(),
	/** Display name */
	name: z.string().min(1),
	/** Optional description */
	description: z.string().default(""),
	/** Color for the on-map tag (hex, from SPACE_GROUP_COLOR_PRESETS) */
	color: z.string().optional(),
	/** Array of space IDs that belong to this group (bi-directional tracking) */
	memberIds: z.array(z.string()).default([]),
	/** Group-level assignments — inherited by every member space */
	assignments: z.array(AssignmentSchema).default([]),
	/** When true, only assignees can reserve member spaces. When false, the
	 *  assignments are associative only. */
	restrict_to_assignments: z.boolean().default(false),
	/** When this group was created */
	created_at: z.date(),
	/** When this group was last updated */
	updated_at: z.date(),
});
export type SpaceGroup = z.infer<typeof SpaceGroupSchema>;

/**
 * Create Space Group Schema
 *
 * For creating new groups. Omits auto-generated fields.
 */
export const CreateSpaceGroupSchema = SpaceGroupSchema.omit({
	_id: true,
	created_at: true,
	updated_at: true,
}).extend({
	description: z.string().optional(),
	color: z.string().optional(),
	memberIds: z.array(z.string()).optional(),
	assignments: z.array(AssignmentSchema).optional(),
	restrict_to_assignments: z.boolean().optional(),
});
export type CreateSpaceGroupInput = z.infer<typeof CreateSpaceGroupSchema>;

/**
 * Update Space Group Schema
 *
 * For partial updates to groups.
 */
export const UpdateSpaceGroupSchema = CreateSpaceGroupSchema.omit({
	place_id: true, // Cannot change the floor
}).partial();
export type UpdateSpaceGroupInput = z.infer<typeof UpdateSpaceGroupSchema>;
