import { fetchApi } from "./client";
import { buildQueryParams } from "./query-params";
import type {
	BookingPolicyFields,
	DailyStatusSource,
	DailyStatusType,
	StatusDefaults,
} from "./types";

// ============================================================================
// Reservations API
// ============================================================================

export const reservationsApi = {
	/**
	 * Get reservations for a space on a specific date
	 * Returns reservations and the resolved booking policy
	 */
	getBySpace: (spaceId: string, date: string, timezone?: string) =>
		fetchApi<ReservationsBySpaceResponse>(
			`/api/reservations/by-space/${spaceId}?date=${date}${timezone ? `&timezone=${encodeURIComponent(timezone)}` : ""}`,
		),

	/**
	 * Get all reservations for a place (floor) on a specific date
	 * Used for map coloring
	 */
	getByPlace: (placeId: string, date: string, timezone?: string) =>
		fetchApi<Reservation[]>(
			`/api/reservations/by-place/${placeId}?date=${date}${timezone ? `&timezone=${encodeURIComponent(timezone)}` : ""}`,
		),

	/**
	 * Get current user's reservations
	 */
	getMy: (options?: {
		status?: string;
		upcoming?: boolean;
		limit?: number;
		date_from?: string;
		date_to?: string;
	}) => {
		const qs = buildQueryParams({
			status: options?.status,
			upcoming: options?.upcoming ? "true" : undefined,
			limit: options?.limit,
			date_from: options?.date_from,
			date_to: options?.date_to,
		});
		return fetchApi<Reservation[]>(`/api/reservations/my${qs}`);
	},

	/**
	 * Create a new reservation
	 */
	create: (data: CreateReservationRequest) =>
		fetchApi<Reservation>("/api/reservations", { method: "POST", body: data }),

	/**
	 * Create multiple reservations for multiple dates (multi-day booking)
	 * All-or-nothing: if any date has a conflict, no reservations are created
	 */
	createMultiDay: (data: CreateMultiDayReservationRequest) =>
		fetchApi<CreateMultiDayReservationResponse>("/api/reservations/multi-day", {
			method: "POST",
			body: data,
		}),

	/**
	 * Cancel a reservation
	 */
	cancel: (id: string) =>
		fetchApi<{ success: boolean }>(`/api/reservations/${id}`, {
			method: "DELETE",
		}),

	/**
	 * Check in to a reservation
	 */
	checkIn: (id: string) =>
		fetchApi<{ success: boolean; checked_in_at: string }>(`/api/reservations/${id}/check-in`, {
			method: "POST",
		}),

	/**
	 * Check out from a reservation
	 */
	checkOut: (id: string) =>
		fetchApi<{ success: boolean; checked_out_at: string }>(`/api/reservations/${id}/check-out`, {
			method: "POST",
		}),

	/**
	 * Update a reservation
	 */
	update: (id: string, data: UpdateReservationRequest) =>
		fetchApi<Reservation>(`/api/reservations/${id}`, {
			method: "PUT",
			body: data,
		}),
};

// ═══════════════════════════════════════════════════════════════════════════
// User Daily Status API
// ═══════════════════════════════════════════════════════════════════════════

export interface ResolvedStatus {
	date: string;
	status: DailyStatusType;
	source: DailyStatusSource;
	canEdit: boolean;
}

export const userStatusApi = {
	/**
	 * Get status for a date range
	 */
	getStatusRange: (start: string, end: string) =>
		fetchApi<ResolvedStatus[]>(`/api/users/me/status/range?start=${start}&end=${end}`),

	/**
	 * Set status for a specific date (manual override)
	 */
	setStatus: (date: string, status: DailyStatusType) =>
		fetchApi<ResolvedStatus>(`/api/users/me/status/${date}`, {
			method: "PUT",
			body: { status },
		}),

	/**
	 * Clear manual status for a specific date (revert to auto)
	 */
	clearStatus: (date: string) =>
		fetchApi<ResolvedStatus>(`/api/users/me/status/${date}`, {
			method: "DELETE",
		}),

	/**
	 * Get user's status defaults (weekday defaults)
	 */
	getDefaults: () => fetchApi<{ statusDefaults: StatusDefaults }>("/api/users/me/status/defaults"),

	/**
	 * Update user's status defaults
	 */
	updateDefaults: (defaults: StatusDefaults) =>
		fetchApi<{ success: boolean; statusDefaults: StatusDefaults }>(
			"/api/users/me/status/defaults",
			{
				method: "PUT",
				body: defaults,
			},
		),
};

// Admin Reservations API (for admin reservations browser)
export interface AdminReservationsQuery {
	date_from?: string;
	date_to?: string;
	status?: string;
	space_type_id?: string;
	place_id?: string;
	user_id?: string;
	sort?: string;
	order?: "asc" | "desc";
	limit?: number;
	cursor?: string;
}

