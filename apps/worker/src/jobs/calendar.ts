import { calendarConfigured } from "../calendar/bot";
import { pullCalendar } from "../calendar/pull";
import { pushReservation } from "../calendar/push";
import type { Env } from "../env";
import { calendarSyncRepository } from "../repos/calendar-sync";
import { CALENDAR_PUSH_JOB } from "../services/reservations/effects";
import type { Db } from "../db";
import { registerCronTask } from "./cron";
import { MAX_ATTEMPTS } from "./notification-deliver";
import { type Job, enqueueAll, registerJobHandler } from "./queue";

export const CALENDAR_PULL_JOB = "calendar.pull";

type PushJob = Job & { type: typeof CALENDAR_PUSH_JOB; reservationId: string };
type PullJob = Job & { type: typeof CALENDAR_PULL_JOB; spaceId: string };

export async function queuePulls(env: Env, spaceIds: string[]): Promise<void> {
	await enqueueAll(
		env,
		spaceIds.map((spaceId) => ({ type: CALENDAR_PULL_JOB, spaceId })),
	);
}

export async function pollCalendars(env: Env, db: Db): Promise<string[]> {
	if (!calendarConfigured(env)) return [];
	const ids = await calendarSyncRepository.linkedSpaceIds(db);
	await queuePulls(env, ids);
	return ids;
}

registerJobHandler<PushJob>(CALENDAR_PUSH_JOB, (env, job, { attempts }) =>
	pushReservation(env, job.reservationId, { lastAttempt: attempts >= MAX_ATTEMPTS }),
);

registerJobHandler<PullJob>(CALENDAR_PULL_JOB, async (env, job) => {
	await pullCalendar(env, job.spaceId);
});

registerCronTask({
	name: "calendar.poll",
	everyMinutes: 5,
	async run(env, db) {
		await pollCalendars(env, db);
	},
});
