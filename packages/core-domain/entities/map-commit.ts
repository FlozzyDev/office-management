import { z } from "zod";
import { OBJECT_THEME_IDS } from "../constants/object-themes";
import { IconSizeTierSchema } from "./floor-icon";
import { FLOOR_LABEL_DEFAULT_COLOR, FLOOR_LABEL_DEFAULT_FONT_SIZE } from "./floor-label";
import { PositionDataSchema } from "./layout";
import {
	TraceBoundsSchema,
	TraceDoorSchema,
	TraceFoundationSchema,
	TraceRectSchema,
	TraceSectionSchema,
	TraceStairSchema,
	TraceWallThicknessSchema,
	TraceWindowSchema,
} from "./trace";

/**
 * Map commit: one save of a whole floor from the Map Builder.
 *
 * The body is the floor as it should be stored. The server compares the
 * record lists with what it holds for the floor: an `_id` it does not know is
 * a create, one it knows is an update, one that is missing is a delete.
 */

/** Ids of new records are made in the browser. */
export const MAP_RECORD_ID_PATTERN = /^[0-9a-f]{24}$/;

const absentWhenNull = (value: string | null | undefined) => value ?? undefined;

/**
 * The trace fields the builder owns. The uploaded picture (its URL and
 * natural size) and a section's uploaded image are not part of a save.
 */
export const MapCommitTraceSchema = z.object({
	foundation: TraceFoundationSchema.optional(),
	wall_thickness: TraceWallThicknessSchema.optional(),
	floor_polygon: z.array(z.tuple([z.number(), z.number()])).optional(),
	floor_texture_key: z.string().nullable().optional(),
	floor_visible: z.boolean().optional(),
	sections: z.array(TraceSectionSchema.omit({ image_url: true, created_at: true })).default([]),
	doors: z.array(TraceDoorSchema.omit({ created_at: true })).default([]),
	door_color: z.string().optional(),
	windows: z.array(TraceWindowSchema.omit({ created_at: true })).default([]),
	stairs: z.array(TraceStairSchema).default([]),
	rects: z.array(TraceRectSchema).default([]),
	background_image_transform: z
		.object({ x: z.number(), y: z.number(), scale: z.number().positive() })
		.optional(),
	background_image_visible: z.boolean().optional(),
	bounds: TraceBoundsSchema.optional(),
	orientation: z.union([z.literal(0), z.literal(90), z.literal(180), z.literal(270)]).default(0),
});
export type MapCommitTrace = z.infer<typeof MapCommitTraceSchema>;

/** The space fields the map owns. Everything else on a Space is left alone. */
export const MapCommitSpaceSchema = z.object({
	_id: z.string(),
	space_type_id: z.string(),
	label: z.string().min(1),
	label_lines: z.array(z.string()).optional(),
	template_id: z.string().nullish().transform(absentWhenNull),
	capacity: z.number().int().positive().nullable().default(null),
	slots: z.number().int().min(1).default(1),
	is_reservable: z.boolean().default(true),
	is_active: z.boolean().default(true),
});
export type MapCommitSpace = z.infer<typeof MapCommitSpaceSchema>;

export const MapCommitObjectSchema = z.object({
	_id: z.string(),
	template_id: z.string(),
	name: z.string().min(1),
	description: z.string().optional(),
	theme: z.enum(OBJECT_THEME_IDS).optional(),
	linked_space_id: z.string().nullish().transform(absentWhenNull),
});
export type MapCommitObject = z.infer<typeof MapCommitObjectSchema>;

export const MapCommitIconSchema = z.object({
	_id: z.string(),
	template_id: z.string(),
	name: z.string().min(1),
	description: z.string().optional(),
	show_label: z.boolean().optional(),
	color: z.string().optional(),
	size_tier: IconSizeTierSchema.optional(),
});
export type MapCommitIcon = z.infer<typeof MapCommitIconSchema>;

export const MapCommitLabelSchema = z.object({
	_id: z.string(),
	text: z.string().min(1),
	fontSize: z.number().positive().default(FLOOR_LABEL_DEFAULT_FONT_SIZE),
	color: z.string().default(FLOOR_LABEL_DEFAULT_COLOR),
	hasBackground: z.boolean().default(true),
	backgroundColor: z.string().optional(),
	maxWidth: z.number().positive().optional(),
});
export type MapCommitLabel = z.infer<typeof MapCommitLabelSchema>;

export const MapCommitSchema = z.object({
	/** Null only for a floor that has no trace stored. */
	trace: MapCommitTraceSchema.nullable(),
	/** The whole position map of the floor's default layout, keyed by record id. */
	positions: z.record(z.string(), PositionDataSchema),
	/** Every space of the floor, placed or not. */
	spaces: z.array(MapCommitSpaceSchema),
	objects: z.array(MapCommitObjectSchema),
	icons: z.array(MapCommitIconSchema),
	labels: z.array(MapCommitLabelSchema),
});
/** A parsed commit, defaults applied. */
export type MapCommit = z.infer<typeof MapCommitSchema>;
/** What a client sends. */
export type MapCommitInput = z.input<typeof MapCommitSchema>;

export const MAP_RECORD_KINDS = ["spaces", "objects", "icons", "labels"] as const;
export type MapRecordKind = (typeof MAP_RECORD_KINDS)[number];

/** The writes of a commit, in the order they run. */
export const MAP_COMMIT_STEPS = [
	"creates",
	"updates",
	"trace",
	"positions",
	"deletes",
	"counts",
] as const;
export type MapCommitStep = (typeof MAP_COMMIT_STEPS)[number];

export const MAP_COMMIT_ISSUE_CODES = [
	"invalid_body",
	"malformed_id",
	"duplicate_id",
	"id_in_use",
	"unknown_space_type",
	"unknown_template",
	"unknown_linked_space",
	"trace_required",
] as const;
export type MapCommitIssueCode = (typeof MAP_COMMIT_ISSUE_CODES)[number];

/** One reason a commit was refused. Any issue refuses the whole save. */
export interface MapCommitIssue {
	code: MapCommitIssueCode;
	message: string;
	/** Where in the body, e.g. `spaces.3.label` or `trace.sections.0` */
	path?: string;
	/** The record or section the issue is about */
	id?: string;
}

export interface MapCommitKindCounts {
	created: number;
	updated: number;
	deleted: number;
}

export interface MapCommitSummary {
	spaces: MapCommitKindCounts;
	objects: MapCommitKindCounts;
	icons: MapCommitKindCounts;
	labels: MapCommitKindCounts;
	/** Reservations cancelled because their space was deleted */
	cancelledReservations: number;
	/** People who lost at least one reservation */
	affectedUsers: number;
}
