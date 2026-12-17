import { z } from "zod";
import { SeatAnchorSchema } from "./space-visual-object";

/** Longest `svg_data` an object template may carry. */
export const OBJECT_TEMPLATE_SVG_MAX_LENGTH = 500_000;

/**
 * Object Category Enum
 *
 * Predefined categories for object templates.
 * Objects are decorative/furniture items that can rotate with the map.
 */
export const ObjectCategorySchema = z.enum([
	"Seating",
	"Tables",
	"Storage",
	"Kitchen",
	"Equipment",
	"Structure",
	"Facilities",
	"Games",
	"Decor",
	"Custom",
]);
export type ObjectCategory = z.infer<typeof ObjectCategorySchema>;

/**
 * Object Template Schema
 *
 * Template library for object-type POIs.
 * Objects are decorative items (furniture, equipment) that rotate with the map.
 * No labels - just visual elements.
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   name: "Office Chair",
 *   category: "Furniture",
 *   svg_data: "<svg>...</svg>",
 *   width: 40,
 *   height: 40
 * }
 */
export const ObjectTemplateSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Library manifest id (`family/variant`). Unique per organisation. */
	key: z.string().min(1),
	/** Display name — shared by every variant in a family (e.g., "Square Table and Chairs") */
	name: z.string().min(1),
	/** Family key — groups variants together (e.g. "squareTableChairs").
	 *  Custom uploads use "custom" and never group. */
	type: z.string().min(1),
	/** Variant id within the family (e.g. "chairs-02", "round"). Absent on custom uploads —
	 *  variant-less templates render as singleton palette cards and show no
	 *  variant picker. */
	variant: z.string().min(1).optional(),
	/** Position within the family; the lowest is the default variant shown
	 *  on the palette card. */
	order: z.number().int().nonnegative().optional(),
	/** Category for organization */
	category: ObjectCategorySchema,
	/** SVG markup for rendering (templates are SVG-only) */
	svg_data: z.string().min(1).max(OBJECT_TEMPLATE_SVG_MAX_LENGTH),
	/** Drawn width in map pixels */
	width: z.number().positive().max(5000),
	/** Drawn height in map pixels */
	height: z.number().positive().max(5000),
	/** Whether a placed object may be made bookable */
	reservable_option: z.boolean().optional(),
	/** Whether the art carries theme classes */
	themeable: z.boolean().optional(),
	/** Where the node of a bookable object is drawn, in pixels from the
	 *  centre. Absent means the centre. */
	seat_anchor: SeatAnchorSchema.optional(),
	/** Soft-deprecation flag set by the visual-template sync when default art
	 *  is removed: hidden from palettes, still renders for existing
	 *  placements. Default templates are never hard-deleted. */
	deprecated: z.boolean().optional(),
	/** When this template was created */
	created_at: z.date().optional(),
	/** When this template was last updated */
	updated_at: z.date().optional(),
});
export type ObjectTemplate = z.infer<typeof ObjectTemplateSchema>;

/**
 * Create Object Template Schema
 *
 * For creating new object templates. Omits auto-generated fields.
 */
export const CreateObjectTemplateSchema = ObjectTemplateSchema.omit({
	_id: true,
	created_at: true,
	updated_at: true,
});
export type CreateObjectTemplateInput = z.infer<typeof CreateObjectTemplateSchema>;

/**
 * Update Object Template Schema
 *
 * For partial updates to object templates.
 */
export const UpdateObjectTemplateSchema = CreateObjectTemplateSchema.partial();
export type UpdateObjectTemplateInput = z.infer<typeof UpdateObjectTemplateSchema>;

/**
 * Derive a human label from a variant id.
 *
 * - Numeric runs: `chairs-02` → "2 Chairs", `chairs-01` → "1 Chair"
 *   (a trailing plural `s` on the base is singularized when n === 1 —
 *   convention: numeric-run families use a plain plural base).
 * - Named variants: camelCase → Title Case (`lShape` → "L Shape",
 *   `corner-small` → "Corner Small").
 */
export function deriveObjectVariantLabel(variant: string): string {
	const numericMatch = variant.match(/^(.+?)-0*(\d+)$/);
	if (numericMatch) {
		const [, base, digits] = numericMatch;
		const n = Number.parseInt(digits, 10);
		let noun = camelToTitle(base);
		if (n === 1 && noun.endsWith("s")) noun = noun.slice(0, -1);
		return `${n} ${noun}`;
	}
	return variant.split("-").map(camelToTitle).join(" ");
}

function camelToTitle(value: string): string {
	return value.replace(/([a-z0-9])([A-Z])/g, "$1 $2").replace(/^./, (c) => c.toUpperCase());
}
