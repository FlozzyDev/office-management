import { z } from "zod";

/**
 * Position Data Schema
 *
 * Position data for a resource placed on a layout.
 */
export const PositionDataSchema = z.object({
	/** X of the entity's CENTER in map pixels — the only position truth. */
	x: z.number(),
	/** Y of the entity's CENTER in map pixels — the only position truth. */
	y: z.number(),
	/** Rotation in degrees */
	rotation: z.number().default(0),
	/** Width in map pixels; absent = the template's width */
	width: z.number().positive().optional(),
	/** Height in map pixels; absent = the template's height */
	height: z.number().positive().optional(),
	/** Mirrored left to right before rotation */
	flip: z.boolean().optional(),
	/** Manual label drag: world-pixel offset from the desk's center. When present,
	 * the label is anchored at desk.world + (dx, dy) and does NOT rotate with the
	 * desk. Cleared by "Reset label position". Default (absent) lets the renderer
	 * pick a rotation-aware slot on the desk's back edge. */
	labelOffset: z.object({ dx: z.number(), dy: z.number() }).optional(),
	/** When true, the label renders a filled pill background behind the
	 * text for legibility over busy floor textures. Per-layout: the same space
	 * can have a background in one layout and none in another. */
	labelHasBackground: z.boolean().optional(),
	/** Pill background color (hex, e.g. "#F5F0E4"). Chosen from the admin
	 * app's fixed preset palette — absent = the default warm gray. */
	labelBackgroundColor: z.string().optional(),
	/** Label font size in world px (icon labels; absent = renderer default) */
	labelFontSize: z.number().positive().optional(),
	/** Max label width in world px before word-wrap (absent = no wrap) */
	labelMaxWidth: z.number().positive().optional(),
});
export type PositionData = z.infer<typeof PositionDataSchema>;

/**
 * Layout Schema
 *
 * A Layout stores the positions and visibility of resources (Spaces, FloorIcons, FloorObjects)
 * for a specific Floor. Each Floor has one default Layout and can have multiple named layouts
 * for different configurations (e.g., "Conference Setup", "Normal Operations").
 *
 * The Layout uses Maps with resource IDs as keys:
 * - positions: Where each resource is placed (x, y, rotation)
 * - visibility: Whether each resource is visible on this layout
 *
 * A resource that exists on a Floor but has no entry in positions is considered "unplaced".
 * A resource with visibility[id] === false is hidden but still placed.
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   name: "Default",
 *   floor_id: "floor_123",
 *   is_default: true,
 *   positions: {
 *     "space_1": { x: 100, y: 200, rotation: 0 },
 *     "icon_1": { x: 50, y: 50 }
 *   },
 *   visibility: {
 *     "space_1": true,
 *     "space_2": false
 *   }
 * }
 */
export const LayoutSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Display name for this layout */
	name: z.string().min(1),
	/** Reference to parent Floor place */
	floor_id: z.string(),
	/** Whether this is the default layout for the floor */
	is_default: z.boolean().default(false),
	/**
	 * Positions map: resourceId -> position data
	 * Keys are Space._id, FloorIcon._id, or FloorObject._id
	 */
	positions: z.record(z.string(), PositionDataSchema).default({}),
	/**
	 * Visibility map: resourceId -> boolean
	 * true = visible, false = hidden
	 * Resources not in this map are visible by default if placed
	 */
	visibility: z.record(z.string(), z.boolean()).default({}),
	/** When this layout was created */
	created_at: z.date().optional(),
	/** When this layout was last updated */
	updated_at: z.date().optional(),
});
export type Layout = z.infer<typeof LayoutSchema>;

/**
 * Create Position Data Schema
 *
 * For creating positions with optional rotation (defaults to 0).
 */
export const CreatePositionDataSchema = z.object({
	x: z.number(),
	y: z.number(),
	rotation: z.number().optional(),
	width: z.number().positive().optional(),
	height: z.number().positive().optional(),
	flip: z.boolean().optional(),
	labelOffset: z.object({ dx: z.number(), dy: z.number() }).optional(),
	labelHasBackground: z.boolean().optional(),
	labelBackgroundColor: z.string().optional(),
	labelFontSize: z.number().positive().optional(),
	labelMaxWidth: z.number().positive().optional(),
});
export type CreatePositionData = z.infer<typeof CreatePositionDataSchema>;

/**
 * Create Layout Schema
 *
 * For creating new layouts. Omits auto-generated fields.
 */
export const CreateLayoutSchema = z.object({
	name: z.string().min(1),
	floor_id: z.string(),
	is_default: z.boolean().optional(),
	positions: z.record(z.string(), CreatePositionDataSchema).optional(),
	visibility: z.record(z.string(), z.boolean()).optional(),
});
export type CreateLayoutInput = z.infer<typeof CreateLayoutSchema>;

/**
 * Update Layout Schema
 *
 * For partial updates to layouts.
 */
export const UpdateLayoutSchema = CreateLayoutSchema.partial();
export type UpdateLayoutInput = z.infer<typeof UpdateLayoutSchema>;

/**
 * Update Positions Schema
 *
 * For updating just the positions map (common operation during drag/drop).
 */
export const UpdatePositionsSchema = z.object({
	positions: z.record(z.string(), PositionDataSchema),
});
export type UpdatePositionsInput = z.infer<typeof UpdatePositionsSchema>;