export interface AdminReservationsResponse {
	reservations: Reservation[];
	nextCursor: string | null;
	hasMore: boolean;
	total: number;
}

export interface AdminFilterOptions {
	floors: Array<{ _id: string; name: string }>;
	spaceTypes: Array<{ _id: string; name: string }>;
	users: Array<{ _id: string; name: string; email: string }>;
}

export interface ValidationWarning {
	code: string;
	message: string;
}

export interface ReassignUserResult {
	success: boolean;
	reservation?: Reservation;
	error?: string;
	warnings?: ValidationWarning[];
}

export const adminReservationsApi = {
	/**
	 * Get reservations with filters and pagination
	 */
	list: (query: AdminReservationsQuery = {}) => {
		const qs = buildQueryParams({
			date_from: query.date_from,
			date_to: query.date_to,
			status: query.status,
			space_type_id: query.space_type_id,
			place_id: query.place_id,
			user_id: query.user_id,
			sort: query.sort,
			order: query.order,
			limit: query.limit,
			cursor: query.cursor,
		});
		return fetchApi<AdminReservationsResponse>(`/api/admin/reservations${qs}`);
	},

	/**
	 * Get filter options (floors, space types, users)
	 */
	getFilterOptions: () => fetchApi<AdminFilterOptions>("/api/admin/reservations/filter-options"),

	/**
	 * Cancel a reservation (admin action) — uses shared cancel route for full
	 * cancellation flow (Google sync, notifications, audit, cancellation tracking)
	 */
	cancel: (id: string) =>
		fetchApi<{ success: boolean }>(`/api/reservations/${id}`, {
			method: "DELETE",
		}),

	/** Bulk cancel reservations */
	bulkCancel: (ids: string[]) =>
		fetchApi<{ cancelled: number }>("/api/admin/reservations/bulk-cancel", {
			method: "POST",
			body: { ids },
		}),

	/**
	 * Reassign a single reservation to a different user
	 * Validates access and quotas, allows override with audit trail
	 */
	reassignUser: (reservationId: string, userId: string, override?: boolean) =>
		fetchApi<ReassignUserResult>(`/api/admin/reservations/${reservationId}/reassign-user`, {
			method: "POST",
			body: { user_id: userId, override },
		}),
};

// ============================================================================
// Reservation Types
// ============================================================================

/** Reservation organizer - who the reservation is FOR */
export interface ReservationOrganizer {
	/** User ID */
	user_id: string;
	/** Email address */
	email: string;
	/** Display name */
	display_name?: string;
	/** User avatar (enriched by API) */
	avatar?: { type: "generated" | "custom" | "preset"; url?: string; presetId?: string };
}

/** Reservation attendee - for meeting rooms with multiple participants */
export interface ReservationAttendee {
	/** User ID (null if external) */
	user_id?: string;
	/** Email address */
	email: string;
	/** Display name */
	display_name?: string;
	/** Response status */
	response_status: "needs_action" | "declined" | "tentative" | "accepted";
	/** Is attendance optional? */
	optional?: boolean;
	/** User avatar (enriched by API, absent for external attendees) */
	avatar?: { type: "generated" | "custom" | "preset"; url?: string; presetId?: string };
}

/** Conference/meeting link information */
export interface ConferenceData {
	/** Provider type */
	provider: "google_meet" | "zoom" | "teams" | "webex" | "other";
	/** Meeting link URL */
	uri: string;
	/** Additional info (passcode, dial-in, etc.) */
	notes?: string;
}

/** Reservation status */
export type ReservationStatus = "confirmed" | "tentative" | "cancelled";

/** Calendar show-as display */
export type ReservationShowAs =
	| "free"
	| "tentative"
	| "busy"
	| "out_of_office"
	| "working_elsewhere";

/** Reservation visibility */
export type ReservationVisibility = "default" | "public" | "private" | "confidential";

/** Check-in status */
export type CheckInStatus =
	| "not_required"
	| "pending"
	| "checked_in"
	| "checked_out"
	| "no_show"
	| "auto_released";

/** Reservation source */
export type ReservationSource = "app" | "google_calendar" | "kiosk" | "walk_in";

