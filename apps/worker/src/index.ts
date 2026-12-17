import "./globals";
import "./jobs";
import { app } from "./app";
import type { Env } from "./env";
import { runDueTasks } from "./jobs/cron";
import { type Job, handleQueue } from "./jobs/queue";

export { FloorRoom } from "./do/floor-room";

export default {
	fetch: app.fetch,
	async scheduled(controller, env, _ctx) {
		await runDueTasks(env, new Date(controller.scheduledTime));
	},
	async queue(batch, env, _ctx) {
		await handleQueue(batch as MessageBatch<Job>, env);
	},
} satisfies ExportedHandler<Env>;
