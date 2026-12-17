import type { Env } from "../env";

export interface Job {
	type: string;
	[key: string]: unknown;
}

type Handler<J extends Job = Job> = (
	env: Env,
	job: J,
	delivery: { attempts: number },
) => Promise<void>;

const handlers = new Map<string, Handler>();

export function registerJobHandler<J extends Job>(type: J["type"], handler: Handler<J>): void {
	handlers.set(type, handler as Handler);
}

export async function enqueue(env: Env, job: Job, opts?: { delaySeconds?: number }): Promise<void> {
	await env.JOBS.send(job, opts);
}

export async function enqueueAll(env: Env, jobs: Job[]): Promise<void> {
	for (let i = 0; i < jobs.length; i += 100) {
		await env.JOBS.sendBatch(jobs.slice(i, i + 100).map((body) => ({ body })));
	}
}

// Each message is acked or retried on its own, so one bad message does not
// resend the rest of the batch.
export async function handleQueue(batch: MessageBatch<Job>, env: Env): Promise<void> {
	for (const message of batch.messages) {
		const handler = handlers.get(message.body?.type);
		if (!handler) {
			console.error("no handler for job", message.body?.type);
			message.ack();
			continue;
		}
		try {
			await handler(env, message.body, { attempts: message.attempts });
			message.ack();
		} catch (err) {
			console.error(`job ${message.body.type} failed (attempt ${message.attempts})`, err);
			message.retry({ delaySeconds: Math.min(60 * 2 ** (message.attempts - 1), 900) });
		}
	}
}
