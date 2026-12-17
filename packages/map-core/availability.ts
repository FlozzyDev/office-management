/**
 * Space availability — the single rule set that decides what color a space
 * wears on the map, and how that maps onto the portrait state machine.
 */

import { type TimeInterval, openSlots, peakConcurrency } from "@app/core-domain";
import { doesReservationOverlapRange, isReservationActiveAt, parseDateTime } from "./reservations";
import type {
	ReservationLike,
	SpaceAvailabilityInput,
	SpaceAvailabilityStatus,
	ViewerAccessMap,
} from "./types";

/** A reservation as seen by availability: needs a space id on top of the times. */
export type SpaceReservationLike = ReservationLike & { space_id: string };

/** A space as seen by availability; `slots` is how many bookings it takes at once (default 1). */
export type SpaceSlotsInput = SpaceAvailabilityInput & { slots?: number };

/** How many of a space's slots are taken in the time being viewed. */
export interface SpaceSlotUsage {
	/** How many bookings the space takes for the same time */
	total: number;
	/** Peak number of bookings in force at once */
	used: number;
	open: number;
}

export interface ComputeSpaceAvailabilityParams {
	spaces: ReadonlyArray<SpaceSlotsInput>;
	reservations: ReadonlyArray<SpaceReservationLike>;
	/**
	 * Server-computed booking verdicts keyed by space id. While the access
	 * query is still loading, pass `undefined` — every space is treated as
	 * allowed so desks don't flash terracotta on first paint.
	 */
	viewerAccess?: ViewerAccessMap;
	/** "live" checks against `now`; "schedule" checks against the picked date/time. */
	mode: "live" | "schedule";
	/** Active date (YYYY-MM-DD) in the site timezone. */
	date: string;
	/** Picked start time (HH:mm), or null for "whole day". */
	timeStart?: string | null;
	/** Picked end time (HH:mm), or null. With `timeStart` set, enables range overlap. */
	timeEnd?: string | null;
	/** Site IANA timezone. */
	timezone?: string;
	/** Injectable clock for live mode (defaults to `new Date()`). */
	now?: Date;
}

const WHOLE_DAY: TimeInterval = {
	start: Number.NEGATIVE_INFINITY,
	end: Number.POSITIVE_INFINITY,
};

/** The reservation as an interval; all-day ones, and timed ones missing a time, span the day. */
function reservationInterval(reservation: ReservationLike): TimeInterval {
	if (reservation.is_all_day || !reservation.start_datetime || !reservation.end_datetime) {
		return WHOLE_DAY;
	}
	return {
		start: new Date(reservation.start_datetime).getTime(),
		end: new Date(reservation.end_datetime).getTime(),
	};
}

/**
 * Count each space's taken and open slots for the time being viewed.
 *
 * Reservation matching:
 * - a start+end pair → the PEAK number of non-cancelled reservations in
 *   force at once inside the range (back-to-back bookings share a slot)
 * - live mode (no range) → reservations active right now
 * - a start time only → reservations active at that instant
 * - neither → the peak over the whole day
 */
export function computeSpaceSlotUsage(
	params: ComputeSpaceAvailabilityParams,
): Map<string, SpaceSlotUsage> {
	const { spaces, reservations, mode, date, timeStart, timeEnd, timezone } = params;
	const now = params.now ?? new Date();

	const isRange = !!timeStart && !!timeEnd;
	const isInstant = !isRange && (mode === "live" || !!timeStart);
	const rangeStart = isRange ? parseDateTime(date, timeStart ?? null, timezone) : null;
	const rangeEnd = isRange ? parseDateTime(date, timeEnd ?? null, timezone) : null;
	const instant = mode === "live" ? now : parseDateTime(date, timeStart ?? null, timezone);

	const activeNow = new Map<string, number>();
	const intervals = new Map<string, TimeInterval[]>();

	for (const reservation of reservations) {
		if (reservation.status === "cancelled") continue;

		if (isInstant) {
			if (isReservationActiveAt(reservation, instant, timezone)) {
				activeNow.set(reservation.space_id, (activeNow.get(reservation.space_id) ?? 0) + 1);
			}
			continue;
		}

		if (
			rangeStart &&
			rangeEnd &&
			!doesReservationOverlapRange(reservation, rangeStart, rangeEnd, timezone)
		) {
			continue;
		}
		const list = intervals.get(reservation.space_id);
		const interval = reservationInterval(reservation);
		if (list) list.push(interval);
		else intervals.set(reservation.space_id, [interval]);
	}

	const window: TimeInterval =
		rangeStart && rangeEnd ? { start: rangeStart.getTime(), end: rangeEnd.getTime() } : WHOLE_DAY;

	const usage = new Map<string, SpaceSlotUsage>();
	for (const space of spaces) {
		const total = Math.max(1, space.slots ?? 1);
		const used = isInstant
			? (activeNow.get(space._id) ?? 0)
			: peakConcurrency(intervals.get(space._id) ?? [], window);
		usage.set(space._id, { total, used, open: openSlots(total, used) });
	}
	return usage;
}

