import { z } from "zod";

const DateStringSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);

export const OrganizerSchema = z.object({
	user_id: z.string(),
	email: z.string().email(),
	display_name: z.string().optional(),
});
export type Organizer = z.infer<typeof OrganizerSchema>;

export const AttendeeSchema = z.object({
	user_id: z.string().optional(),
	email: z.string().email(),
	display_name: z.string().optional(),
	response_status: z.enum(["needs_action", "declined", "tentative", "accepted"]),
	optional: z.boolean().optional(),
});
export type Attendee = z.infer<typeof AttendeeSchema>;

export const ConferenceDataSchema = z.object({
	provider: z.enum(["google_meet", "zoom", "teams", "webex", "other"]),
	uri: z.string().url(),
	notes: z.string().optional(),
});
export type ConferenceData = z.infer<typeof ConferenceDataSchema>;

export const ExternalIdsSchema = z.object({
	google_calendar_id: z.string().optional(),
});
export type ExternalIds = z.infer<typeof ExternalIdsSchema>;

export const SyncStateSchema = z.object({
	google: z
		.object({
			etag: z.string().optional(),
			last_synced_at: z.date().optional(),
		})
		.optional(),
});
export type SyncState = z.infer<typeof SyncStateSchema>;

export const ReservationStatusSchema = z.enum(["confirmed", "tentative", "cancelled"]);
export type ReservationStatus = z.infer<typeof ReservationStatusSchema>;

export const ShowAsSchema = z.enum([
	"free",
	"tentative",
	"busy",
	"out_of_office",
	"working_elsewhere",
]);
export type ShowAs = z.infer<typeof ShowAsSchema>;

export const VisibilitySchema = z.enum(["default", "public", "private", "confidential"]);
export type Visibility = z.infer<typeof VisibilitySchema>;

export const CheckInStatusSchema = z.enum([
	"not_required",
	"pending",
	"checked_in",
	"checked_out",
	"no_show",
	"auto_released",
]);
export type CheckInStatus = z.infer<typeof CheckInStatusSchema>;

export const CancellationReasonSchema = z.enum([
	"manual",
	"admin",
	"failed_check_in",
	"external_sync",
	"space_deleted",
	"place_deleted",
	"user_suspended",
	"user_removed",
]);
export type CancellationReason = z.infer<typeof CancellationReasonSchema>;

export const CancellationSchema = z.object({
	cancelledAt: z.date(),
	cancelledBy: z.string(),
	reason: CancellationReasonSchema,
});
export type Cancellation = z.infer<typeof CancellationSchema>;

export const ReservationSourceSchema = z.enum(["app", "google_calendar", "kiosk", "walk_in"]);
export type ReservationSource = z.infer<typeof ReservationSourceSchema>;

export const SyncStatusSchema = z.enum(["pending", "synced", "failed", "not_linked"]);
export type SyncStatus = z.infer<typeof SyncStatusSchema>;

/**
 * One booking of one space. `date` is the calendar date in the place's
 * timezone; `start_datetime` and `end_datetime` are UTC instants and are only
 * set on timed bookings.
 */
export const ReservationSchema = z.object({
	_id: z.string(),
	ical_uid: z.string(),
	space_id: z.string(),
	space_type_id: z.string(),
	/** The floor the space is on. */
	place_id: z.string(),
	/** Who made the booking. Differs from the organizer when booked for someone else. */
	created_by: z.string(),
	title: z.string().min(1),
	description: z.string().optional(),
	is_all_day: z.boolean(),
	date: DateStringSchema,
	start_datetime: z.date().optional(),
	end_datetime: z.date().optional(),
	status: ReservationStatusSchema,
	show_as: ShowAsSchema.default("busy"),
	visibility: VisibilitySchema.default("default"),
	organizer: OrganizerSchema,
	attendees: z.array(AttendeeSchema).optional(),
	check_in_required: z.boolean(),
	check_in_status: CheckInStatusSchema,
	checked_in_at: z.date().optional(),
	checked_out_at: z.date().optional(),
	auto_release_at: z.date().optional(),
	cancellation: CancellationSchema.optional(),
	conference_data: ConferenceDataSchema.optional(),
	source: ReservationSourceSchema,
	sequence: z.number().int().nonnegative(),
	external_ids: ExternalIdsSchema.optional(),
	sync_state: SyncStateSchema.optional(),
	sync_status: SyncStatusSchema.optional(),
	sync_error: z.string().optional(),
	created_at: z.date(),
	updated_at: z.date(),
});
export type Reservation = z.infer<typeof ReservationSchema>;

export const CreateReservationInputSchema = z
	.object({
		space_id: z.string(),
		/** Book for someone else. Needs the book_for_others permission. */
		organizer_user_id: z.string().optional(),
		title: z.string().min(1).optional(),
		description: z.string().optional(),
		is_all_day: z.boolean(),
		date: DateStringSchema,
		start_datetime: z.string().datetime().optional(),
		end_datetime: z.string().datetime().optional(),
		show_as: ShowAsSchema.optional(),
		visibility: VisibilitySchema.optional(),
		attendees: z.array(AttendeeSchema).optional(),
		conference_data: ConferenceDataSchema.optional(),
	})
	.refine((data) => data.is_all_day || (!!data.start_datetime && !!data.end_datetime), {
		message: "start_datetime and end_datetime are required for timed reservations",
		path: ["start_datetime"],
	});
export type CreateReservationInput = z.infer<typeof CreateReservationInputSchema>;

export const UpdateReservationInputSchema = z.object({
	space_id: z.string().optional(),
	organizer_user_id: z.string().optional(),
	title: z.string().min(1).optional(),
	description: z.string().optional(),
	is_all_day: z.boolean().optional(),
	date: DateStringSchema.optional(),
	start_datetime: z.string().datetime().optional(),
	end_datetime: z.string().datetime().optional(),
	show_as: ShowAsSchema.optional(),
	visibility: VisibilitySchema.optional(),
	attendees: z.array(AttendeeSchema).optional(),
	conference_data: ConferenceDataSchema.optional(),
});
export type UpdateReservationInput = z.infer<typeof UpdateReservationInputSchema>;

export const ReservationSummarySchema = z.object({
	_id: z.string(),
	space_id: z.string(),
	title: z.string(),
	is_all_day: z.boolean(),
	date: DateStringSchema,
	start_datetime: z.date().optional(),
	end_datetime: z.date().optional(),
	status: ReservationStatusSchema,
	organizer: OrganizerSchema,
	check_in_status: CheckInStatusSchema,
});
export type ReservationSummary = z.infer<typeof ReservationSummarySchema>;
