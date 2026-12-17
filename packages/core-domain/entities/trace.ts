import { z } from "zod";

/**
 * Trace Section Types
 *
 * Classification for sections on a floor map:
 * - `space-area`: polygon linked to a Space (Meeting Room / Office / Area of Interest)
 * - `wall-filler`: decorative wall-color polygon (Walls → Filler tab). Not linked to
 *   any Space; renders above walls to mask gaps.
 */
export const TraceSectionTypeSchema = z.enum(["space-area", "wall-filler"]);
export type TraceSectionType = z.infer<typeof TraceSectionTypeSchema>;

/**
 * Section Label Schema
 *
 * Position and styling for section labels on Space Section Visuals.
 * Labels are draggable nodes at absolute canvas coordinates.
 */
/** Size in pixels of a section label's name at scale 1. A shell map's `labelScale` multiplies it. */
export const SECTION_LABEL_NAME_SIZE = 38;

export const SectionLabelSchema = z.object({
	/** X position in absolute canvas coordinates */
	x: z.number(),
	/** Y position in absolute canvas coordinates */
	y: z.number(),
	/** Size of the name in pixels. In force only with `sizeOverride`; the default is a placeholder. */
	fontSize: z.number().default(16),
	/** When true, the name is drawn at `fontSize` instead of being fitted to the section */
	sizeOverride: z.boolean().optional(),
	/** Rotation in degrees (optional) */
	rotation: z.number().optional(),
	/** When true, use the stored x/y position instead of dynamic placement */
	positionOverride: z.boolean().optional(),
	/** Draw a filled pill behind the label text for legibility. */
	hasBackground: z.boolean().optional(),
	/** Pill background color (hex, from the admin preset palette). */
	backgroundColor: z.string().optional(),
});
export type SectionLabel = z.infer<typeof SectionLabelSchema>;

/**
 * Trace Section Schema
 *
 * A detected/drawn region on the floor map.
 * Can be linked to a Space for interactive functionality.
 *
 * Supports multi-ring polygons for holes (donut shapes):
 * - rings[0] = outer boundary
 * - rings[1+] = holes
 */
export const TraceSectionSchema = z.object({
	/** Unique identifier for this section */
	section_id: z.string(),
	/** Section classification type */
	type: TraceSectionTypeSchema,
	/**
	 * @deprecated Use `rings` instead for multi-ring polygon support.
	 * Polygon coordinates defining the section boundary [[x,y], ...]
	 * Kept for backwards compatibility with existing data.
	 */
	polygon_coordinates: z.array(z.tuple([z.number(), z.number()])),
	/**
	 * Multi-ring polygon coordinates.
	 * - rings[0] = outer boundary [[x,y], ...]
	 * - rings[1+] = holes [[x,y], ...]
	 *
	 * When present, takes precedence over polygon_coordinates.
	 */
	rings: z.array(z.array(z.tuple([z.number(), z.number()]))).optional(),
	/** SVG path data for rendering (alternative to polygon_coordinates) */
	boundary_path: z.string().optional(),
	/** Linked Space ID (for reservable sections) */
	linked_space_id: z.string().optional(),
	/** Section name (optional) */
	name: z.string().optional(),
	/** Section description (optional, for Point of Interest sections) */
	description: z.string().optional(),
	/** URL of the section image stored in R2 (for Point of Interest sections) */
	image_url: z.string().optional(),
	/** Label position and styling for Space Section Visuals */
	label: SectionLabelSchema.optional(),
	/** Denormalized space type name for label display (e.g., "Meeting Room") */
	space_type_name: z.string().optional(),
	/** Denormalized space capacity for label display */
	space_capacity: z.number().optional(),
	/** When this section was created */
	created_at: z.date().optional(),
});
export type TraceSection = z.infer<typeof TraceSectionSchema>;

/**
 * Trace Door Schema
 *
 * A door placed near a wall. Position is absolute; orientation is derived
 * from the nearest wall at render time. `wall_type` is stamped on placement
 * and re-verified on every move so the door's rendered thickness always
 * matches the wall it sits on.
 *
 * `wall_type` is optional in the schema only so legacy/seed records without
 * the field still parse — `getDoorsFromTrace` recomputes it via the wall
 * snap utility on hydration so the in-memory invariant is "every loaded
 * door has a defined wallType."
 */
export const TraceDoorSchema = z.object({
	/** Unique identifier for this door */
	door_id: z.string(),
	/** Absolute X position on the map */
	x: z.number(),
	/** Absolute Y position on the map */
	y: z.number(),
	/** Type of wall this door is anchored to. Drives door thickness. */
	wall_type: z.enum(["exterior", "interior"]).optional(),
	/** Drawn length along the wall in pixels (a double door: both leaves) */
	length: z.number().positive().optional(),
	/** Two leaves instead of one */
	double: z.boolean().optional(),
	/** An opening is a gap in the wall with no leaf */
	kind: z.enum(["door", "opening"]).optional(),
	/** When this door was created */
	created_at: z.date().optional(),
});
export type TraceDoor = z.infer<typeof TraceDoorSchema>;

