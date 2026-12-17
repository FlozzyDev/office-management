import type { BookResult } from "../../do/floor-room";
import { formatDate, formatTime, todayIn } from "../../lib/time";
import type { SpaceBooking, SpaceCapacity } from "../../repos/reservations/capacity";
import { ReservationError, fail } from "./errors";
import { refuseNotAllowed, refuseOverAllowance } from "./validation";

function timeRange(booking: SpaceBooking, timezone: string): string {
	if (booking.is_all_day) return `all day on ${formatDate(booking.date)}`;
	if (!booking.start_datetime || !booking.end_datetime) return "the requested time";
	const day = formatDate(todayIn(timezone, booking.start_datetime));
	return `${formatTime(booking.start_datetime, timezone)} - ${formatTime(booking.end_datetime, timezone)} on ${day}`;
}

function bookingDetails(booking: SpaceBooking, spaceName: string) {
	return {
		conflicting_reservation_id: booking.reservation_id,
		conflicting_title: booking.title || "Untitled reservation",
		conflicting_organizer_name: booking.organizer.display_name,
		conflicting_organizer_email: booking.organizer.email,
		conflicting_start: booking.start_datetime?.toISOString() ?? booking.date,
		conflicting_end: booking.end_datetime?.toISOString() ?? booking.date,
		space_name: spaceName,
	};
}

export function blockedDates(capacity: SpaceCapacity): string[] {
	return [...new Set(capacity.blocked.map((b) => b.window.date))];
}

/** Why a space refused one booking, naming what is in the way. */
export function capacityError(
	capacity: SpaceCapacity,
	spaceName: string,
	timezone: string,
): ReservationError {
	const blocked = capacity.blocked[0];
	const plain = new ReservationError(
		"CONFLICT",
		`'${spaceName}' is already booked at the requested time`,
		{ space_name: spaceName },
	);
	if (!blocked) return plain;
	const slots = { slots: capacity.slots, slots_used: blocked.used };
	if (blocked.full && capacity.slots > 1) {
		return new ReservationError(
			"CONFLICT",
			`'${spaceName}' is fully booked for that time (${blocked.used} of ${capacity.slots} slots taken)`,
			{ space_name: spaceName, ...slots },
		);
	}
	if (!blocked.full && blocked.organizerBooking) {
		const own = blocked.organizerBooking;
		const name = own.organizer.display_name || own.organizer.email;
		return new ReservationError(
			"CONFLICT",
			`${name} already has '${spaceName}' booked for that time: "${own.title || "Untitled reservation"}" (${timeRange(own, timezone)})`,
			{ ...bookingDetails(own, spaceName), ...slots },
		);
	}
	const inTheWay = blocked.bookings[0];
	if (!inTheWay) return plain;
	const name = inTheWay.organizer.display_name || inTheWay.organizer.email;
	return new ReservationError(
		"CONFLICT",
		`'${spaceName}' is already booked: "${inTheWay.title || "Untitled reservation"}" by ${name} (${timeRange(inTheWay, timezone)})`,
		bookingDetails(inTheWay, spaceName),
	);
}

/** Turns anything but "booked" into the error the client expects. */
export function refuseUnlessBooked(
	result: BookResult,
	ctx: { spaceName: string; timezone: string; spaceTypeName: string; multiDay?: boolean },
): asserts result is Extract<BookResult, { status: "booked" }> {
	switch (result.status) {
		case "booked":
			return;
		case "refused": {
			if (!ctx.multiDay) throw capacityError(result.capacity, ctx.spaceName, ctx.timezone);
			const dates = blockedDates(result.capacity);
			const wording = result.capacity.slots > 1 ? "fully booked" : "already booked";
			fail(
				"CONFLICT",
				result.capacity.slots > 1
					? `The space '${ctx.spaceName}' is ${wording} on ${dates.length} of your selected dates`
					: `The space '${ctx.spaceName}' is not available on ${dates.length} of your selected dates`,
				{ space_name: ctx.spaceName, slots: result.capacity.slots },
				{ conflicting_dates: dates },
			);
			break;
		}
		case "quota_exceeded":
			if (result.limit <= 0) refuseNotAllowed(ctx.spaceTypeName);
			refuseOverAllowance(ctx.spaceTypeName, result.date, result.current, result.limit);
			break;
		case "space_unavailable":
			fail("SPACE_NOT_ACTIVE", `'${ctx.spaceName}' is no longer available for reservations`, {
				space_name: ctx.spaceName,
			});
			break;
		case "reservation_gone":
			fail("CANNOT_EDIT_CANCELLED", "This reservation was cancelled while you were editing it.", {
				field: "status",
				value: "cancelled",
			});
	}
}
