import { and, desc, eq, gte, lt, lte, or } from "drizzle-orm";
import type { Db } from "../db";
import { auditLogs } from "../db/schema";
import type { AuditChange } from "../lib/audit";

type Row = typeof auditLogs.$inferSelect;

export interface AuditLog {
	_id: string;
	timestamp: Date;
	actor: { userId?: string; email?: string; name?: string; type: "user" | "system" };
	action: string;
	category: string;
	resource: { type: string; id?: string; name?: string };
	changes?: AuditChange[];
	context?: { reason: string };
}

function toAuditLog(row: Row): AuditLog {
	return {
		_id: row.id,
		timestamp: row.timestamp,
		actor: {
			userId: row.actorUserId ?? undefined,
			email: row.actorEmail ?? undefined,
			name: row.actorName ?? undefined,
			type: row.actorType,
		},
		action: row.action,
		category: row.category,
		resource: {
			type: row.resourceType,
			id: row.resourceId ?? undefined,
			name: row.resourceName ?? undefined,
		},
		changes: (row.changes as AuditChange[] | null) ?? undefined,
		context: row.reason ? { reason: row.reason } : undefined,
	};
}

export interface AuditLogFilter {
	category?: string;
	resourceType?: string;
	resourceId?: string;
	action?: string;
	actorUserId?: string;
	from?: Date;
	to?: Date;
	limit?: number;
	/** The last entry of the previous page. */
	after?: { timestamp: number; id: string };
}

export const auditLogRepository = {
	/** Newest first; one more than `limit` is never returned, see `hasMore`. */
	async list(db: Db, filter: AuditLogFilter = {}): Promise<{ logs: AuditLog[]; hasMore: boolean }> {
		const limit = filter.limit ?? 50;
		const after = filter.after ? new Date(filter.after.timestamp) : null;
		const rows = await db
			.select()
			.from(auditLogs)
			.where(
				and(
					filter.category ? eq(auditLogs.category, filter.category) : undefined,
					filter.resourceType ? eq(auditLogs.resourceType, filter.resourceType) : undefined,
					filter.resourceId ? eq(auditLogs.resourceId, filter.resourceId) : undefined,
					filter.action ? eq(auditLogs.action, filter.action) : undefined,
					filter.actorUserId ? eq(auditLogs.actorUserId, filter.actorUserId) : undefined,
					filter.from ? gte(auditLogs.timestamp, filter.from) : undefined,
					filter.to ? lte(auditLogs.timestamp, filter.to) : undefined,
					after && filter.after
						? or(
								lt(auditLogs.timestamp, after),
								and(eq(auditLogs.timestamp, after), lt(auditLogs.id, filter.after.id)),
							)
						: undefined,
				),
			)
			.orderBy(desc(auditLogs.timestamp), desc(auditLogs.id))
			.limit(limit + 1);
		return { logs: rows.slice(0, limit).map(toAuditLog), hasMore: rows.length > limit };
	},

	async getByResource(db: Db, resourceType: string, resourceId: string): Promise<AuditLog[]> {
		return (await this.list(db, { resourceType, resourceId, limit: 200 })).logs;
	},

	async getRecent(db: Db, options?: { limit?: number; category?: string }): Promise<AuditLog[]> {
		return (await this.list(db, options)).logs;
	},
};
