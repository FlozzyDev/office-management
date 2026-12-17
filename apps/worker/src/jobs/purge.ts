import { notificationRepository } from "../repos/notifications";
import { purgeRepository } from "../repos/purge";
import { registerCronTask } from "./cron";

const DAY_MS = 24 * 60 * 60 * 1000;
const DAILY = 24 * 60;
export const NOTIFICATION_RETENTION_DAYS = 90;

registerCronTask({
	name: "notifications.purge",
	everyMinutes: DAILY,
	async run(_env, db, now) {
		await notificationRepository.deleteOlderThan(
			db,
			new Date(now.getTime() - NOTIFICATION_RETENTION_DAYS * DAY_MS),
		);
	},
});

registerCronTask({
	name: "audit.purge",
	everyMinutes: DAILY,
	async run(_env, db, now) {
		const days = await purgeRepository.auditRetentionDays(db);
		await purgeRepository.deleteAuditLogsBefore(db, new Date(now.getTime() - days * DAY_MS));
	},
});

registerCronTask({
	name: "imports.purge",
	everyMinutes: DAILY,
	async run(_env, db, now) {
		await purgeRepository.deleteExpiredImports(db, now);
	},
});
