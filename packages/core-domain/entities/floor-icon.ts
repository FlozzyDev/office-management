import { z } from "zod";

/** Icon size tiers: an item marker, a room marker, a large marker. */
export const IconSizeTierSchema = z.enum(["item", "room", "large"]);
export type IconSizeTier = z.infer<typeof IconSizeTierSchema>;

/**
 * Floor Icon Schema
 *
 * An instance of an IconTemplate placed on a specific Floor.
 * The actual position is stored in Layout.positions[floorIcon._id].
 *
 * FloorIcons are things like:
 * - Elevator markers
 * - Restroom signs
 * - Exit signs
 * - Equipment locations
 *
 * Unlike IconTemplates (which are reusable templates), FloorIcons are
 * specific instances on a floor with their own name and properties.
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   floor_id: "floor_123",
 *   template_id: "elevator_template",
 *   name: "Main Elevator",
 *   description: "Main elevator bank"
 * }
 */
export const FloorIconSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Reference to parent Floor place */
	floor_id: z.string(),
	/** Reference to IconTemplate */
	template_id: z.string(),
	/** Instance name (e.g., "Main Elevator", "North Restroom") */
	name: z.string().min(1),
	/** Optional description shown on click */
	description: z.string().optional(),
	/** Show the name as an on-canvas label. Absent = renderer default (visible). */
	show_label: z.boolean().optional(),
	/** Flat tint color (hex) snapshotted from the palette's default-color
	 * picker at placement. Absent = authored grey (#8A8578). */
	color: z.string().optional(),
	/** Size tier the icon was placed at */
	size_tier: IconSizeTierSchema.optional(),
	/** When this icon was created */
	created_at: z.date().optional(),
	/** When this icon was last updated */
	updated_at: z.date().optional(),
});
export type FloorIcon = z.infer<typeof FloorIconSchema>;

/**
 * Create Floor Icon Schema
 *
 * For creating new floor icons. Omits auto-generated fields.
 */
export const CreateFloorIconSchema = z.object({
	floor_id: z.string(),
	template_id: z.string(),
	name: z.string().min(1),
	description: z.string().optional(),
	show_label: z.boolean().optional(),
	color: z.string().optional(),
	size_tier: IconSizeTierSchema.optional(),
});
export type CreateFloorIconInput = z.infer<typeof CreateFloorIconSchema>;

/**
 * Update Floor Icon Schema
 *
 * For partial updates to floor icons.
 */
export const UpdateFloorIconSchema = CreateFloorIconSchema.partial();
export type UpdateFloorIconInput = z.infer<typeof UpdateFloorIconSchema>;
