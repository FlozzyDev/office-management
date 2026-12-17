import type { Reservation } from "@app/core-domain";
import { env } from "cloudflare:workers";
import { SPACE_TYPE_IDS } from "../src/db/bootstrap";
import { notifications, spaces } from "../src/db/schema";
import type { Env } from "../src/env";
import type { Job } from "../src/jobs/queue";
import type { NotifyDeps } from "../src/services/notify";
import { db } from "./helpers";

export const APP_URL = "https://office.example";

/** An env whose queue records what is sent instead of delivering it. */
export function spyEnv(extra: Partial<Env> = {}): { env: Env; jobs: Job[] } {
	const jobs: Job[] = [];
	const JOBS = {
		async send(job: Job) {
			jobs.push(job);
		},
		async sendBatch(batch: { body: Job }[]) {
			jobs.push(...batch.map((m) => m.body));
		},
	} as unknown as Queue;
	return { env: { ...(env as unknown as Env), APP_URL, ...extra, JOBS }, jobs };
}

export const ALL_CHANNELS = {
	RESEND_API_KEY: "re_test",
	EMAIL_FROM: "Office <office@example.com>",
	SLACK_BOT_TOKEN: "xoxb-test",
};

export function deps(extra: Partial<Env> = {}): NotifyDeps & { jobs: Job[] } {
	const spy = spyEnv(extra);
	return { env: spy.env, db, jobs: spy.jobs };
}

export async function seedSpace(floorId: string, label = "D-12") {
	const [space] = await db
		.insert(spaces)
		.values({ placeId: floorId, spaceTypeId: SPACE_TYPE_IDS.desk, orderKey: label, label })
		.returning();
	return space as typeof spaces.$inferSelect;
}

export function booking(
	space: { id: string; placeId: string },
	organizer: { _id: string; email: string },
	overrides: Partial<Reservation> = {},
): Reservation {
	const now = new Date("2026-06-01T00:00:00Z");
	return {
		_id: "aaaaaaaaaaaaaaaaaaaaaaaa",
		ical_uid: "uid-1",
		space_id: space.id,
		space_type_id: SPACE_TYPE_IDS.desk,
		place_id: space.placeId,
		created_by: organizer._id,
		title: "Desk",
		is_all_day: false,
		date: "2026-06-01",
		start_datetime: new Date("2026-06-01T16:00:00Z"),
		end_datetime: new Date("2026-06-01T17:00:00Z"),
		status: "confirmed",
		show_as: "busy",
		visibility: "default",
		organizer: { user_id: organizer._id, email: organizer.email },
		check_in_required: false,
		check_in_status: "not_required",
		source: "app",
		sequence: 0,
		created_at: now,
		updated_at: now,
		...overrides,
	};
}

export async function allNotifications() {
	return db.select().from(notifications);
}

export async function addNotification(
	user: { _id: string; email: string },
	values: Partial<typeof notifications.$inferInsert> = {},
) {
	const [row] = await db
		.insert(notifications)
		.values({
			userId: user._id,
			userEmail: user.email,
			eventType: "reservation_confirmed",
			channel: "in_app",
			status: "sent",
			subject: "Reservation confirmed",
			textPreview: "North - Desk - D-12",
			...values,
		})
		.returning();
	return row as typeof notifications.$inferSelect;
}

/** A JSON response for a mocked `fetch`. */
export function reply(status: number, data: unknown = {}, headers: Record<string, string> = {}) {
	return new Response(JSON.stringify(data), {
		status,
		headers: { "content-type": "application/json", ...headers },
	});
}
