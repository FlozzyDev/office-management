import type { Reservation } from "@/lib/api";

export interface TimelineSlot {
	type: "reservation" | "available";
	startMin: number;
	endMin: number;
	/** The booking holding the stretch; the first of them on a multi-slot space */
	reservation?: Reservation;
	/** Set when several bookings together fill a multi-slot space */
	holders?: Reservation[];
}

/**
 * The day between workStartMin and workEndMin as alternating taken and
 * available stretches.
 *
 * A stretch is taken while every one of the space's `capacity` slots is
 * booked, or while `currentUserId` holds a booking (one person cannot hold
 * two at once). Everything else is available, also when some slots are in use.
 */
export function buildTimelineSlots(
	reservations: Reservation[],
	workStartMin: number,
	workEndMin: number,
	capacity = 1,
	currentUserId?: string,
): TimelineSlot[] {
	const bookings: { startMin: number; endMin: number; reservation: Reservation }[] = [];

	for (const r of reservations) {
		if (r.status === "cancelled") continue;

		if (r.is_all_day) {
			bookings.push({ startMin: workStartMin, endMin: workEndMin, reservation: r });
		} else if (r.start_datetime && r.end_datetime) {
			const start = new Date(r.start_datetime);
			const end = new Date(r.end_datetime);
			const startMin = Math.max(start.getHours() * 60 + start.getMinutes(), workStartMin);
			const endMin = Math.min(end.getHours() * 60 + end.getMinutes(), workEndMin);
			if (startMin < endMin) bookings.push({ startMin, endMin, reservation: r });
		}
	}

	bookings.sort((a, b) => a.startMin - b.startMin);

	const edges = [
		...new Set([workStartMin, workEndMin, ...bookings.flatMap((b) => [b.startMin, b.endMin])]),
	].sort((a, b) => a - b);

	const slots: TimelineSlot[] = [];
	let lastKey = "";

	for (let i = 0; i < edges.length - 1; i++) {
		const startMin = edges[i];
		const endMin = edges[i + 1];
		const active = bookings
			.filter((b) => b.startMin <= startMin && b.endMin >= endMin)
			.map((b) => b.reservation);
		const own = active.find((r) => r.organizer.user_id === currentUserId);
		const taken = active.length >= capacity || (currentUserId !== undefined && own !== undefined);
		const holders = own ? [own] : active.slice(0, capacity);
		const key = taken ? holders.map((r) => r._id).join(",") : "available";

		const previous = slots[slots.length - 1];
		if (previous && key === lastKey) {
			previous.endMin = endMin;
			continue;
		}
		lastKey = key;
		slots.push(
			taken
				? {
						type: "reservation",
						startMin,
						endMin,
						reservation: holders[0],
						...(holders.length > 1 && { holders }),
					}
				: { type: "available", startMin, endMin },
		);
	}

	return slots;
}

/** Title of a taken stretch: the booking's own, or "Fully booked" when several hold it. */
export function slotTitle(slot: TimelineSlot): string {
	if (slot.holders) return `Fully booked (${slot.holders.length} bookings)`;
	return slot.reservation?.title || "Reservation";
}

/** Format minutes since midnight to readable time, e.g. "2:30 PM" */
export function formatMinutes(minutes: number): string {
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	const period = h >= 12 ? "PM" : "AM";
	const displayH = h === 0 ? 12 : h > 12 ? h - 12 : h;
	return m === 0 ? `${displayH} ${period}` : `${displayH}:${String(m).padStart(2, "0")} ${period}`;
}

/** Format duration between two minute values, e.g. "1h 30m" */
export function formatDuration(startMin: number, endMin: number): string {
	const diff = endMin - startMin;
	if (diff >= 60) {
		const h = Math.floor(diff / 60);
		const m = diff % 60;
		return m > 0 ? `${h}h ${m}m` : `${h}h`;
	}
	return `${diff}m`;
}

/** Snap a minute value to the nearest interval (default 15 min) */
export function snapToInterval(minutes: number, interval = 15): number {
	return Math.round(minutes / interval) * interval;
}

/** Find the available gap containing the given minute, or null if within a reservation */
export function getAvailableGap(
	slots: TimelineSlot[],
	tapMinute: number,
): { startMin: number; endMin: number } | null {
	for (const slot of slots) {
		if (slot.type === "available" && tapMinute >= slot.startMin && tapMinute < slot.endMin) {
			return { startMin: slot.startMin, endMin: slot.endMin };
		}
	}
	return null;
}

/**
 * Occupancy snapshot for "who has this space right now / next".
 * `current` = the reservation slot containing `nowMin`; `next` = the first
 * reservation slot starting after `nowMin` (independent of `current`).
 */
export function getOccupancyNow(
	slots: TimelineSlot[],
	nowMin: number,
): { current?: TimelineSlot; next?: TimelineSlot } {
	let current: TimelineSlot | undefined;
	let next: TimelineSlot | undefined;

	for (const slot of slots) {
		if (slot.type !== "reservation") continue;
		if (nowMin >= slot.startMin && nowMin < slot.endMin) {
			current = slot;
		} else if (slot.startMin > nowMin && !next) {
			next = slot;
		}
	}

	return { current, next };
}

/** Convert minutes since midnight to "HH:mm" format for parseDateTimeInTimezone */
export function minutesToTimeStr(minutes: number): string {
	const h = Math.floor(minutes / 60);
	const m = minutes % 60;
	return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}
