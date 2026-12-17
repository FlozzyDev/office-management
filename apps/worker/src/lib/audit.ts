import type { Context } from "hono";
import type { AppEnv } from "../app";
import type { Db } from "../db";
import { auditLogs } from "../db/schema";

export interface AuditChange {
	field: string;
	from: unknown;
	to: unknown;
}

export interface AuditEntry {
	action: string;
	category: string;
	resource: { type: string; id?: string; name?: string | null };
	changes?: AuditChange[];
	reason?: string;
	actor?: { userId?: string; email?: string; name?: string | null; type: "user" | "system" };
}

export function auditRow(entry: AuditEntry): typeof auditLogs.$inferInsert {
	return {
		timestamp: new Date(),
		actorType: entry.actor?.type ?? "system",
		actorUserId: entry.actor?.userId,
		actorEmail: entry.actor?.email,
		actorName: entry.actor?.name ?? undefined,
		action: entry.action,
		category: entry.category,
		resourceType: entry.resource.type,
		resourceId: entry.resource.id,
		resourceName: entry.resource.name ?? undefined,
		changes: entry.changes?.length ? entry.changes : undefined,
		reason: entry.reason,
	};
}

export async function writeAudit(db: Db, entry: AuditEntry): Promise<void> {
	await db.insert(auditLogs).values(auditRow(entry));
}

/**
 * Records an admin action by the current user. The write is awaited: on
 * Workers a floating promise is dropped when the response is sent.
 */
export async function audit(c: Context<AppEnv>, entry: Omit<AuditEntry, "actor">): Promise<void> {
	const { user } = c.get("actor");
	await writeAudit(c.get("db"), {
		...entry,
		actor: { userId: user.id, email: user.email, name: user.name, type: "user" },
	});
}

export function buildChanges<T extends Record<string, unknown>>(
	before: T,
	after: T,
	fields: (keyof T & string)[],
): AuditChange[] {
	const changes: AuditChange[] = [];
	for (const field of fields) {
		if (JSON.stringify(before[field]) !== JSON.stringify(after[field])) {
			changes.push({ field, from: before[field], to: after[field] });
		}
	}
	return changes;
}
