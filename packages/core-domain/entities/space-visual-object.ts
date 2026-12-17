import { z } from "zod";

/** Longest `svg_data` a space visual or icon template may carry. */
export const TEMPLATE_SVG_MAX_LENGTH = 100_000;

/** Palette groups for bookable pieces, as written by the library manifest. */
export const SpaceVisualCategorySchema = z.enum(["Desk", "Cubicle", "Parking Space", "Spot"]);
export type SpaceVisualCategory = z.infer<typeof SpaceVisualCategorySchema>;

/** A point in pixels measured from the centre of a piece. */
export const SeatAnchorSchema = z.object({ x: z.number(), y: z.number() });
export type SeatAnchor = z.infer<typeof SeatAnchorSchema>;

/**
 * Space Visual Object Schema
 *
 * A bookable piece from the library (desk, cubicle, parking space, spot).
 * One piece is one seat. Sizes are map pixels.
 */
export const SpaceVisualObjectSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Library manifest id (`family/variant`). Unique per organisation. */
	key: z.string().min(1),
	/** Display name of this piece (e.g. "Wide Desk") */
	name: z.string().min(1),
	/** Family key (e.g. "desk", "cubicle") */
	family: z.string().min(1),
	/** Display name of the family (e.g. "Desk") */
	family_name: z.string().min(1),
	/** Variant id within the family (e.g. "wide") */
	variant: z.string().min(1),
	/** Palette group */
	category: SpaceVisualCategorySchema,
	/** Position within the family; the lowest is the family default */
	order: z.number().int().nonnegative(),
	/** Reference to SpaceType this visual is for */
	space_type_id: z.string(),
	/** SVG markup for rendering */
	svg_data: z.string().min(1).max(TEMPLATE_SVG_MAX_LENGTH),
	/** Drawn width in map pixels */
	width: z.number().positive().max(5000),
	/** Drawn height in map pixels */
	height: z.number().positive().max(5000),
	/** Where the seat node is drawn, in pixels from the piece centre */
	seat_anchor: SeatAnchorSchema,
	/** Whether the piece can be booked */
	reservable_option: z.boolean(),
	/** Soft-deprecation flag set by the visual-template sync when default art
	 *  is removed: hidden from palettes, still renders for existing
	 *  placements. Default templates are never hard-deleted. */
	deprecated: z.boolean().optional(),
	/** When this object was created */
	created_at: z.date(),
	/** When this object was last updated */
	updated_at: z.date(),
});
export type SpaceVisualObject = z.infer<typeof SpaceVisualObjectSchema>;

export const CreateSpaceVisualObjectSchema = SpaceVisualObjectSchema.omit({
	_id: true,
	created_at: true,
	updated_at: true,
});
export type CreateSpaceVisualObjectInput = z.infer<typeof CreateSpaceVisualObjectSchema>;

export const UpdateSpaceVisualObjectSchema = CreateSpaceVisualObjectSchema.partial();
export type UpdateSpaceVisualObjectInput = z.infer<typeof UpdateSpaceVisualObjectSchema>;