/**
 * Trace Window Schema
 *
 * A window placed along a wall. Stored as two endpoints (x1, y1) → (x2, y2)
 * because windows have a user-defined length (set via drag) rather than the
 * fixed length doors have. At render time the window is drawn as a rectangle
 * along the line, centered on the wall's thickness axis at 3/4 of wall
 * thickness. `wall_type` drives the thickness math.
 */
export const TraceWindowSchema = z.object({
	/** Unique identifier for this window */
	window_id: z.string(),
	/** Anchor endpoint X (drag start) */
	x1: z.number(),
	/** Anchor endpoint Y */
	y1: z.number(),
	/** Far endpoint X (drag release) */
	x2: z.number(),
	/** Far endpoint Y */
	y2: z.number(),
	/** Type of wall this window is anchored to. Drives window thickness. */
	wall_type: z.enum(["exterior", "interior"]).optional(),
	/** When this window was created */
	created_at: z.date().optional(),
});
export type TraceWindow = z.infer<typeof TraceWindowSchema>;

/** Wall thickness in pixels, one pair per floor. */
export const TraceWallThicknessSchema = z.object({
	exterior: z.number().positive(),
	interior: z.number().positive(),
});
export type TraceWallThickness = z.infer<typeof TraceWallThicknessSchema>;

/**
 * Trace Stair Schema
 *
 * `switchback` and `straight` are boxes (`x`, `y` centre, `width`,
 * `height`, `start`); `curved` and `spiral` are arcs (`centre`, `r`
 * inner/outer, `angles` clockwise from east). `up` is a compass side for
 * boxes and a turn direction for arcs.
 */
export const TraceStairSchema = z.object({
	stair_id: z.string(),
	kind: z.enum(["switchback", "straight", "curved", "spiral"]),
	up: z.enum(["n", "e", "s", "w", "cw", "ccw"]),
	x: z.number().optional(),
	y: z.number().optional(),
	width: z.number().positive().optional(),
	height: z.number().positive().optional(),
	start: z.enum(["left", "right"]).optional(),
	centre: z.tuple([z.number(), z.number()]).optional(),
	r: z.tuple([z.number(), z.number()]).optional(),
	angles: z.tuple([z.number(), z.number()]).optional(),
});
export type TraceStair = z.infer<typeof TraceStairSchema>;

/** A drawn rectangle: counter, cabinet or panel. `x`/`y` is the centre. */
export const TraceRectSchema = z.object({
	id: z.string(),
	kind: z.enum(["counter", "cabinet", "panel"]),
	x: z.number(),
	y: z.number(),
	width: z.number().positive(),
	height: z.number().positive(),
	rotation: z.number().default(0),
});
export type TraceRect = z.infer<typeof TraceRectSchema>;

/**
 * Trace Bounds Schema
 *
 * Defines the authoritative bounding box for the map.
 * Used for viewport initialization, drag boundaries, and "fit to content".
 */
export const TraceBoundsSchema = z.object({
	/** X coordinate of the top-left corner */
	x: z.number(),
	/** Y coordinate of the top-left corner */
	y: z.number(),
	/** Width of the bounding box */
	width: z.number().positive(),
	/** Height of the bounding box */
	height: z.number().positive(),
});
export type TraceBounds = z.infer<typeof TraceBoundsSchema>;

/**
 * Foundation Vertex Schema
 *
 * A junction point in the wall graph.
 */
export const TraceFoundationVertexSchema = z.object({
	/** Unique vertex identifier */
	id: z.string(),
	/** X position in canvas coordinates */
	x: z.number(),
	/** Y position in canvas coordinates */
	y: z.number(),
	/** Corner radius for smooth curves (optional) */
	cornerRadius: z.number().optional(),
});
export type TraceFoundationVertex = z.infer<typeof TraceFoundationVertexSchema>;

/**
 * Foundation Edge Schema
 *
 * A wall segment connecting two vertices.
 */
export const TraceFoundationEdgeSchema = z.object({
	/** Unique edge identifier */
	id: z.string(),
	/** Source vertex ID */
	from: z.string(),
	/** Target vertex ID */
	to: z.string(),
	/** Wall type — exterior (building boundary) or interior (room dividers) */
	type: z.enum(["exterior", "interior"]),
});
export type TraceFoundationEdge = z.infer<typeof TraceFoundationEdgeSchema>;

/**
 * Foundation Schema
 *
 * Wall graph stored directly on the trace. Replaces the former SVG shell.
 * Contains vertices (junction points) and edges (wall segments) that
 * define the floor plan walls.
 *
 * Wall thickness is stored once per floor on the trace (`wall_thickness`);
 * the per-edge `type` picks which of the two values applies.
 */
