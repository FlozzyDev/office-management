import { z } from "zod";
import { OBJECT_THEME_IDS } from "../constants/object-themes";

/**
 * Floor Object Schema
 *
 * An instance of an ObjectTemplate placed on a specific Floor.
 * The actual position is stored in Layout.positions[floorObject._id].
 *
 * FloorObjects are decorative or functional items like:
 * - Plants
 * - Furniture (couches, chairs not tied to desks)
 * - Partitions
 * - Decorative elements
 *
 * Unlike ObjectTemplates (which are reusable templates), FloorObjects are
 * specific instances on a floor with their own name and properties.
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   floor_id: "floor_123",
 *   template_id: "plant_template",
 *   name: "Lobby Plant 1"
 * }
 */
export const FloorObjectSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Reference to parent Floor place */
	floor_id: z.string(),
	/** Reference to ObjectTemplate */
	template_id: z.string(),
	/** Instance name (e.g., "Lobby Plant 1", "Lounge Couch") */
	name: z.string().min(1),
	/** Optional description shown on click */
	description: z.string().optional(),
	/** Color theme (finish) snapshotted from the palette at placement.
	 * Absent = grey (the authored base). See constants/object-themes. */
	theme: z.enum(OBJECT_THEME_IDS).optional(),
	/** Space that makes this object bookable. Bookings live on the Space. */
	linked_space_id: z.string().optional(),
	/** When this object was created */
	created_at: z.date().optional(),
	/** When this object was last updated */
	updated_at: z.date().optional(),
});
export type FloorObject = z.infer<typeof FloorObjectSchema>;

/**
 * Create Floor Object Schema
 *
 * For creating new floor objects. Omits auto-generated fields.
 */
export const CreateFloorObjectSchema = z.object({
	floor_id: z.string(),
	template_id: z.string(),
	name: z.string().min(1),
	description: z.string().optional(),
	theme: z.enum(OBJECT_THEME_IDS).optional(),
	linked_space_id: z.string().optional(),
});
export type CreateFloorObjectInput = z.infer<typeof CreateFloorObjectSchema>;

/**
 * Update Floor Object Schema
 *
 * For partial updates to floor objects.
 */
export const UpdateFloorObjectSchema = CreateFloorObjectSchema.partial();
export type UpdateFloorObjectInput = z.infer<typeof UpdateFloorObjectSchema>;
