import { z } from "zod";
import { BookingPolicyFieldsSchema } from "./booking-policy";

/**
 * Machine-readable category for space types.
 * Provides stable identity independent of display name.
 *
 * - "workspace" — desks (point-placed, portrait-driven)
 * - "spot"      — generic reservable markers placed over object visuals
 *                 (couch, gaming area, phone booth, …)
 * - "aoi"       — Area of Interest: informational, NEVER reservable
 */
export const SpaceTypeCategorySchema = z.enum([
	"workspace",
	"spot",
	"room",
	"office",
	"parking",
	"aoi",
]);
export type SpaceTypeCategory = z.infer<typeof SpaceTypeCategorySchema>;

/**
 * Categories that count as "a personal workspace" for daily-status purposes —
 * checking in to one of these marks the user "in office". Use this instead of
 * matching on space-type NAMES (names are display-only).
 */
export function isWorkspaceCategory(category: SpaceTypeCategory): boolean {
	return category === "workspace" || category === "spot";
}

/**
 * Space Type Schema
 *
 * Defines the behavior and defaults for a category of spaces.
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   name: "Workspace",
 *   prefix: "W",
 *   category: "workspace",
 *   description: "Reservable workspace (desk, spot, or custom)",
 *   is_single_capacity: true,
 *   is_reservable_default: true
 * }
 */
export const SpaceTypeSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Display name */
	name: z.string().min(1),
	/** Short prefix for labels (1-3 uppercase alphanumeric chars, e.g., "D", "MR", "B") */
	prefix: z
		.string()
		.min(1)
		.max(3)
		.regex(/^[A-Z0-9]+$/, "Prefix must be 1-3 uppercase alphanumeric characters"),
	/** Machine-readable category — stable identity for tabs/colors/gates (names are display-only) */
	category: SpaceTypeCategorySchema,
	/** Description of this space type */
	description: z.string().default(""),
	/** Whether spaces of this type are single-occupancy */
	is_single_capacity: z.boolean().default(true),
	/** Default reservable state for new spaces of this type */
	is_reservable_default: z.boolean().default(true),
	/** Booking policy configuration for this space type */
	booking_policy: BookingPolicyFieldsSchema.optional(),
	/** When this space type was created */
	created_at: z.date(),
	/** When this space type was last updated */
	updated_at: z.date(),
});
export type SpaceType = z.infer<typeof SpaceTypeSchema>;

/**
 * Create Space Type Schema
 *
 * For creating new space types. Omits auto-generated fields.
 */
export const CreateSpaceTypeSchema = SpaceTypeSchema.omit({
	_id: true,
	created_at: true,
	updated_at: true,
}).extend({
	description: z.string().optional(),
	is_single_capacity: z.boolean().optional(),
	is_reservable_default: z.boolean().optional(),
	booking_policy: BookingPolicyFieldsSchema.optional(),
});
export type CreateSpaceTypeInput = z.infer<typeof CreateSpaceTypeSchema>;

/**
 * Update Space Type Schema
 *
 * For partial updates to space types.
 */
export const UpdateSpaceTypeSchema = CreateSpaceTypeSchema.partial();
export type UpdateSpaceTypeInput = z.infer<typeof UpdateSpaceTypeSchema>;
