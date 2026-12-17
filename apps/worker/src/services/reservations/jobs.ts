import type { Reservation, WorkingHoursConfig } from "@app/core-domain";
import type { Db } from "../../db";
import type { Env } from "../../env";
import { todayIn } from "../../lib/time";
import { placeRepository } from "../../repos/places";
import { reservationRepository } from "../../repos/reservations";
import { emitCheckInReminder, emitReservationReleased, reminderMinutesFor } from "../notify";
import { pushCancellations } from "./effects";
import { allDayStart } from "./schedule";

/** The longest reminder lead a person can choose, in minutes. */
export const MAX_REMINDER_LEAD = 60;

async function settleAll(work: Promise<unknown>[]): Promise<void> {
	for (const result of await Promise.allSettled(work)) {
		if (result.status === "rejected")
			console.error("reservation job side effect failed", result.reason);
	}
}

/** Releases unclaimed bookings in one statement, then tells their organizers. */
export async function runAutoRelease(env: Env, db: Db, now: Date): Promise<Reservation[]> {
	const released = await reservationRepository.autoRelease(db, now);
	await pushCancellations(env, released);
	await settleAll(released.map((r) => emitReservationReleased({ env, db }, r)));
	return released;
}

/** Ends check-ins of bookings that are over where their floor is. */
export async function runAutoCheckout(db: Db, now: Date): Promise<number> {
	const zones = await reservationRepository.floorTimezones(db);
	const floorsByToday = [...zones].map(([timezone, floorIds]) => ({
		today: todayIn(timezone, now),
		floorIds,
	}));
	return reservationRepository.autoCheckout(db, now, floorsByToday);
}

/**
 * Sends each pending booking one check-in reminder, the number of minutes
 * before its start that the organizer chose. An all-day booking starts when
 * the office opens that day.
 */
export async function runCheckInReminders(env: Env, db: Db, now: Date): Promise<string[]> {
	const candidates = await reservationRepository.reminderCandidates(db, now, MAX_REMINDER_LEAD);
	if (candidates.length === 0) return [];
	const leads = await reminderMinutesFor(
		{ env, db },
		candidates.map((r) => r.organizer.user_id),
	);

	const floors = new Map<string, Promise<{ timezone: string; hours: WorkingHoursConfig }>>();
	const floor = (id: string) => {
		let found = floors.get(id);
		if (!found) {
			found = Promise.all([
				placeRepository.getTimezone(db, id),
				placeRepository.getEffectiveWorkingHours(db, id),
			]).then(([timezone, { config }]) => ({ timezone, hours: config }));
			floors.set(id, found);
		}
		return found;
	};

	const due: Reservation[] = [];
	for (const r of candidates) {
		let start = r.start_datetime;
		if (r.is_all_day || !start) {
			const { timezone, hours } = await floor(r.place_id);
			start = allDayStart(hours, timezone, r.date);
		}
		const lead = (leads.get(r.organizer.user_id) ?? 15) * 60_000;
		if (start.getTime() > now.getTime() && start.getTime() - lead <= now.getTime()) due.push(r);
	}

	const claimed = new Set(
		await reservationRepository.markReminded(
			db,
			due.map((r) => r._id),
			now,
		),
	);
	const sent = due.filter((r) => claimed.has(r._id));
	await settleAll(sent.map((r) => emitCheckInReminder({ env, db }, r, { now })));
	return sent.map((r) => r._id);
}
