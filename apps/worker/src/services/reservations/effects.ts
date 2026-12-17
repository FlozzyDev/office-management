import type { Reservation, Space } from "@app/core-domain";
import type { Db } from "../../db";
import type { Env } from "../../env";
import { enqueueAll } from "../../jobs/queue";
import type { NotifyDeps } from "../notify";

/**
 * What a booking action needs besides its input. `defer` takes work that
 * must finish but need not hold up the response (notifications).
 */
export interface Deps {
	db: Db;
	env: Env;
	defer: (work: Promise<unknown>) => void;
}

export type CalendarAction = "create" | "update" | "delete";

export const CALENDAR_PUSH_JOB = "calendar.push";

export function isCalendarLinked(space: Pick<Space, "google_calendar_sync"> | null): boolean {
	const sync = space?.google_calendar_sync;
	return Boolean(sync?.enabled && sync.calendarId);
}

export async function pushToCalendar(
	env: Env,
	reservationIds: string[],
	action: CalendarAction,
): Promise<void> {
	if (reservationIds.length === 0) return;
	await enqueueAll(
		env,
		reservationIds.map((reservationId) => ({ type: CALENDAR_PUSH_JOB, reservationId, action })),
	);
}

/** Cancellations of bookings on linked spaces come back with sync status "pending". */
export async function pushCancellations(env: Env, cancelled: Reservation[]): Promise<void> {
	await pushToCalendar(
		env,
		cancelled.filter((r) => r.sync_status === "pending").map((r) => r._id),
		"delete",
	);
}

export function notifyDeps(deps: Deps): NotifyDeps {
	return { db: deps.db, env: deps.env };
}

/** Runs a notification without letting its failure undo the booking action. */
export function notifyLater(deps: Deps, work: (n: NotifyDeps) => Promise<void>): void {
	deps.defer(
		work(notifyDeps(deps)).catch((err) => {
			console.error("reservation notification failed", err);
		}),
	);
}
