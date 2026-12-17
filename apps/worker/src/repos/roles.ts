import type {
	CreateRoleInput,
	Permission,
	Role,
	RoleSummary,
	UpdateRoleInput,
} from "@app/core-domain";
import { and, asc, desc, eq, ne, sql } from "drizzle-orm";
import type { Db } from "../db";
import { roles, users } from "../db/schema";
import { inList } from "../lib/sql";

type Row = typeof roles.$inferSelect;

export function toRole(row: Row): Role {
	return {
		_id: row.id,
		name: row.name,
		description: row.description ?? undefined,
		permissions: row.permissions as Permission[],
		isSystem: row.isSystem,
		isDefault: row.isDefault,
		isOwner: row.isOwner,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

export const roleRepository = {
	async getAll(db: Db): Promise<Role[]> {
		const rows = await db.select().from(roles).orderBy(desc(roles.isSystem), asc(roles.name));
		return rows.map(toRole);
	},

	async getAllSummaries(db: Db): Promise<RoleSummary[]> {
		return (await this.getAll(db)).map((r) => ({
			_id: r._id,
			name: r.name,
			isSystem: r.isSystem,
			isDefault: r.isDefault,
			permissionCount: r.permissions.length,
		}));
	},

	async getById(db: Db, roleId: string): Promise<Role | null> {
		const [row] = await db.select().from(roles).where(eq(roles.id, roleId)).limit(1);
		return row ? toRole(row) : null;
	},

	async getByIds(db: Db, roleIds: string[]): Promise<Role[]> {
		if (roleIds.length === 0) return [];
		return (await db.select().from(roles).where(inList(roles.id, roleIds))).map(toRole);
	},

	async getByName(db: Db, name: string): Promise<Role | null> {
		const [row] = await db
			.select()
			.from(roles)
			.where(sql`lower(${roles.name}) = ${name.trim().toLowerCase()}`)
			.limit(1);
		return row ? toRole(row) : null;
	},

	async getDefault(db: Db): Promise<Role | null> {
		const [row] = await db.select().from(roles).where(eq(roles.isDefault, true)).limit(1);
		return row ? toRole(row) : null;
	},

	async getOwnerRole(db: Db): Promise<Role | null> {
		const [row] = await db.select().from(roles).where(eq(roles.isOwner, true)).limit(1);
		return row ? toRole(row) : null;
	},

	async create(db: Db, data: CreateRoleInput): Promise<Role> {
		const values = {
			name: data.name.trim(),
			description: data.description ?? null,
			permissions: data.permissions,
			isSystem: false,
			isDefault: data.isDefault ?? false,
			isOwner: false,
		};
		if (!values.isDefault) {
			const [row] = await db.insert(roles).values(values).returning();
			return toRole(row as Row);
		}
		// Only one role can be the default: move the flag in the same transaction.
		const [, inserted] = await db.batch([
			db.update(roles).set({ isDefault: false }).where(eq(roles.isDefault, true)),
			db.insert(roles).values(values).returning(),
		]);
		return toRole(inserted[0] as Row);
	},

	async update(db: Db, roleId: string, data: UpdateRoleInput): Promise<Role | null> {
		const patch: Partial<typeof roles.$inferInsert> = {};
		if (data.name !== undefined) patch.name = data.name.trim();
		if (data.description !== undefined) patch.description = data.description;
		if (data.permissions !== undefined) patch.permissions = data.permissions;
		if (data.isDefault !== undefined) patch.isDefault = data.isDefault;
		if (Object.keys(patch).length === 0) return this.getById(db, roleId);
		if (data.isDefault) {
			const [, updated] = await db.batch([
				db
					.update(roles)
					.set({ isDefault: false })
					.where(and(eq(roles.isDefault, true), ne(roles.id, roleId))),
				db.update(roles).set(patch).where(eq(roles.id, roleId)).returning(),
			]);
			return updated[0] ? toRole(updated[0]) : null;
		}
		const [row] = await db.update(roles).set(patch).where(eq(roles.id, roleId)).returning();
		return row ? toRole(row) : null;
	},

	async delete(db: Db, roleId: string): Promise<boolean> {
		const deleted = await db
			.delete(roles)
			.where(and(eq(roles.id, roleId), eq(roles.isSystem, false)))
			.returning({ id: roles.id });
		return deleted.length > 0;
	},

	/** Users holding the role, deleted ones included: the foreign key counts them too. */
	async countUsersWithRole(db: Db, roleId: string): Promise<number> {
		const [row] = await db
			.select({ n: sql<number>`count(*)` })
			.from(users)
			.where(eq(users.roleId, roleId));
		return row?.n ?? 0;
	},
};
