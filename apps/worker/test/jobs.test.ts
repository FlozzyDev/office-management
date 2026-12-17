import { createExecutionContext, createMessageBatch, getQueueResult } from "cloudflare:test";
import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { type CronTask, lastRun, runDueTasks } from "../src/jobs/cron";
import { type Job, handleQueue, registerJobHandler } from "../src/jobs/queue";
import { db } from "./helpers";

function task(name: string, everyMinutes: number, log: string[], fail = false): CronTask {
	return {
		name,
		everyMinutes,
		async run() {
			log.push(name);
			if (fail) throw new Error("boom");
		},
	};
}

describe("cron dispatcher", () => {
	it("runs each task when its interval has passed", async () => {
		const log: string[] = [];
		const tasks = [task("five", 5, log), task("hourly", 60, log)];
		const t0 = new Date("2026-06-01T12:00:00Z");
		expect(await runDueTasks(env, t0, tasks)).toEqual(["five", "hourly"]);
		expect(await runDueTasks(env, new Date(t0.getTime() + 5 * 60_000), tasks)).toEqual(["five"]);
		expect(await runDueTasks(env, new Date(t0.getTime() + 7 * 60_000), tasks)).toEqual([]);
		expect(await runDueTasks(env, new Date(t0.getTime() + 60 * 60_000), tasks)).toEqual([
			"five",
			"hourly",
		]);
		expect(log).toEqual(["five", "hourly", "five", "five", "hourly"]);
	});

	it("records a failure and still runs the other tasks", async () => {
		const log: string[] = [];
		const now = new Date("2026-06-01T12:00:00Z");
		await runDueTasks(env, now, [task("bad", 5, log, true), task("good", 5, log)]);
		expect(log).toEqual(["bad", "good"]);
		expect((await lastRun(db, "bad"))?.lastError).toBe("boom");
		expect((await lastRun(db, "good"))?.lastError).toBeNull();
	});
});

describe("queue consumer", () => {
	it("acks handled jobs and retries failed ones one by one", async () => {
		const seen: unknown[] = [];
		registerJobHandler<Job & { type: "test.ok" }>("test.ok", async (_env, job) => {
			seen.push(job.n);
		});
		registerJobHandler("test.fail", async () => {
			throw new Error("nope");
		});
		const batch = createMessageBatch<Job>("office-jobs", [
			{ id: "1", timestamp: new Date(), attempts: 1, body: { type: "test.ok", n: 1 } },
			{ id: "2", timestamp: new Date(), attempts: 1, body: { type: "test.fail" } },
			{ id: "3", timestamp: new Date(), attempts: 1, body: { type: "unknown" } },
		]);
		const ctx = createExecutionContext();
		await handleQueue(batch, env);
		const result = await getQueueResult(batch, ctx);
		expect(seen).toEqual([1]);
		expect(result.explicitAcks.sort()).toEqual(["1", "3"]);
		expect(result.retryMessages.map((m) => m.msgId)).toEqual(["2"]);
	});
});
