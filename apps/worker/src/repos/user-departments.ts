import type {
	CreateUserDepartmentInput,
	UpdateUserDepartmentInput,
	UserDepartment,
} from "@app/core-domain";
import { asc, eq, sql } from "drizzle-orm";
import type { Db } from "../db";
import { userDepartments } from "../db/schema";

type Row = typeof userDepartments.$inferSelect;

function toDepartment(row: Row): UserDepartment {
	return {
		_id: row.id,
		name: row.name,
		description: row.description ?? undefined,
		parentId: row.parentId,
		depth: row.depth,
		path: row.path,
		syncSource: row.syncSource as UserDepartment["syncSource"],
		externalId: row.externalId ?? undefined,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

// Departments are a flat list: every one is a root.
export const userDepartmentRepository = {
	async getAll(db: Db): Promise<UserDepartment[]> {
		const rows = await db.select().from(userDepartments).orderBy(asc(userDepartments.name));
		return rows.map(toDepartment);
	},

	async getById(db: Db, departmentId: string): Promise<UserDepartment | null> {
		const [row] = await db
			.select()
			.from(userDepartments)
			.where(eq(userDepartments.id, departmentId))
			.limit(1);
		return row ? toDepartment(row) : null;
	},

	async getByName(db: Db, name: string): Promise<UserDepartment | null> {
		const [row] = await db
			.select()
			.from(userDepartments)
			.where(sql`lower(${userDepartments.name}) = ${name.trim().toLowerCase()}`)
			.limit(1);
		return row ? toDepartment(row) : null;
	},

	async create(db: Db, data: CreateUserDepartmentInput): Promise<UserDepartment> {
		const name = data.name.trim();
		const [row] = await db
			.insert(userDepartments)
			.values({ name, description: data.description ?? null, path: name, syncSource: "manual" })
			.returning();
		return toDepartment(row as Row);
	},

	async update(
		db: Db,
		departmentId: string,
		data: UpdateUserDepartmentInput,
	): Promise<UserDepartment | null> {
		const patch: Partial<typeof userDepartments.$inferInsert> = {};
		if (data.name !== undefined) {
			patch.name = data.name.trim();
			patch.path = patch.name;
		}
		if (data.description !== undefined) patch.description = data.description;
		if (Object.keys(patch).length === 0) return this.getById(db, departmentId);
		const [row] = await db
			.update(userDepartments)
			.set(patch)
			.where(eq(userDepartments.id, departmentId))
			.returning();
		return row ? toDepartment(row) : null;
	},

	/** Users in the department are left without one (foreign key set null). */
	async delete(db: Db, departmentId: string): Promise<boolean> {
		const deleted = await db
			.delete(userDepartments)
			.where(eq(userDepartments.id, departmentId))
			.returning({ id: userDepartments.id });
		return deleted.length > 0;
	},
};
