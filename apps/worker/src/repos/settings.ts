import { eq } from "drizzle-orm";
import type { Db } from "../db";
import { ensureBaseData } from "../db/bootstrap";
import { settings } from "../db/schema";

export type SettingsRow = typeof settings.$inferSelect;

export interface Settings {
	name: string;
	logoUrl: string | null;
	logomarkUrl: string | null;
	theme: Record<string, string> | null;
	timezone: string;
	auditRetentionDays: number;
	setupCompletedAt: Date | null;
}

function toSettings(row: SettingsRow): Settings {
	return {
		name: row.name,
		logoUrl: row.logoUrl,
		logomarkUrl: row.logomarkUrl,
		theme: row.theme,
		timezone: row.timezone,
		auditRetentionDays: row.auditRetentionDays,
		setupCompletedAt: row.setupCompletedAt,
	};
}

export const settingsRepository = {
	async get(db: Db): Promise<Settings> {
		let [row] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
		if (!row) {
			await ensureBaseData(db);
			[row] = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
		}
		return toSettings(row as SettingsRow);
	},

	async update(
		db: Db,
		patch: Partial<Omit<Settings, "setupCompletedAt">> & { setupCompletedAt?: Date },
	): Promise<Settings> {
		const current = await this.get(db);
		if (Object.keys(patch).length === 0) return current;
		const [row] = await db.update(settings).set(patch).where(eq(settings.id, 1)).returning();
		return toSettings(row as SettingsRow);
	},

	async timezone(db: Db): Promise<string> {
		return (await this.get(db)).timezone;
	},
};