/** Full reservation entity */
export interface Reservation {
	_id: string;
	/** RFC 5545 UID (globally unique) */
	ical_uid: string;
	/** Reference to Space being booked */
	space_id: string;
	/** Reference to SpaceType (denormalized for quota queries) */
	space_type_id: string;
	/** User ID who created this reservation (quota charged here) */
	created_by: string;
	/** Enriched created_by user data (when different from organizer) */
	created_by_user?: {
		user_id: string;
		display_name?: string;
		email: string;
		avatar?: { type: "generated" | "custom" | "preset"; url?: string; presetId?: string };
	};
	/** Display title */
	title: string;
	/** Optional notes (HTML allowed) */
	description?: string;
	/** true = all-day (desks), false = timed (meeting rooms) */
	is_all_day: boolean;
	/** Local calendar date in Place timezone (YYYY-MM-DD) — always present */
	date: string;
	/** UTC start datetime (ISO string) — only for timed reservations */
	start_datetime?: string;
	/** UTC end datetime (ISO string) — only for timed reservations */
	end_datetime?: string;
	/** Reservation status */
	status: ReservationStatus;
	/** How to display in calendar views */
	show_as: ReservationShowAs;
	/** Who can see reservation details */
	visibility: ReservationVisibility;
	/** Who the reservation is FOR */
	organizer: ReservationOrganizer;
	/** Additional participants (meeting rooms) */
	attendees?: ReservationAttendee[];
	/** Whether check-in is required */
	check_in_required: boolean;
	/** Current check-in status */
	check_in_status: CheckInStatus;
	/** When user checked in */
	checked_in_at?: string;
	/** When user checked out (if early) */
	checked_out_at?: string;
	/** When auto-release will trigger */
	auto_release_at?: string;
	/** Meeting link information */
	conference_data?: ConferenceData;
	/** Where reservation originated */
	source: ReservationSource;
	/** Increment on each update */
	sequence: number;
	/** When created */
	created_at: string;
	/** When last updated */
	updated_at: string;
	/** Floor (place) the reserved space sits on */
	place_id?: string;
	/** Server-enriched on /my: floor name, space label/name (no per-row space fetch needed) */
	place_name?: string;
	space_label?: string;
	space_name?: string;
	/** Server-enriched on /my: EFFECTIVE check-in window from the resolved
	 *  booking policy (per-space overrides included) */
	check_in_window_minutes?: number;
}

/** A space's slots for the date or window asked for; `used` is the peak at one moment */
export interface SpaceSlotCounts {
	total: number;
	used: number;
	open: number;
}

/** Response from getBySpace endpoint */
export interface ReservationsBySpaceResponse {
	reservations: Reservation[];
	policy: BookingPolicyFields;
	slots: SpaceSlotCounts;
}

/** Request to create a reservation */
export interface CreateReservationRequest {
	/** Space to book */
	space_id: string;
	/** If provided, creates booking FOR this user (delegate booking - requires book_for_others permission) */
	organizer_user_id?: string;
	/** Display title (optional, defaults to "{User}'s Reservation") */
	title?: string;
	/** Optional notes */
	description?: string;
	/** true = all-day, false = timed */
	is_all_day: boolean;
	/** Local calendar date (YYYY-MM-DD) */
	date: string;
	/** UTC start datetime (ISO string) — required for timed */
	start_datetime?: string;
	/** UTC end datetime (ISO string) — required for timed */
	end_datetime?: string;
	/** Show-as setting */
	show_as?: ReservationShowAs;
	/** Visibility setting */
	visibility?: ReservationVisibility;
	/** Attendees (meeting rooms) */
	attendees?: ReservationAttendee[];
	/** Meeting link */
	conference_data?: ConferenceData;
}

/** Request to create multiple reservations for multiple dates */
export interface CreateMultiDayReservationRequest {
	/** Space to book */
	space_id: string;
	/** If provided, creates booking FOR this user (delegate booking) */
	organizer_user_id?: string;
	/** Display title */
	title?: string;
	/** Optional notes */
	description?: string;
	/** true = all-day, false = timed */
	is_all_day: boolean;
	/** Array of dates to book (YYYY-MM-DD format) */
	dates: string[];
	/** For timed reservations: start time (HH:MM:SS or HH:MM:SS.sssZ) */
	start_time?: string;
	/** For timed reservations: end time (HH:MM:SS or HH:MM:SS.sssZ) */
	end_time?: string;
	/** Attendees (meeting rooms) */
	attendees?: Array<{
		email: string;
		display_name?: string;
		response_status?: string;
	}>;
}

/** Response from multi-day reservation creation */
export interface CreateMultiDayReservationResponse {
	/** Created reservations (only present on success) */
	reservations?: Reservation[];
	/** Error details (only present on failure) */
	error?: {
		code: string;
		message: string;
		details?: Record<string, unknown>;
	};
	/** Dates that have conflicts (only present when error.code === 'CONFLICT') */
	conflicting_dates?: string[];
}

/** Request to update a reservation */
export interface UpdateReservationRequest {
	title?: string;
	description?: string;
	is_all_day?: boolean;
	date?: string;
	start_datetime?: string;
	end_datetime?: string;
	attendees?: ReservationAttendee[];
}
