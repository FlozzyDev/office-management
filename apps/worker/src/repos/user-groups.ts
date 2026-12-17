import type {
	CreateUserGroupInput,
	UpdateUserGroupInput,
	UserGroup,
	UserGroupSummary,
	UserGroupWithCount,
} from "@app/core-domain";
import { asc, eq, ne, sql } from "drizzle-orm";
import type { Db } from "../db";
import { userGroupMembers, userGroups, users } from "../db/schema";
import { inList } from "../lib/sql";

type Row = typeof userGroups.$inferSelect;

function toGroup(row: Row): UserGroup {
	return {
		_id: row.id,
		name: row.name,
		description: row.description ?? undefined,
		color: row.color ?? undefined,
		source: row.source as UserGroup["source"],
		email: row.email ?? undefined,
		externalId: row.externalId ?? undefined,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

async function memberCounts(db: Db): Promise<Map<string, number>> {
	const rows = await db
		.select({ groupId: userGroupMembers.groupId, n: sql<number>`count(*)` })
		.from(userGroupMembers)
		.innerJoin(users, eq(users.id, userGroupMembers.userId))
		.where(ne(users.status, "deleted"))
		.groupBy(userGroupMembers.groupId);
	return new Map(rows.map((r) => [r.groupId, r.n]));
}

export const userGroupRepository = {
	async getAll(db: Db): Promise<UserGroupWithCount[]> {
		const rows = await db.select().from(userGroups).orderBy(asc(userGroups.name));
		const counts = await memberCounts(db);
		return rows.map((r) => ({ ...toGroup(r), memberCount: counts.get(r.id) ?? 0 }));
	},

	async getAllSummaries(db: Db): Promise<UserGroupSummary[]> {
		return (await this.getAll(db)).map((g) => ({
			_id: g._id,
			name: g.name,
			memberCount: g.memberCount,
		}));
	},

	async getById(db: Db, groupId: string): Promise<UserGroup | null> {
		const [row] = await db.select().from(userGroups).where(eq(userGroups.id, groupId)).limit(1);
		return row ? toGroup(row) : null;
	},

	async getByIds(db: Db, groupIds: string[]): Promise<UserGroup[]> {
		if (groupIds.length === 0) return [];
		return (await db.select().from(userGroups).where(inList(userGroups.id, groupIds))).map(toGroup);
	},

	async getByName(db: Db, name: string): Promise<UserGroup | null> {
		const [row] = await db
			.select()
			.from(userGroups)
			.where(sql`lower(${userGroups.name}) = ${name.trim().toLowerCase()}`)
			.limit(1);
		return row ? toGroup(row) : null;
	},

	async getGroupsForUser(db: Db, userId: string): Promise<UserGroup[]> {
		const rows = await db
			.select({ group: userGroups })
			.from(userGroupMembers)
			.innerJoin(userGroups, eq(userGroups.id, userGroupMembers.groupId))
			.where(eq(userGroupMembers.userId, userId))
			.orderBy(asc(userGroups.name));
		return rows.map((r) => toGroup(r.group));
	},

	async create(db: Db, data: CreateUserGroupInput): Promise<UserGroup> {
		const [row] = await db
			.insert(userGroups)
			.values({
				name: data.name.trim(),
				description: data.description ?? null,
				color: data.color ?? null,
				source: data.source ?? "manual",
			})
			.returning();
		return toGroup(row as Row);
	},

	async update(db: Db, groupId: string, data: UpdateUserGroupInput): Promise<UserGroup | null> {
		const patch: Partial<typeof userGroups.$inferInsert> = {};
		if (data.name !== undefined) patch.name = data.name.trim();
		if (data.description !== undefined) patch.description = data.description;
		if (data.color !== undefined) patch.color = data.color;
		if (Object.keys(patch).length === 0) return this.getById(db, groupId);
		const [row] = await db
			.update(userGroups)
			.set(patch)
			.where(eq(userGroups.id, groupId))
			.returning();
		return row ? toGroup(row) : null;
	},

	/** Memberships go with the group (foreign key cascade). */
	async delete(db: Db, groupId: string): Promise<boolean> {
		const [, deleted] = await db.batch([
			db.update(users).set({ primaryGroupId: null }).where(eq(users.primaryGroupId, groupId)),
			db.delete(userGroups).where(eq(userGroups.id, groupId)).returning({ id: userGroups.id }),
		]);
		return deleted.length > 0;
	},
};
