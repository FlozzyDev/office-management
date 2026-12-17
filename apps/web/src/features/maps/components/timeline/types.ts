/**
 * Types for the Resource Timeline Panel
 */

import type { Reservation, Space, SpaceType, WorkingHoursConfig } from "@/lib/api";
import type { SpaceAvailabilityStatus } from "../../types";
import type { MapViewMode } from "../toolbar";
import type { DisplayRange } from "./utils";

/**
 * Props for ResourceTimelinePanel
 */
export interface ResourceTimelinePanelProps {
	/** The space being viewed */
	space: Space;
	/** Space type for the selected space */
	spaceType: SpaceType | null;
	/** Reservations for this space on the selected date */
	reservations: Reservation[];
	/** Selected date in YYYY-MM-DD format */
	selectedDate: string;
	/** Handler when date changes */
	onDateChange: (date: string) => void;
	/** Working hours from the site */
	workingHoursConfig: WorkingHoursConfig;
	/** Current user ID to highlight their reservations */
	currentUserId?: string;
	/** View mode (live or schedule) */
	viewMode: MapViewMode;
	/** Resolved availability for this space — drives the unavailable
	 *  overlay (owner-restricted) and the closed-day display. */
	availability?: SpaceAvailabilityStatus | null;
	/** Slots still open at the time being viewed (multi resources); unset for a whole-day view */
	openSlots?: number;
	/** Handler to close the timeline panel */
	onClose: () => void;
	/** Handler when reserve button clicked or empty slot clicked */
	onReserve: (startTime?: string) => void;
	/** Handler when a reservation block is clicked */
	onSelectReservation: (reservation: Reservation) => void;
	/** Effective check-in window for this space (resolved policy) — the
	 *  by-place reservations aren't /my-enriched, so the panel needs this
	 *  to compute check-in eligibility with the REAL window. */
	checkInWindowMinutes?: number;
	/** One-click check-in on the user's own pending reservation */
	onCheckIn?: (reservationId: string) => void;
	/** Debug: total reservations on the floor (before filtering by space) */
	totalFloorReservations?: number;
}

/**
 * Props for TimelineHeader (hour labels)
 */
export interface TimelineHeaderProps {
	/** Display range (office hours plus 1h buffer on each side) */
	displayRange: DisplayRange;
	/** Width of each hour column in pixels */
	hourWidth: number;
}

/**
 * Props for TimelineGrid
 */
export interface TimelineGridProps {
	/** Working hours config (used for timezone when positioning reservations) */
	workingHoursConfig: WorkingHoursConfig;
	/** Display range (office hours plus 1h buffer on each side) */
	displayRange: DisplayRange;
	/** Reservations to display */
	reservations: Reservation[];
	/** Width of each hour column in pixels */
	hourWidth: number;
	/** Current user ID for highlighting */
	currentUserId?: string;
	/** View mode for now indicator */
	viewMode: MapViewMode;
	/** Selected date */
	selectedDate: string;
	/** Handler when empty slot clicked */
	onEmptySlotClick: (startTime: string) => void;
	/** Handler when reservation block clicked */
	onReservationClick: (reservation: Reservation) => void;
	/** When true, empty quarter slots are inert — used when the space is
	 *  fully booked for the day so the user can't open a reservation modal
	 *  on a slot that won't accept it. Existing reservation blocks remain
	 *  clickable so users can still inspect who has the space. */
	bookingDisabled?: boolean;
}

/**
 * Props for TimelineReservationBlock
 */
export interface TimelineReservationBlockProps {
	/** The reservation to display */
	reservation: Reservation;
	/** Position as percentage from left */
	left: number;
	/** Width as percentage */
	width: number;
	/** Row of the block and how many rows share the grid (overlapping bookings) */
	lane?: number;
	laneCount?: number;
	/** Whether this is the current user's reservation */
	isOwn: boolean;
	/** Site timezone for formatting times */
	timezone?: string;
	/** Click handler */
	onClick: () => void;
}

/**
 * Props for TimelineNowIndicator
 */
export interface TimelineNowIndicatorProps {
	/** Display range to calculate position */
	displayRange: DisplayRange;
	/** Site timezone for "now" calculation */
	timezone?: string;
	/** Whether to show (only in live mode) */
	visible: boolean;
}

/**
 * Position data for a reservation on the timeline
 */
export interface ReservationPosition {
	/** Percentage from left (0-100) */
	left: number;
	/** Width as percentage (0-100) */
	width: number;
}

/** Default hour column width in pixels */
export const DEFAULT_HOUR_WIDTH = 96;
