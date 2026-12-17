import { and, asc, eq, isNull, lt, ne } from "drizzle-orm";
import type { Db } from "../db";
import { newId } from "../db/ids";
import {
	auditLogs,
	places,
	roles,
	userDepartments,
	userGroupMembers,
	userGroups,
	userImports,
	users,
} from "../db/schema";
import { chunk, inList, rowsPerInsert } from "../lib/sql";

export type ImportRow = typeof userImports.$inferSelect;
type UserRow = typeof users.$inferSelect;
type UserInsert = typeof users.$inferInsert;
type Statement = Parameters<Db["batch"]>[0][number];

/** Statements per `db.batch()` call. Each batch is one transaction. */
export const BATCH_STATEMENTS = 100;
const MAX_PARAMS = 90;
// status, onboarding_completed, created_at and updated_at are bound on every
// inserted user row even when the caller leaves them out.
const FIXED_USER_PARAMS = 4;

export interface ImportContext {
	roles: (typeof roles.$inferSelect)[];
	departments: { id: string; name: string }[];
	groups: { id: string; name: string }[];
	places: {
		id: string;
		name: string;
		type: "Site" | "Building" | "Floor";
		parentId: string | null;
		isHidden: boolean;
		isAvailable: boolean;
	}[];
	/** Users whose email is in the file, deleted ones included. */
	existing: UserRow[];
	/** Group ids of those users. */
	memberships: Map<string, string[]>;
	/** Every user that is not deleted: enough to resolve managers. */
	directory: { id: string; email: string; managerId: string | null }[];
}

export interface ImportWrites {
	departments: { id: string; name: string }[];
	groups: { id: string; name: string }[];
	creates: (UserInsert & { id: string })[];
	updates: { id: string; set: Partial<UserInsert> }[];
	/** Users whose memberships are removed before the new ones are added. */
	clearGroupsFor: string[];
	memberships: { userId: string; groupId: string }[];
	managers: { userId: string; managerId: string | null }[];
}

function packUsers(rows: (UserInsert & { id: string })[]): (UserInsert & { id: string })[][] {
	const out: (UserInsert & { id: string })[][] = [];
	let current: (UserInsert & { id: string })[] = [];
	let used = 0;
	for (const row of rows) {
		const params = FIXED_USER_PARAMS + Object.values(row).filter((v) => v !== undefined).length;
		if (current.length > 0 && used + params > MAX_PARAMS) {
			out.push(current);
			current = [];
			used = 0;
		}
		current.push(row);
		used += params;
	}
	if (current.length > 0) out.push(current);
	return out;
}

export const userImportRepository = {
	async loadContext(db: Db, emails: string[]): Promise<ImportContext> {
		const [roleRows, departments, groups, placeRows, existing, directory] = await Promise.all([
			db.select().from(roles),
			db
				.select({ id: userDepartments.id, name: userDepartments.name })
				.from(userDepartments)
				.orderBy(asc(userDepartments.createdAt)),
			db.select({ id: userGroups.id, name: userGroups.name }).from(userGroups),
			db
				.select({
					id: places.id,
					name: places.name,
					type: places.type,
					parentId: places.parentId,
					isHidden: places.isHidden,
					isAvailable: places.isAvailable,
				})
				.from(places)
				.where(and(isNull(places.deletedAt), ne(places.type, "Floor")))
				.orderBy(asc(places.orderKey)),
			db.select().from(users).where(inList(users.email, emails)),
			db
				.select({ id: users.id, email: users.email, managerId: users.managerId })
				.from(users)
				.where(ne(users.status, "deleted")),
		]);
		const members = await db
			.select({ userId: userGroupMembers.userId, groupId: userGroupMembers.groupId })
			.from(userGroupMembers)
			.where(
				inList(
					userGroupMembers.userId,
					existing.map((u) => u.id),
				),
			);
		const memberships = new Map<string, string[]>();
		for (const m of members) {
			const list = memberships.get(m.userId);
			if (list) list.push(m.groupId);
			else memberships.set(m.userId, [m.groupId]);
		}
		return {
			roles: roleRows,
			departments,
			groups,
			places: placeRows,
			existing,
			memberships,
			directory,
		};
	},

	/** Stores a preview and drops the ones that have expired. */
	async createPreview(
		db: Db,
		data: Pick<
			typeof userImports.$inferInsert,
			"createdBy" | "fileHash" | "options" | "rows" | "summary" | "expiresAt"
		>,
	): Promise<string> {
		const id = newId();
		await db.batch([
			db.delete(userImports).where(lt(userImports.expiresAt, new Date())),
			db.insert(userImports).values({ ...data, id }),
		]);
		return id;
	},

	async getById(db: Db, id: string): Promise<ImportRow | null> {
		const [row] = await db.select().from(userImports).where(eq(userImports.id, id)).limit(1);
		return row ?? null;
	},

	/**
	 * Writes an import in batches. Each batch is atomic; the import as a whole
	 * is not, so the order matters: departments and groups, then users, then
	 * memberships, then managers.
	 */
	async applyWrites(
		db: Db,
		writes: ImportWrites,
	): Promise<{ statements: number; batches: number }> {
		const statements: Statement[] = [];
		for (const part of chunk(writes.departments, rowsPerInsert(8))) {
			statements.push(
				db
					.insert(userDepartments)
					.values(
						part.map((d) => ({ id: d.id, name: d.name, path: d.name, syncSource: "manual" })),
					),
			);
		}
		for (const part of chunk(writes.groups, rowsPerInsert(6))) {
			statements.push(db.insert(userGroups).values(part.map((g) => ({ id: g.id, name: g.name }))));
		}
		for (const part of packUsers(writes.creates)) {
			statements.push(db.insert(users).values(part));
		}
		for (const update of writes.updates) {
			statements.push(db.update(users).set(update.set).where(eq(users.id, update.id)));
		}
		for (const part of chunk(writes.clearGroupsFor, 500)) {
			statements.push(db.delete(userGroupMembers).where(inList(userGroupMembers.userId, part)));
		}
		for (const part of chunk(writes.memberships, rowsPerInsert(2))) {
			statements.push(db.insert(userGroupMembers).values(part).onConflictDoNothing());
		}
		const byManager = new Map<string | null, string[]>();
		for (const m of writes.managers) {
			const list = byManager.get(m.managerId);
			if (list) list.push(m.userId);
			else byManager.set(m.managerId, [m.userId]);
		}
		for (const [managerId, userIds] of byManager) {
			statements.push(db.update(users).set({ managerId }).where(inList(users.id, userIds)));
		}

		const batches = chunk(statements, BATCH_STATEMENTS);
		for (const batch of batches) await db.batch(batch as [Statement, ...Statement[]]);
		return { statements: statements.length, batches: batches.length };
	},

	/** Marks the import applied and records it in the audit log, together. */
	async markApplied(
		db: Db,
		id: string,
		summary: unknown,
		auditEntry: typeof auditLogs.$inferInsert,
	): Promise<void> {
		await db.batch([
			db
				.update(userImports)
				.set({ status: "applied", summary, rows: [] })
				.where(eq(userImports.id, id)),
			db.insert(auditLogs).values(auditEntry),
		]);
	},
};
