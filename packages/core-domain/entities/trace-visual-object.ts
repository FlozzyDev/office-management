import { z } from "zod";

/**
 * Trace Visual Object Schema
 *
 * Template library for static map decorations.
 * These are placed on traces for visual purposes only (not linked to Spaces).
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   name: "Chair",
 *   svg_data: "<circle r=\"15\" fill=\"#9CA3AF\" />",
 *   width: 30,
 *   height: 30
 * }
 */
export const TraceVisualObjectSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Display name */
	name: z.string().min(1),
	/** SVG markup for rendering (capped like space-visual-object) */
	svg_data: z.string().max(100_000),
	/** Width of the object in SVG units */
	width: z.number().positive(),
	/** Height of the object in SVG units */
	height: z.number().positive(),
	/** Soft-deprecation flag set by the visual-template sync when default art
	 *  is removed: hidden from palettes, still renders for existing
	 *  placements. Default templates are never hard-deleted. */
	deprecated: z.boolean().optional(),
	/** When this object was created */
	created_at: z.date(),
	/** When this object was last updated */
	updated_at: z.date(),
});
export type TraceVisualObject = z.infer<typeof TraceVisualObjectSchema>;

/**
 * Create Trace Visual Object Schema
 *
 * For creating new trace visual objects. Omits auto-generated fields.
 */
export const CreateTraceVisualObjectSchema = TraceVisualObjectSchema.omit({
	_id: true,
	created_at: true,
	updated_at: true,
});
export type CreateTraceVisualObjectInput = z.infer<typeof CreateTraceVisualObjectSchema>;

/**
 * Update Trace Visual Object Schema
 *
 * For partial updates to trace visual objects.
 */
export const UpdateTraceVisualObjectSchema = CreateTraceVisualObjectSchema.partial();
export type UpdateTraceVisualObjectInput = z.infer<typeof UpdateTraceVisualObjectSchema>;
