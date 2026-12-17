/**
 * Types for ReservationCard components
 */

import type { SpaceTypeCategory } from "@/lib/api";

export interface UserAvatar {
	type: "generated" | "custom" | "preset";
	url?: string;
	presetId?: string;
}

export interface Organizer {
	user_id: string;
	display_name?: string;
	email: string;
	avatar?: UserAvatar;
}

export interface SpaceInfo {
	_id: string;
	name: string;
	label?: string;
	space_type_id?: string;
	capacity?: number | null;
}

export interface SpaceTypeInfo {
	_id: string;
	name: string;
	/** Machine-readable category — identity for meeting-room gating (undefined
	 *  on the degenerate "space type missing" fallback = not a room). */
	category?: SpaceTypeCategory;
}

export interface LocationInfo {
	floor: { _id: string; name: string };
	building: { _id: string; name: string };
}

/**
 * Hydrated reservation data for card display
 * Includes joined space, spaceType, and location data
 */
export interface ReservationCardData {
	// From Reservation
	_id: string;
	title?: string;
	date: string;
	start_datetime?: string;
	end_datetime?: string;
	is_all_day: boolean;
	status: "confirmed" | "tentative" | "cancelled";
	check_in_status: string;
	organizer: Organizer;
	created_by: string;
	created_by_user?: Organizer;
	created_at: string;
	source: string;
	checked_in_at?: string;
	checked_out_at?: string;

	// Check-in policy fields
	check_in_required?: boolean;
	auto_release_at?: string;

	// Attendees (meeting rooms)
	attendees?: Array<{
		user_id?: string;
		email: string;
		display_name?: string;
		response_status: string;
		avatar?: UserAvatar;
	}>;

	// Joined data
	space: SpaceInfo;
	spaceType: SpaceTypeInfo;
	location: LocationInfo;
}

export type ReservationStatus = "confirmed" | "tentative" | "cancelled";

export type CheckInStatus =
	| "not_required"
	| "pending"
	| "checked_in"
	| "checked_out"
	| "auto_released"
	| "no_show";