/**
 * The reservations that count against each space's slots for the time being
 * viewed, by space id. Matching is the same as `computeSpaceSlotUsage`.
 */
export function reservationsInView<R extends SpaceReservationLike>(
	params: Omit<ComputeSpaceAvailabilityParams, "spaces" | "reservations" | "viewerAccess"> & {
		reservations: ReadonlyArray<R>;
	},
): Map<string, R[]> {
	const { reservations, mode, date, timeStart, timeEnd, timezone } = params;
	const isRange = !!timeStart && !!timeEnd;
	const isInstant = !isRange && (mode === "live" || !!timeStart);
	const rangeStart = isRange ? parseDateTime(date, timeStart ?? null, timezone) : null;
	const rangeEnd = isRange ? parseDateTime(date, timeEnd ?? null, timezone) : null;
	const instant =
		mode === "live" ? (params.now ?? new Date()) : parseDateTime(date, timeStart ?? null, timezone);

	const bySpace = new Map<string, R[]>();
	for (const reservation of reservations) {
		if (reservation.status === "cancelled") continue;
		if (isInstant && !isReservationActiveAt(reservation, instant, timezone)) continue;
		if (
			rangeStart &&
			rangeEnd &&
			!doesReservationOverlapRange(reservation, rangeStart, rangeEnd, timezone)
		) {
			continue;
		}
		const list = bySpace.get(reservation.space_id);
		if (list) list.push(reservation);
		else bySpace.set(reservation.space_id, [reservation]);
	}
	return bySpace;
}

/**
 * Compute each space's availability status.
 *
 * A space is `booked` only when every slot is taken for the time being
 * viewed (see `computeSpaceSlotUsage`); a multi-slot space with a slot open
 * stays `available`.
 *
 * Space classification, in priority order: not reservable → booked →
 * server-denied (unavailable) → available.
 */
export function computeSpaceAvailability(
	params: ComputeSpaceAvailabilityParams,
): Map<string, SpaceAvailabilityStatus> {
	const { spaces, viewerAccess } = params;
	const usage = computeSpaceSlotUsage(params);

	const availability = new Map<string, SpaceAvailabilityStatus>();
	for (const space of spaces) {
		if (!space.is_reservable) {
			availability.set(space._id, "not_reservable");
		} else if (usage.get(space._id)?.open === 0) {
			availability.set(space._id, "booked");
		} else if (viewerAccess?.[space._id]?.allowed === false) {
			// Server-computed verdict — the same evaluateSpaceAccess the booking
			// API uses (owner restriction, space + group assignments, overrides).
			availability.set(space._id, "unavailable");
		} else {
			availability.set(space._id, "available");
		}
	}

	return availability;
}

/**
 * Map an availability status onto the three-way portrait status.
 * `not_reservable` and `unavailable` both read as "unavailable" to the
 * portrait state machine — the difference is carried by `restricted`.
 */
export function availabilityToPortraitStatus(
	status: SpaceAvailabilityStatus | undefined,
): "available" | "busy" | "unavailable" {
	switch (status) {
		case "available":
			return "available";
		case "booked":
			return "busy";
		case "unavailable":
		case "not_reservable":
			return "unavailable";
		default:
			return "available";
	}
}
