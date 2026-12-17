// Object templates

export type ObjectCategory =
	| "Seating"
	| "Tables"
	| "Storage"
	| "Kitchen"
	| "Equipment"
	| "Structure"
	| "Facilities"
	| "Games"
	| "Decor"
	| "Custom";

export interface ObjectTemplate {
	_id: string;
	/** Library manifest id (`family/variant`) */
	key: string;
	/** Display name — shared by every variant in a family */
	name: string;
	/** Family key. Custom uploads use "custom" and never group. */
	type: string;
	/** Variant id within the family (absent on custom uploads → singleton card) */
	variant?: string;
	/** Position within the family; lowest = default variant */
	order?: number;
	/** Soft-deprecated by the visual-template sync — hidden from palettes,
	 *  still renders for existing placements. */
	deprecated?: boolean;
	category: ObjectCategory;
	svg_data: string;
	/** Drawn size in map pixels */
	width: number;
	height: number;
	/** Whether a placed object may be made bookable */
	reservable_option?: boolean;
	/** Whether the art carries theme classes */
	themeable?: boolean;
	/** Node position of a bookable object, pixels from the centre */
	seat_anchor?: { x: number; y: number } | null;
	created_at?: string;
	updated_at?: string;
}

export type Permission =
	| "view_admin"
	| "manage_users"
	| "view_users"
	| "manage_user_groups"
	| "manage_places"
	| "manage_spaces"
	| "manage_roles"
	| "manage_settings"
	| "manage_organization"
	| "book_spaces"
	| "book_for_others"
	| "view_maps"
	| "manage_reservations";

export type DailyStatusType = "in_office" | "remote" | "ooo" | "na" | "disabled";
export type DailyStatusSource = "manual" | "check_in" | "auto" | "default";

export interface StatusDefaults {
	sunday?: DailyStatusType;
	monday?: DailyStatusType;
	tuesday?: DailyStatusType;
	wednesday?: DailyStatusType;
	thursday?: DailyStatusType;
	friday?: DailyStatusType;
	saturday?: DailyStatusType;
}

/** Booking policy fields — how spaces of a type can be booked. Per-user
 *  daily caps are NOT policy — they live on User.booking_allowances. */
export interface BookingPolicyFields {
	/** Booking mode: all_day_only (desks), timed_only (meeting rooms), or both */
	allowed_booking_modes: "all_day_only" | "timed_only" | "both";
	/** Minimum duration in minutes (timed bookings only) */
	min_duration_minutes?: number;
	/** Maximum duration in minutes (timed bookings only) */
	max_duration_minutes?: number;
	/** Whether booking window restriction is enabled */
	booking_window_enabled?: boolean;
	/** How far ahead users can book (days). 0 = same-day only. Only enforced when booking_window_enabled is true. */
	booking_window_days?: number;
	/** Whether check-in is required */
	check_in_required?: boolean;
	/** Minutes before start when check-in opens */
	check_in_window_minutes?: number;
	/** Whether no-shows are auto-released (only meaningful when check_in_required) */
	auto_release_enabled?: boolean;
	/** Minutes after start to auto-release if not checked in (enforced when
	 *  check_in_required AND auto_release_enabled) */
	auto_release_minutes?: number;
}

export type NotificationEventType =
	| "reservation_confirmed"
	| "reservation_cancelled"
	| "reservation_updated"
	| "check_in_reminder";

export type NotificationChannel = "email" | "push" | "in_app" | "slack";

export type ReminderMinutes = "5" | "10" | "15" | "30" | "60";

export const ALLOWED_CONTENT_TYPES = ["image/svg+xml", "image/png", "image/webp"] as const;

export type AllowedContentType = (typeof ALLOWED_CONTENT_TYPES)[number];

export const MAX_FILE_SIZE = 2 * 1024 * 1024; // 2MB
