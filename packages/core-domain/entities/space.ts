import { z } from "zod";
import { BookingPolicyFieldsSchema } from "./booking-policy";

/**
 * Scheduled Release Schema
 *
 * Defines a time period when a space owner's space is released for others to book.
 */
export const ScheduledReleaseSchema = z.object({
	/** Start of the release period */
	start_date: z.date(),
	/** End of the release period (undefined = indefinitely open) */
	end_date: z.date().optional(),
});
export type ScheduledRelease = z.infer<typeof ScheduledReleaseSchema>;

/**
 * Space Owner Schema
 *
 * Represents exclusive ownership of a space by a single user.
 * When a space has an owner, only they can book it unless:
 * - restriction_disabled is true (instant toggle)
 * - Current time falls within a scheduled_releases window
 */
export const SpaceOwnerSchema = z.object({
	/** The space owner's user ID */
	user_id: z.string(),
	/** Manual toggle to open desk immediately ("my desk is open right now") */
	restriction_disabled: z.boolean().default(false),
	/** Planned windows when desk is open to others */
	scheduled_releases: z.array(ScheduledReleaseSchema).default([]),
});
export type SpaceOwner = z.infer<typeof SpaceOwnerSchema>;

/**
 * Assignment Schema
 *
 * Assigns a space to users and/or user groups for a date range.
 * Date-range-first design: each assignment represents a time period
 * with arrays of users and groups who can book during that period.
 */
export const AssignmentSchema = z.object({
	/** Unique identifier for this assignment */
	assignment_id: z.string(),
	/** Optional label for this assignment (e.g., "Permanent Staff", "Q1 Contractors") */
	label: z.string().optional(),
	/** Start date (undefined = permanent/immediate) */
	start_date: z.date().optional(),
	/** End date (undefined = permanent/no end) */
	end_date: z.date().optional(),
	/** Assigned user IDs */
	user_ids: z.array(z.string()).default([]),
	/** Assigned user group IDs */
	user_group_ids: z.array(z.string()).default([]),
	/** Assigned department IDs — a department covers its sub-departments'
	 *  members too (ancestor matching in access control) */
	user_department_ids: z.array(z.string()).default([]),
});
export type Assignment = z.infer<typeof AssignmentSchema>;

/**
 * Assignment Override Schema
 *
 * Temporary override that supersedes ALL base assignments.
 * Used for events or situations that need to temporarily replace
 * the normal assignment rules without deleting them.
 *
 * Only ONE override can be active at a time.
 * When the override expires or is removed, base assignments resume.
 */
export const AssignmentOverrideSchema = z.object({
	/** Optional label for this override (e.g., "Company Event", "Office Renovation") */
	label: z.string().optional(),
	/** When the override starts */
	start_date: z.date(),
	/** When the override ends (undefined = until manually removed) */
	end_date: z.date().optional(),
	/** The assignments that apply during this override period */
	assignments: z.array(AssignmentSchema).default([]),
});
export type AssignmentOverride = z.infer<typeof AssignmentOverrideSchema>;

/**
 * Google Calendar Sync Schema
 *
 * Configuration and state for two-way sync between a Space (meeting room)
 * and a Google Calendar resource calendar.
 */
export const GoogleCalendarSyncSchema = z.object({
	/** Whether sync is active for this space */
	enabled: z.boolean().default(false),
	/** Google Workspace resource ID (from Admin SDK) */
	resourceId: z.string(),
	/** Calendar email, e.g. room-a@resource.calendar.google.com */
	calendarId: z.string(),
	/** UUID we generate for the webhook channel */
	watchChannelId: z.string().optional(),
	/** Google's resource ID returned by events.watch() (needed for channels.stop()) */
	watchResourceId: z.string().optional(),
	/** When the webhook channel expires (max 7 days) */
	watchExpiration: z.date().optional(),
	/** Timestamp of last successful incremental sync */
	lastSyncAt: z.date().optional(),
	/** Google's opaque sync cursor for events.list */
	lastSyncToken: z.string().optional(),
	/** Last error message; cleared on next successful sync */
	lastSyncError: z.string().optional(),
});
export type GoogleCalendarSync = z.infer<typeof GoogleCalendarSyncSchema>;

/**
 * Space Schema
 *
 * Bookable or interactive resource. Exists independently from map visuals.
 * Can be linked to a Trace section or visual instance for map display.
 *
 * Map representation:
 * - For point-based spaces (desks, workstations): `template_id` names the
 *   library piece; where it sits is the floor layout's position for this id
 * - For room-based spaces (meeting rooms): the Trace section's `linked_space_id`
 *   points at this Space (single link direction — the Space stores nothing)
 *
 * Booking hierarchy:
 * 1. Space Owner - if isSpaceOwnerRestricted() returns true, only space owner can book
 * 2. Override Assignments - if assignment_override is active, check those
 * 3. Base Assignments - check regular assignments array
 * 4. Open - if no restrictions, anyone can book
 *
 * @example
 * {
 *   _id: "507f1f77bcf86cd799439011",
 *   place_id: "floor_id_123",
 *   space_type_id: "desk_type_id",
 *   orderKey: "a0",
 *   label: "D-042",
 *   capacity: null,
 *   is_reservable: true,
 *   is_active: true,
 *   template_id: "desk_wide_template_id"
 * }
 */
