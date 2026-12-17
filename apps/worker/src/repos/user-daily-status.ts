import type { DailyStatusSource, DailyStatusType, UserDailyStatus } from "@app/core-domain";
import { and, asc, eq, gte, lte } from "drizzle-orm";
import type { Db } from "../db";
import { userDailyStatus } from "../db/schema";
import { inList } from "../lib/sql";

type Row = typeof userDailyStatus.$inferSelect;

function toStatus(row: Row): UserDailyStatus {
	return {
		_id: row.id,
		userId: row.userId,
		date: row.date,
		status: row.status as DailyStatusType,
		source: row.source as DailyStatusSource,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

export const userDailyStatusRepository = {
	async getByUserAndDate(db: Db, userId: string, date: string): Promise<UserDailyStatus | null> {
		const [row] = await db
			.select()
			.from(userDailyStatus)
			.where(and(eq(userDailyStatus.userId, userId), eq(userDailyStatus.date, date)))
			.limit(1);
		return row ? toStatus(row) : null;
	},

	async getByUsersAndDateRange(
		db: Db,
		userIds: string[],
		startDate: string,
		endDate: string,
	): Promise<UserDailyStatus[]> {
		if (userIds.length === 0) return [];
		const rows = await db
			.select()
			.from(userDailyStatus)
			.where(
				and(
					inList(userDailyStatus.userId, userIds),
					gte(userDailyStatus.date, startDate),
					lte(userDailyStatus.date, endDate),
				),
			)
			.orderBy(asc(userDailyStatus.date));
		return rows.map(toStatus);
	},

	async getByUserAndDateRange(
		db: Db,
		userId: string,
		startDate: string,
		endDate: string,
	): Promise<UserDailyStatus[]> {
		return this.getByUsersAndDateRange(db, [userId], startDate, endDate);
	},

	async upsert(
		db: Db,
		userId: string,
		date: string,
		status: DailyStatusType,
		source: DailyStatusSource,
	): Promise<UserDailyStatus> {
		const [row] = await db
			.insert(userDailyStatus)
			.values({ userId, date, status, source })
			.onConflictDoUpdate({
				target: [userDailyStatus.userId, userDailyStatus.date],
				set: { status, source, updatedAt: new Date() },
			})
			.returning();
		return toStatus(row as Row);
	},

	async delete(db: Db, userId: string, date: string): Promise<boolean> {
		const deleted = await db
			.delete(userDailyStatus)
			.where(and(eq(userDailyStatus.userId, userId), eq(userDailyStatus.date, date)))
			.returning({ id: userDailyStatus.id });
		return deleted.length > 0;
	},
};
