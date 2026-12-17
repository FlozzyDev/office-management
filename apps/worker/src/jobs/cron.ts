import { eq } from "drizzle-orm";
import { type Db, createDb } from "../db";
import { jobRuns } from "../db/schema";
import type { Env } from "../env";

export interface CronTask {
	name: string;
	everyMinutes: number;
	run(env: Env, db: Db, now: Date): Promise<void>;
}

const tasks: CronTask[] = [];

export function registerCronTask(task: CronTask): void {
	if (!tasks.some((t) => t.name === task.name)) tasks.push(task);
}

export function cronTasks(): readonly CronTask[] {
	return tasks;
}

// The Worker has one cron trigger. Each tick runs the tasks that are due and
// records when they ran, so tasks can have different intervals.
export async function runDueTasks(
	env: Env,
	now: Date = new Date(),
	list: readonly CronTask[] = tasks,
): Promise<string[]> {
	const db = createDb(env.DB);
	const runs = await db.select().from(jobRuns);
	const lastRun = new Map(runs.map((r) => [r.name, r.lastRunAt.getTime()]));
	const ran: string[] = [];
	for (const task of list) {
		const last = lastRun.get(task.name);
		// 30 s of slack so a tick that fires slightly early still counts.
		if (last !== undefined && now.getTime() - last < task.everyMinutes * 60_000 - 30_000) continue;
		let error: string | null = null;
		try {
			await task.run(env, db, now);
		} catch (err) {
			error = err instanceof Error ? err.message : String(err);
			console.error(`cron task ${task.name} failed`, err);
		}
		await db
			.insert(jobRuns)
			.values({ name: task.name, lastRunAt: now, lastError: error })
			.onConflictDoUpdate({ target: jobRuns.name, set: { lastRunAt: now, lastError: error } });
		ran.push(task.name);
	}
	return ran;
}

export async function lastRun(db: Db, name: string) {
	const [row] = await db.select().from(jobRuns).where(eq(jobRuns.name, name)).limit(1);
	return row ?? null;
}
