import { eq, sql } from "drizzle-orm";
import type { Db } from "../db";
import { userDepartments, userGroupMembers, userGroups } from "../db/schema";
import { inList } from "../lib/sql";
import type { UserAccessContext } from "../services/access-control";

/** A user's groups and department chain (own department first, then ancestors). */
export async function resolveUserAccessContext(db: Db, userId: string): Promise<UserAccessContext> {
	const [groups, departments] = await Promise.all([
		db
			.select({ id: userGroupMembers.groupId })
			.from(userGroupMembers)
			.where(eq(userGroupMembers.userId, userId)),
		db.all<{ id: string }>(sql`
			WITH RECURSIVE chain(id, depth) AS (
				SELECT department_id, 0 FROM users WHERE id = ${userId} AND department_id IS NOT NULL
				UNION ALL
				SELECT d.parent_id, chain.depth + 1 FROM user_departments d JOIN chain ON d.id = chain.id
				WHERE d.parent_id IS NOT NULL AND chain.depth < 5
			)
			SELECT id FROM chain GROUP BY id ORDER BY min(depth)`),
	]);
	return {
		userId,
		groupIds: groups.map((g) => g.id),
		departmentIds: departments.map((d) => d.id),
	};
}

/** Display names of user groups and departments, keyed by id. */
export async function assigneeNames(
	db: Db,
	groupIds: string[],
	departmentIds: string[],
): Promise<Map<string, string>> {
	const [groups, departments] = await Promise.all([
		groupIds.length > 0
			? db
					.select({ id: userGroups.id, name: userGroups.name })
					.from(userGroups)
					.where(inList(userGroups.id, groupIds))
			: [],
		departmentIds.length > 0
			? db
					.select({ id: userDepartments.id, name: userDepartments.name })
					.from(userDepartments)
					.where(inList(userDepartments.id, departmentIds))
			: [],
	]);
	return new Map([...groups, ...departments].map((r) => [r.id, r.name]));
}
