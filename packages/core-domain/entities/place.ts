import { z } from "zod";
import { BookingPolicyFieldsSchema } from "./booking-policy";
import { WorkingHoursConfigSchema } from "./working-hours";

/**
 * Place Types - Hierarchical structure
 *
 * Site → Building → Floor
 *
 * Each place can have child places forming a tree.
 * Floors contain Spaces and have associated Traces for map visualization.
 */
export const PlaceTypeSchema = z.enum(["Site", "Building", "Floor"]);
export type PlaceType = z.infer<typeof PlaceTypeSchema>;

/**
 * Place Schema
 *
 * Hierarchical location. Only Floors have associated Traces and Spaces.
 *
 * @example
 * // Site (root)
 * { type: "Site", name: "Main Site", parent_id: null }
 *
 * // Building
 * { type: "Building", name: "Tech Hub", parent_id: "site_id" }
 *
 * // Floor
 * { type: "Floor", name: "Floor 1", parent_id: "building_id" }
 */
export const PlaceSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Place type in hierarchy */
	type: PlaceTypeSchema,
	/** Display name */
	name: z.string().min(1),
	/** Parent place ID (null for Site root) */
	parent_id: z.string().nullable(),
	/** Fractional index key for ordering within parent (auto-assigned) */
	orderKey: z.string(),
	/** Reference to PlaceSettings document */
	place_settings_id: z.string().optional(),
	/** URL for place display picture (null if none) */
	display_picture: z.string().nullable().optional(),
	/** Whether this place is hidden from users */
	is_hidden: z.boolean().default(false),
	/** Whether this place is available for use */
	is_available: z.boolean().default(true),
	/**
	 * Cached count of spaces per SpaceType on this floor.
	 * Keys are SpaceType IDs, values are counts (which equal max sequence numbers).
	 * Only populated for Floor-type places.
	 */
	spaceTypeCounts: z.record(z.string(), z.number().int().nonnegative()).optional().default({}),
	/**
	 * Booking policies per SpaceType for this Building.
	 * Maps SpaceType ID to the booking policy for that type.
	 * Only applicable for Building-type places.
	 * These policies apply to all floors and spaces within this building.
	 */
	space_type_policies: z.record(z.string(), BookingPolicyFieldsSchema.partial()).optional(),
	/**
	 * Working hours configuration.
	 * Sites have full config (inherits=false), Buildings/Floors can inherit or override.
	 * Includes weekly schedule and date-specific exceptions (holidays, special hours).
	 */
	working_hours_config: WorkingHoursConfigSchema.optional(),
	/** Whether this place allows 24-hour bookings (timed reservations can span midnight) */
	is_24_hour: z.boolean().default(false),
	/** When this place was created */
	created_at: z.date(),
	/** When this place was last updated */
	updated_at: z.date(),
});
export type Place = z.infer<typeof PlaceSchema>;

/**
 * Create Place Schema
 *
 * For creating new places. Omits auto-generated fields.
 */
export const CreatePlaceSchema = PlaceSchema.omit({
	_id: true,
	orderKey: true,
	created_at: true,
	updated_at: true,
}).extend({
	is_hidden: z.boolean().optional(),
	is_available: z.boolean().optional(),
	space_type_policies: z.record(z.string(), BookingPolicyFieldsSchema.partial()).optional(),
	working_hours_config: WorkingHoursConfigSchema.optional(),
});
export type CreatePlaceInput = z.infer<typeof CreatePlaceSchema>;

/**
 * Update Place Schema
 *
 * For partial updates to places.
 */
export const UpdatePlaceSchema = CreatePlaceSchema.partial();
export type UpdatePlaceInput = z.infer<typeof UpdatePlaceSchema>;

/**
 * Place Summary Schema
 *
 * Lightweight version for lists and navigation.
 */
export const PlaceSummarySchema = z.object({
	_id: z.string(),
	type: PlaceTypeSchema,
	name: z.string(),
	parent_id: z.string().nullable(),
	orderKey: z.string(),
	is_hidden: z.boolean(),
	is_available: z.boolean(),
});
export type PlaceSummary = z.infer<typeof PlaceSummarySchema>;

/**
 * Place Hierarchy Item Schema
 *
 * For breadcrumb navigation (floor → building → site).
 */
export const PlaceHierarchyItemSchema = z.object({
	_id: z.string(),
	name: z.string(),
	type: PlaceTypeSchema,
});
export type PlaceHierarchyItem = z.infer<typeof PlaceHierarchyItemSchema>;

/**
 * Place Hierarchy Schema
 *
 * Array of hierarchy items from root to current place.
 */
export const PlaceHierarchySchema = z.array(PlaceHierarchyItemSchema);
export type PlaceHierarchy = z.infer<typeof PlaceHierarchySchema>;

/**
 * Place With Children Schema
 *
 * Place with count of child places and spaces.
 */
export const PlaceWithChildrenSchema = PlaceSchema.extend({
	/** Count of child places */
	child_place_count: z.number().int().optional(),
	/** Count of spaces (for floors only) */
	space_count: z.number().int().optional(),
});
export type PlaceWithChildren = z.infer<typeof PlaceWithChildrenSchema>;