export const SpaceSchema = z.object({
	/** MongoDB ObjectId as string */
	_id: z.string(),
	/** Reference to parent Floor place */
	place_id: z.string(),
	/** Reference to SpaceType */
	space_type_id: z.string(),
	/** Fractional index key for ordering within floor+type (auto-assigned, unique per floor+type) */
	orderKey: z.string(),
	/** User-editable display name (e.g., "John's Desk", "Board Room") - optional, for user reference only */
	name: z.string().optional(),
	/** Informational description shown to viewers (used by Areas of Interest).
	 *  PLAIN TEXT ONLY — rendered escaped, never as HTML. Length-capped. */
	description: z.string().max(500).optional(),
	/** User-editable display label (e.g., "D-001", "Meeting Room A", "F2D012") */
	label: z.string(),
	/** Multi-line label text. If present, takes precedence over label (for Meeting Rooms) */
	label_lines: z.array(z.string()).optional(),
	/** Reference to SpaceGroup (space can belong to one group) */
	groupId: z.string().nullable().default(null),
	/** When true, only assignees (owner/assignments) can reserve this space.
	 *  When false, assignments are associative only ("Sales sits here"). */
	restrict_to_assignments: z.boolean().default(false),
	/** Capacity (null for single-occupancy spaces) */
	capacity: z.number().int().positive().nullable(),
	/** How many bookings this resource takes for the same time */
	slots: z.number().int().min(1).default(1),
	/** Associated amenity IDs */
	amenity_ids: z.array(z.string()).default([]),
	/** Whether this space can be reserved */
	is_reservable: z.boolean().default(true),
	/** Per-space custom booking policy (full snapshot). Present = this space
	 *  has a custom policy; absent = follows the building policy. */
	booking_policy: BookingPolicyFieldsSchema.optional(),
	/** Space owner (exclusive booking rights) */
	space_owner: SpaceOwnerSchema.optional(),
	/** User/group assignments (date-range-first) */
	assignments: z.array(AssignmentSchema).default([]),
	/** Temporary override that supersedes all base assignments */
	assignment_override: AssignmentOverrideSchema.optional(),
	/** Whether this space is active */
	is_active: z.boolean().default(true),
	/** Library piece (SpaceVisualObject id) this space is drawn with. Its
	 *  place on the map is the floor layout's position keyed by this
	 *  space's id. */
	template_id: z.string().optional(),
	/** QR code version — incremented on regeneration for token revocation */
	qr_version: z.number().default(0),
	/** URL of the space image stored in R2 */
	image_url: z.string().optional(),
	/** Google Calendar two-way sync configuration (meeting rooms only) */
	google_calendar_sync: GoogleCalendarSyncSchema.optional(),
	/** Soft-delete tracking (populated when space is deleted) */
	deletion: z
		.object({
			deletedAt: z.date(),
			deletedBy: z.string(),
			reason: z.enum(["admin", "place_deleted"]),
		})
		.optional(),
	/** When this space was created */
	created_at: z.date(),
	/** When this space was last updated */
	updated_at: z.date(),
});
export type Space = z.infer<typeof SpaceSchema>;

/**
 * Create Space Schema
 *
 * For creating new spaces. Omits auto-generated fields.
 */
export const CreateSpaceSchema = SpaceSchema.omit({
	_id: true,
	orderKey: true, // Server assigns this automatically
	created_at: true,
	updated_at: true,
}).extend({
	name: z.string().optional(), // Optional display name
	label: z.string().optional(), // Optional on create, server can generate default
	groupId: z.string().nullable().optional(), // Optional on create
	capacity: z.number().int().positive().nullable().optional(),
	amenity_ids: z.array(z.string()).optional(),
	space_owner: SpaceOwnerSchema.optional(),
	assignments: z.array(AssignmentSchema).optional(),
	assignment_override: AssignmentOverrideSchema.optional(),
	is_active: z.boolean().optional(),
	is_reservable: z.boolean().optional(),
	slots: z.number().int().min(1).optional(),
});
export type CreateSpaceInput = z.infer<typeof CreateSpaceSchema>;

/**
 * Update Space Schema
 *
 * For partial updates to spaces.
 */
export const UpdateSpaceSchema = CreateSpaceSchema.partial();
export type UpdateSpaceInput = z.infer<typeof UpdateSpaceSchema>;

/**
 * Space Summary Schema
 *
 * Lightweight version for lists.
 */
export const SpaceSummarySchema = z.object({
	_id: z.string(),
	space_type_id: z.string(),
	orderKey: z.string(),
	name: z.string().optional(),
	label: z.string(),
	capacity: z.number().int().positive().nullable(),
	is_reservable: z.boolean(),
	is_active: z.boolean(),
});
export type SpaceSummary = z.infer<typeof SpaceSummarySchema>;

/**
 * Helper function to check if a space is restricted by its space owner at a
 * given moment — pass the BOOKING date, not the wall clock, when evaluating
 * a reservation (a scheduled release must apply to the dates being booked).
 *
 * Returns true if the space owner restriction is active (only owner can book).
 * Returns false if:
 * - No space owner exists
 * - restriction_disabled is true
 * - `at` is within a scheduled release window
 */
export function isSpaceOwnerRestricted(space: Space, at: Date = new Date()): boolean {
	if (!space.space_owner) return false;
	if (space.space_owner.restriction_disabled) return false;

	const inScheduledRelease = space.space_owner.scheduled_releases.some(
		(r) => at >= r.start_date && (!r.end_date || at <= r.end_date),
	);

	return !inScheduledRelease;
}

/**
 * Helper function to check if an assignment override is active at a given
 * moment — pass the BOOKING date, not the wall clock, when evaluating a
 * reservation (an override governs who may book the space FOR those dates).
 */
export function isAssignmentOverrideActive(space: Space, at: Date = new Date()): boolean {
	if (!space.assignment_override) return false;

	const { start_date, end_date } = space.assignment_override;

	return at >= start_date && (!end_date || at <= end_date);
}
