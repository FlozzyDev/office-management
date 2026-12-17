import { z } from "zod";

/**
 * Amenity Schema
 *
 * Searchable attributes for spaces. Used for filtering
 * and displaying space features.
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   name: "Monitor",
 *   description: "External display available"
 * }
 */
export const AmenitySchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Display name */
	name: z.string().min(1),
	/** Description of this amenity */
	description: z.string().default(""),
	/** When this amenity was created */
	created_at: z.date(),
	/** When this amenity was last updated */
	updated_at: z.date(),
});
export type Amenity = z.infer<typeof AmenitySchema>;

/**
 * Create Amenity Schema
 *
 * For creating new amenities. Omits auto-generated fields.
 */
export const CreateAmenitySchema = AmenitySchema.omit({
	_id: true,
	created_at: true,
	updated_at: true,
}).extend({
	description: z.string().optional(),
});
export type CreateAmenityInput = z.infer<typeof CreateAmenitySchema>;

/**
 * Update Amenity Schema
 *
 * For partial updates to amenities.
 */
export const UpdateAmenitySchema = CreateAmenitySchema.partial();
export type UpdateAmenityInput = z.infer<typeof UpdateAmenitySchema>;
