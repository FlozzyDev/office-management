import { type TimeInterval, openSlots, peakConcurrency } from "@app/core-domain";
import { and, between, eq, ne } from "drizzle-orm";
import type { Db } from "../../db";
import { reservations, spaces } from "../../db/schema";

export interface BookingWindow {
	date: string;
	isAllDay: boolean;
	startDatetime?: Date;
	endDatetime?: Date;
}

export interface SpaceCapacityRequest {
	windows: BookingWindow[];
	/** Refuse when this person already holds the space in a window. */
	organizerUserId?: string;
	/** A reservation to leave out of the count (the one being edited). */
	excludeReservationId?: string;
}

export interface SpaceBooking {
	reservation_id: string;
	title: string;
	organizer: { user_id: string; email: string; display_name?: string };
	date: string;
	is_all_day: boolean;
	start_datetime?: Date;
	end_datetime?: Date;
}

export interface WindowCapacity {
	window: BookingWindow;
	used: number;
	open: number;
	full: boolean;
	heldByOrganizer: boolean;
	organizerBooking?: SpaceBooking;
	bookings: SpaceBooking[];
}

export interface SpaceCapacity {
	slots: number;
	full: boolean;
	heldByOrganizer: boolean;
	available: boolean;
	windows: WindowCapacity[];
	blocked: WindowCapacity[];
}

const WHOLE_DAY: TimeInterval = { start: Number.NEGATIVE_INFINITY, end: Number.POSITIVE_INFINITY };

function windowInterval(window: BookingWindow): TimeInterval {
	if (window.isAllDay || !window.startDatetime || !window.endDatetime) return WHOLE_DAY;
	return { start: window.startDatetime.getTime(), end: window.endDatetime.getTime() };
}

function bookingInterval(booking: SpaceBooking): TimeInterval | null {
	if (booking.is_all_day) return WHOLE_DAY;
	if (!booking.start_datetime || !booking.end_datetime) return null;
	return { start: booking.start_datetime.getTime(), end: booking.end_datetime.getTime() };
}

export async function getSpaceBookings(
	db: Db,
	spaceId: string,
	fromDate: string,
	toDate: string,
	excludeReservationId?: string,
): Promise<SpaceBooking[]> {
	const rows = await db
		.select({
			id: reservations.id,
			title: reservations.title,
			organizerUserId: reservations.organizerUserId,
			organizerEmail: reservations.organizerEmail,
			organizerDisplayName: reservations.organizerDisplayName,
			date: reservations.date,
			isAllDay: reservations.isAllDay,
			startDatetime: reservations.startDatetime,
			endDatetime: reservations.endDatetime,
		})
		.from(reservations)
		.where(
			and(
				eq(reservations.spaceId, spaceId),
				ne(reservations.status, "cancelled"),
				between(reservations.date, fromDate, toDate),
			),
		);
	return rows
		.filter((r) => r.id !== excludeReservationId)
		.map((r) => ({
			reservation_id: r.id,
			title: r.title,
			organizer: {
				user_id: r.organizerUserId,
				email: r.organizerEmail,
				display_name: r.organizerDisplayName ?? undefined,
			},
			date: r.date,
			is_all_day: r.isAllDay,
			start_datetime: r.startDatetime ?? undefined,
			end_datetime: r.endDatetime ?? undefined,
		}));
}

// A window is compared only with bookings on the same calendar date, so an
// all-day booking never depends on where UTC midnight falls.
export function measureWindow(
	window: BookingWindow,
	bookings: SpaceBooking[],
	slots: number,
	organizerUserId: string | undefined,
): WindowCapacity {
	const range = windowInterval(window);
	const overlapping: SpaceBooking[] = [];
	const intervals: TimeInterval[] = [];
	for (const booking of bookings) {
		if (booking.date !== window.date) continue;
		const interval = bookingInterval(booking) ?? (range === WHOLE_DAY ? WHOLE_DAY : null);
		if (!interval) continue;
		if (interval.start < range.end && interval.end > range.start) {
			overlapping.push(booking);
			intervals.push(interval);
		}
	}
	const used = peakConcurrency(intervals, range);
	const organizerBooking = organizerUserId
		? overlapping.find((b) => b.organizer.user_id === organizerUserId)
		: undefined;
	return {
		window,
		used,
		open: openSlots(slots, used),
		full: used >= slots,
		heldByOrganizer: Boolean(organizerBooking),
		organizerBooking,
		bookings: overlapping,
	};
}

export async function checkSpaceCapacity(
	db: Db,
	spaceId: string,
	request: SpaceCapacityRequest,
): Promise<SpaceCapacity> {
	const [space] = await db
		.select({ slots: spaces.slots })
		.from(spaces)
		.where(eq(spaces.id, spaceId))
		.limit(1);
	const slots = Math.max(1, space?.slots ?? 1);
	const { windows } = request;
	if (windows.length === 0) {
		return {
			slots,
			full: false,
			heldByOrganizer: false,
			available: true,
			windows: [],
			blocked: [],
		};
	}
	let fromDate = (windows[0] as BookingWindow).date;
	let toDate = fromDate;
	for (const w of windows) {
		if (w.date < fromDate) fromDate = w.date;
		if (w.date > toDate) toDate = w.date;
	}
	const bookings = await getSpaceBookings(
		db,
		spaceId,
		fromDate,
		toDate,
		request.excludeReservationId,
	);
	const measured = windows.map((w) => measureWindow(w, bookings, slots, request.organizerUserId));
	const blocked = measured.filter((w) => w.full || w.heldByOrganizer);
	return {
		slots,
		full: measured.some((w) => w.full),
		heldByOrganizer: measured.some((w) => w.heldByOrganizer),
		available: blocked.length === 0,
		windows: measured,
		blocked,
	};
}
