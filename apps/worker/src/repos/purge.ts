import { eq, lt } from "drizzle-orm";
import type { Db } from "../db";
import { auditLogs, settings, userImports } from "../db/schema";

export const purgeRepository = {
	async auditRetentionDays(db: Db): Promise<number> {
		const [row] = await db
			.select({ days: settings.auditRetentionDays })
			.from(settings)
			.where(eq(settings.id, 1))
			.limit(1);
		return row?.days ?? 365;
	},

	async deleteAuditLogsBefore(db: Db, cutoff: Date): Promise<void> {
		await db.delete(auditLogs).where(lt(auditLogs.timestamp, cutoff));
	},

	async deleteExpiredImports(db: Db, now: Date): Promise<void> {
		await db.delete(userImports).where(lt(userImports.expiresAt, now));
	},
};
