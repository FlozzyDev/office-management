/**
 * Reservation Test Factories
 *
 * Centralized factory functions for creating consistent reservation test data.
 */

import type { ReservationCardData } from "@/components/reservations";

/**
 * Create a mock reservation.
 */
export function createMockReservation(
	overrides?: Partial<ReservationCardData>,
): ReservationCardData {
	return {
		_id: "res-123",
		title: "Team Meeting",
		date: "2026-01-15",
		start_datetime: "2026-01-15T09:00:00Z",
		end_datetime: "2026-01-15T10:00:00Z",
		is_all_day: false,
		status: "confirmed",
		check_in_status: "pending",
		organizer: {
			user_id: "user-1",
			email: "john@example.com",
			display_name: "John Doe",
		},
		created_by: "user-1",
		created_at: "2026-01-10T10:00:00Z",
		source: "app",
		space: {
			_id: "space-1",
			name: "Desk 1",
			label: "D-001",
			space_type_id: "type-desk",
		},
		spaceType: {
			_id: "type-desk",
			name: "Desk",
		},
		location: {
			floor: { _id: "floor-1", name: "Floor 1" },
			building: { _id: "building-1", name: "HQ Building" },
		},
		...overrides,
	};
}

/**
 * Create a mock meeting room reservation.
 */
export function createMockMeetingRoomReservation(
	overrides?: Partial<ReservationCardData>,
): ReservationCardData {
	return createMockReservation({
		title: "Sprint Planning",
		space: {
			_id: "space-mr-1",
			name: "Meeting Room Alpha",
			label: "MR-001",
			space_type_id: "type-meeting",
		},
		spaceType: {
			_id: "type-meeting",
			name: "Meeting Room",
			category: "room",
		},
		attendees: [
			{
				user_id: "user-2",
				email: "jane@example.com",
				display_name: "Jane Smith",
				response_status: "accepted",
			},
		],
		...overrides,
	});
}