export const TraceFoundationSchema = z.object({
	/** Wall junction points */
	vertices: z.array(TraceFoundationVertexSchema),
	/** Wall segments connecting vertices */
	edges: z.array(TraceFoundationEdgeSchema),
	/** Wall stroke color (hex) — applies to all walls regardless of type */
	strokeColor: z.string(),
});
export type TraceFoundation = z.infer<typeof TraceFoundationSchema>;

/**
 * Trace Schema
 *
 * Visual map layer for a Floor. Contains the wall foundation graph,
 * detected/drawn sections, and visual object instances.
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   place_id: "floor_id_123",
 *   foundation: { vertices: [...], edges: [...], strokeColor: "#CFC2AB" },
 *   sections: [{ section_id: "...", type: "space-area", ... }]
 * }
 */
export const TraceSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Reference to the Floor place */
	place_id: z.string(),
	/** Background image URL (optional) */
	background_image_url: z.string().optional(),
	/** Background image transform (position and scale) */
	background_image_transform: z
		.object({
			x: z.number(),
			y: z.number(),
			scale: z.number().positive(),
		})
		.optional(),
	/** Background image natural width in pixels (persisted from upload) */
	background_image_natural_width: z.number().positive().optional(),
	/** Background image natural height in pixels (persisted from upload) */
	background_image_natural_height: z.number().positive().optional(),
	/** Whether the background image is visible to non-admin viewers (default: true) */
	background_image_visible: z.boolean().optional(),
	/** Wall graph (vertices + edges + stroke properties) */
	foundation: TraceFoundationSchema.optional(),
	/** Wall thickness for this floor. Absent = the platform defaults. */
	wall_thickness: TraceWallThicknessSchema.optional(),
	/** Pre-computed floor polygon from exterior boundary [[x,y], ...] */
	floor_polygon: z.array(z.tuple([z.number(), z.number()])).optional(),
	/** Default font size for new section labels (pixels) */
	defaultLabelFontSize: z.number().default(16),
	/** Detected/drawn sections on the map */
	sections: z.array(TraceSectionSchema).default([]),
	/** Doors placed on wall edges */
	doors: z.array(TraceDoorSchema).default([]),
	/** Global door color (hex, default: amber/pop color) */
	door_color: z.string().optional(),
	/** Windows placed along walls (user-defined length) */
	windows: z.array(TraceWindowSchema).default([]),
	/** Stairs drawn on the floor */
	stairs: z.array(TraceStairSchema).default([]),
	/** Counters, cabinets and panels */
	rects: z.array(TraceRectSchema).default([]),
	/** Authoritative map bounding box (for viewport/drag boundaries) */
	bounds: TraceBoundsSchema.optional(),
	/** Floor material key ("<pattern>.<variant>", resolved against the admin
	 * app's vector FLOOR_PATTERNS catalog). Null/undefined = solid fill;
	 * unknown keys render as solid fill too. */
	floor_texture_key: z.string().nullable().optional(),
	/** Whether the floor polygon is visible in both admin and viewer modes
	 * (default: true). User-toggled from the Floor L1 tab eye icon and the
	 * Hide/Show Floor button in Floor → Generate. */
	floor_visible: z.boolean().optional(),
	/**
	 * Master map orientation in degrees. Constrained to 90° increments —
	 * the four cardinal directions. Applied at the viewport level so the
	 * entire map (walls, floor, sections, spaces, doors, icons, objects,
	 * background image, bounding box) rotates together. Labels and avatars
	 * counter-rotate so they stay upright at any orientation.
	 *
	 * Persisted on the trace so viewer-mode users see the saved rotation
	 * immediately on load — not just admins editing the map.
	 */
	orientation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
	/** When this trace was created */
	created_at: z.date(),
	/** When this trace was last updated */
	updated_at: z.date(),
});
export type Trace = z.infer<typeof TraceSchema>;

/**
 * Create Trace Schema
 *
 * For creating new traces. Omits auto-generated fields.
 */
export const CreateTraceSchema = TraceSchema.omit({
	_id: true,
	created_at: true,
	updated_at: true,
}).extend({
	sections: z.array(TraceSectionSchema).optional(),
	doors: z.array(TraceDoorSchema).optional(),
	windows: z.array(TraceWindowSchema).optional(),
	stairs: z.array(TraceStairSchema).optional(),
	rects: z.array(TraceRectSchema).optional(),
});
export type CreateTraceInput = z.infer<typeof CreateTraceSchema>;

/**
 * Update Trace Schema
 *
 * For partial updates to traces.
 */
export const UpdateTraceSchema = CreateTraceSchema.partial();
export type UpdateTraceInput = z.infer<typeof UpdateTraceSchema>;
