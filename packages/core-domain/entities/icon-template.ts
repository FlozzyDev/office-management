import { z } from "zod";
import { TEMPLATE_SVG_MAX_LENGTH } from "./space-visual-object";

/**
 * Icon Category Enum
 *
 * Predefined categories for icon templates.
 * Icons are square markers like restrooms, elevators, specialty rooms.
 */
export const IconCategorySchema = z.enum([
	"Vertical Transportation",
	"Restrooms",
	"Office Equipment",
	"Kitchen & Food",
	"Technical & Infrastructure",
	"Support Services",
	"Storage",
	"Health & Wellness",
	"Safety & Emergency",
	"Specialty Rooms",
	"Parking & Transport",
	"Access & Navigation",
]);
export type IconCategory = z.infer<typeof IconCategorySchema>;

/**
 * Icon Template Schema
 *
 * Template library for icon-type POIs.
 * Icons are simple squares that stay upright (don't rotate).
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   name: "Elevator",
 *   category: "Vertical Transportation",
 *   svg_data: "<svg>...</svg>",
 *   width: 32,
 *   height: 32
 * }
 */
export const IconTemplateSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Library manifest id (`icon/name`). Unique per organisation. */
	key: z.string().min(1),
	/** Display name */
	name: z.string().min(1),
	/** Category for organization */
	category: IconCategorySchema,
	/** SVG markup for rendering */
	svg_data: z.string().max(TEMPLATE_SVG_MAX_LENGTH).optional(),
	/** Position within the category */
	order: z.number().int().nonnegative().optional(),
	/** Drawn width in map pixels */
	width: z.number().positive().max(5000),
	/** Drawn height in map pixels */
	height: z.number().positive().max(5000),
	/** Soft-deprecation flag set by the visual-template sync when default art
	 *  is removed: hidden from palettes, still renders for existing
	 *  placements. Default templates are never hard-deleted. */
	deprecated: z.boolean().optional(),
	/** When this template was created */
	created_at: z.date().optional(),
	/** When this template was last updated */
	updated_at: z.date().optional(),
});
export type IconTemplate = z.infer<typeof IconTemplateSchema>;

/**
 * Create Icon Template Schema
 *
 * For creating new icon templates. Omits auto-generated fields.
 */
export const CreateIconTemplateSchema = IconTemplateSchema.omit({
	_id: true,
	created_at: true,
	updated_at: true,
});
export type CreateIconTemplateInput = z.infer<typeof CreateIconTemplateSchema>;

/**
 * Update Icon Template Schema
 *
 * For partial updates to icon templates.
 */
export const UpdateIconTemplateSchema = CreateIconTemplateSchema.partial();
export type UpdateIconTemplateInput = z.infer<typeof UpdateIconTemplateSchema>;
