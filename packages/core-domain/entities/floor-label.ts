import { z } from "zod";

/**
 * Floor Label Schema
 *
 * A standalone text annotation placed directly on a floor plan — e.g.
 * "Sales Wing", "Quiet Zone", "Reception". Unlike section labels (computed
 * from a room polygon) or space labels (tied to a placed space), a FloorLabel
 * is a freestanding object with its own text and typography.
 *
 * Like FloorIcons/FloorObjects, the on-canvas position is stored in
 * `Layout.positions[floorLabel._id]`, not on the label itself — so a label
 * can be repositioned per layout while its content stays shared.
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   floor_id: "floor_123",
 *   text: "Sales Wing",
 *   fontSize: 16,
 *   color: "#2a2925"
 * }
 */
export const FloorLabelSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Reference to parent Floor place */
	floor_id: z.string(),
	/** The label text content */
	text: z.string().min(1),
	/** Font size in logical pixels (default applied by the model) */
	fontSize: z.number().optional(),
	/** Text color as a hex string (default applied by the model) */
	color: z.string().optional(),
	/** Draw a soft pill behind the text for legibility (like space labels). */
	hasBackground: z.boolean().optional(),
	/** Pill background color (hex, from the admin preset palette). */
	backgroundColor: z.string().optional(),
	/** Max width in world px before word-wrap (absent = no wrap). */
	maxWidth: z.number().positive().optional(),
	/** When this label was created */
	created_at: z.date().optional(),
	/** When this label was last updated */
	updated_at: z.date().optional(),
});
export type FloorLabel = z.infer<typeof FloorLabelSchema>;

/**
 * Create Floor Label Schema
 *
 * For creating new floor labels. Omits auto-generated fields.
 */
export const CreateFloorLabelSchema = z.object({
	floor_id: z.string(),
	text: z.string().min(1),
	fontSize: z.number().optional(),
	color: z.string().optional(),
	hasBackground: z.boolean().optional(),
	backgroundColor: z.string().optional(),
	maxWidth: z.number().positive().optional(),
});
export type CreateFloorLabelInput = z.infer<typeof CreateFloorLabelSchema>;

/**
 * Update Floor Label Schema
 *
 * For partial updates to floor labels.
 */
export const UpdateFloorLabelSchema = CreateFloorLabelSchema.partial();
export type UpdateFloorLabelInput = z.infer<typeof UpdateFloorLabelSchema>;

/** Default typography applied when a label omits these fields. */
export const FLOOR_LABEL_DEFAULT_FONT_SIZE = 16;
export const FLOOR_LABEL_DEFAULT_COLOR = "#2a2925";
