import {
	DEFAULT_WEEKLY_SCHEDULE,
	type StatusDefaults,
	type UpdateUserInput,
	type User,
	generateStatusDefaultsFromSchedule,
} from "@app/core-domain";
import { type SQL, and, asc, eq, ne, or, sql } from "drizzle-orm";
import type { Db } from "../db";
import { roles, userFollows, userGroupMembers, users } from "../db/schema";
import { decodeCursor, encodeCursor } from "../lib/cursor";
import { chunk, inList, likePattern, rowsPerInsert } from "../lib/sql";
import { placeRepository } from "./places";

export type UserRow = typeof users.$inferSelect;
type UserInsert = typeof users.$inferInsert;

/** Fields an update may set. `null` clears an optional field. */
export type UserPatch = {
	[K in keyof Omit<UpdateUserInput, "followedUserIds">]?: UpdateUserInput[K] | null;
};

export type UserCreate = UserPatch & { email: string };

export interface BulkResult {
	success: number;
	failed: string[];
}

export interface UserListOptions {
	search?: string;
	roleId?: string;
	departmentId?: string;
	groupId?: string;
	groupIds?: string[];
	assignedSiteId?: string;
	status?: "active" | "suspended";
	sort?: string;
	order?: "asc" | "desc";
	limit?: number;
	cursor?: string;
	userIds?: string[];
}

const notDeleted = ne(users.status, "deleted");

const SORTS: Record<string, { expr: SQL; value: (row: UserRow) => string | number }> = {
	name: { expr: sql`coalesce(${users.name}, '')`, value: (r) => r.name ?? "" },
	email: { expr: sql`${users.email}`, value: (r) => r.email },
	title: { expr: sql`coalesce(${users.title}, '')`, value: (r) => r.title ?? "" },
	status: { expr: sql`${users.status}`, value: (r) => r.status },
	createdAt: { expr: sql`${users.createdAt}`, value: (r) => r.createdAt.getTime() },
	lastLoginAt: {
		expr: sql`coalesce(${users.lastLoginAt}, 0)`,
		value: (r) => r.lastLoginAt?.getTime() ?? 0,
	},
};

export function toUser(row: UserRow, groupIds: string[] = [], followed: string[] = []): User {
	const favorites =
		row.favoritePlaceId || row.favoriteSpaceId
			? {
					placeId: row.favoritePlaceId ?? undefined,
					spaceId: row.favoriteSpaceId ?? undefined,
				}
			: undefined;
	return {
		_id: row.id,
		email: row.email,
		externalId: row.externalId ?? undefined,
		directorySource: row.directorySource,
		name: row.name ?? undefined,
		firstName: row.firstName ?? undefined,
		lastName: row.lastName ?? undefined,
		title: row.title ?? undefined,
		profilePicture: row.profilePicture ?? undefined,
		avatar: (row.avatar as User["avatar"]) ?? { type: "generated" },
		lastLoginAt: row.lastLoginAt ?? undefined,
		status: row.status,
		onboardingCompleted: row.onboardingCompleted,
		joinedAt: row.joinedAt ?? undefined,
		deletedAt: row.deletedAt ?? undefined,
		deletedBy: row.deletedBy ?? undefined,
		roleId: row.roleId ?? undefined,
		departmentId: row.departmentId ?? undefined,
		managerId: row.managerId ?? undefined,
		costCenter: row.costCenter ?? undefined,
		employeeId: row.employeeId ?? undefined,
		phones: (row.phones ?? []) as User["phones"],
		groupIds,
		followedUserIds: followed,
		primaryGroupId: row.primaryGroupId,
		themeMode: (row.themeMode as User["themeMode"]) ?? undefined,
		weekStartDay: (row.weekStartDay as User["weekStartDay"]) ?? undefined,
		favorites,
		statusDefaults: (row.statusDefaults as StatusDefaults | null) ?? undefined,
		booking_allowances: row.bookingAllowances ?? undefined,
		assignedSiteId: row.assignedSiteId ?? undefined,
		assignedBuildingId: row.assignedBuildingId ?? undefined,
		notificationPreferences:
			(row.notificationPreferences as User["notificationPreferences"]) ?? undefined,
		createdAt: row.createdAt,
		updatedAt: row.updatedAt,
	};
}

function grouped(rows: { key: string; value: string }[]): Map<string, string[]> {
	const out = new Map<string, string[]>();
	for (const r of rows) {
		const list = out.get(r.key);
		if (list) list.push(r.value);
		else out.set(r.key, [r.value]);
	}
	return out;
}

/** Adds group ids and followed user ids, two queries for any number of users. */
async function hydrate(db: Db, rows: UserRow[]): Promise<User[]> {
	if (rows.length === 0) return [];
	const ids = rows.map((r) => r.id);
	const [members, follows] = await Promise.all([
		db
			.select({ key: userGroupMembers.userId, value: userGroupMembers.groupId })
			.from(userGroupMembers)
			.where(inList(userGroupMembers.userId, ids)),
		db
			.select({ key: userFollows.userId, value: userFollows.followedUserId })
			.from(userFollows)
			.where(inList(userFollows.userId, ids)),
	]);
	const groupsByUser = grouped(members);
	const followsByUser = grouped(follows);
	return rows.map((r) => toUser(r, groupsByUser.get(r.id) ?? [], followsByUser.get(r.id) ?? []));
}

function columns(data: UserPatch): Partial<UserInsert> {
	const patch: Partial<UserInsert> = {};
	if (data.email != null) patch.email = data.email.trim().toLowerCase();
	if (data.externalId !== undefined) patch.externalId = data.externalId;
	if (data.directorySource != null) patch.directorySource = data.directorySource;
	if (data.name !== undefined) patch.name = data.name;
	if (data.firstName !== undefined) patch.firstName = data.firstName;
	if (data.lastName !== undefined) patch.lastName = data.lastName;
	if (data.title !== undefined) patch.title = data.title;
	if (data.profilePicture !== undefined) patch.profilePicture = data.profilePicture;
	if (data.avatar !== undefined) patch.avatar = data.avatar;
	if (data.lastLoginAt !== undefined) patch.lastLoginAt = data.lastLoginAt;
	if (data.status != null) patch.status = data.status;
	if (data.onboardingCompleted != null) patch.onboardingCompleted = data.onboardingCompleted;
	if (data.joinedAt !== undefined) patch.joinedAt = data.joinedAt;
	if (data.deletedAt !== undefined) patch.deletedAt = data.deletedAt;
	if (data.deletedBy !== undefined) patch.deletedBy = data.deletedBy;
	if (data.roleId !== undefined) patch.roleId = data.roleId;
	if (data.departmentId !== undefined) patch.departmentId = data.departmentId;
	if (data.managerId !== undefined) patch.managerId = data.managerId;
	if (data.costCenter !== undefined) patch.costCenter = data.costCenter;
	if (data.employeeId !== undefined) patch.employeeId = data.employeeId;
	if (data.phones !== undefined) patch.phones = data.phones ?? [];
	if (data.primaryGroupId !== undefined) patch.primaryGroupId = data.primaryGroupId;
	if (data.themeMode !== undefined) patch.themeMode = data.themeMode;
	if (data.weekStartDay !== undefined) patch.weekStartDay = data.weekStartDay;
	if (data.favorites !== undefined) {
		patch.favoritePlaceId = data.favorites?.placeId ?? null;
		patch.favoriteSpaceId = data.favorites?.spaceId ?? null;
	}
	if (data.statusDefaults !== undefined) patch.statusDefaults = data.statusDefaults;
	if (data.booking_allowances !== undefined) patch.bookingAllowances = data.booking_allowances;
	if (data.assignedSiteId !== undefined) patch.assignedSiteId = data.assignedSiteId;
	if (data.assignedBuildingId !== undefined) patch.assignedBuildingId = data.assignedBuildingId;
	if (data.notificationPreferences !== undefined)
		patch.notificationPreferences = data.notificationPreferences;
	return patch;
}

function memberInserts(db: Db, pairs: { userId: string; groupId: string }[]) {
	return chunk(pairs, rowsPerInsert(2)).map((part) =>
		db.insert(userGroupMembers).values(part).onConflictDoNothing(),
	);
}

type Statement = Parameters<Db["batch"]>[0][number];

async function runBatch(db: Db, statements: Statement[]): Promise<void> {
	if (statements.length === 0) return;
	await db.batch(statements as [Statement, ...Statement[]]);
}

function searchFilter(term: string | undefined): SQL | undefined {
	const trimmed = term?.trim();
	if (!trimmed || trimmed.length < 2) return undefined;
	const pattern = likePattern(trimmed);
	return or(
		sql`${users.name} LIKE ${pattern} ESCAPE '\\'`,
		sql`${users.email} LIKE ${pattern} ESCAPE '\\'`,
		sql`${users.firstName} LIKE ${pattern} ESCAPE '\\'`,
		sql`${users.lastName} LIKE ${pattern} ESCAPE '\\'`,
		sql`${users.title} LIKE ${pattern} ESCAPE '\\'`,
	);
}

export const userRepository = {
	/** Any user, deleted ones included: old bookings still show their name. */
	async getById(db: Db, userId: string): Promise<User | null> {
		const [row] = await db.select().from(users).where(eq(users.id, userId)).limit(1);
		return row ? ((await hydrate(db, [row]))[0] ?? null) : null;
	},

	/** The live user with this email, else the most recently deleted one. */
	async getByEmail(db: Db, email: string): Promise<User | null> {
		const rows = await db
			.select()
			.from(users)
			.where(eq(users.email, email.trim().toLowerCase()))
			.orderBy(sql`${users.status} = 'deleted'`, sql`${users.deletedAt} DESC`)
			.limit(1);
		return rows[0] ? ((await hydrate(db, [rows[0]]))[0] ?? null) : null;
	},

	async getByIds(db: Db, userIds: string[]): Promise<User[]> {
		if (userIds.length === 0) return [];
		return hydrate(db, await db.select().from(users).where(inList(users.id, userIds)));
	},

	/** Live users only. */
	async getByEmails(db: Db, emails: string[]): Promise<User[]> {
		if (emails.length === 0) return [];
		const lower = emails.map((e) => e.trim().toLowerCase());
		return hydrate(
			db,
			await db
				.select()
				.from(users)
				.where(and(inList(users.email, lower), notDeleted)),
		);
	},

	async getAll(db: Db, options?: { limit?: number; search?: string }): Promise<User[]> {
		const query = db
			.select()
			.from(users)
			.where(and(notDeleted, searchFilter(options?.search)))
			.orderBy(asc(users.name), asc(users.id));
		return hydrate(db, options?.limit ? await query.limit(options.limit) : await query);
	},

	async getPaginated(
		db: Db,
		options: UserListOptions = {},
	): Promise<{
		users: User[];
		nextCursor: string | null;
		prevCursor: string | null;
		total: number;
	}> {
		const sort = SORTS[options.sort ?? "name"] ?? (SORTS.name as (typeof SORTS)[string]);
		const descending = options.order === "desc";
		const limit = options.limit ?? 50;

		const inGroups = options.groupId ? [options.groupId] : options.groupIds;
		const filter = and(
			options.status ? eq(users.status, options.status) : notDeleted,
			searchFilter(options.search),
			options.roleId ? eq(users.roleId, options.roleId) : undefined,
			options.departmentId ? eq(users.departmentId, options.departmentId) : undefined,
			options.assignedSiteId ? eq(users.assignedSiteId, options.assignedSiteId) : undefined,
			options.userIds ? inList(users.id, options.userIds) : undefined,
			inGroups && inGroups.length > 0
				? sql`EXISTS (SELECT 1 FROM user_group_members m WHERE m.user_id = ${users.id}
					AND m.group_id IN (SELECT value FROM json_each(${JSON.stringify(inGroups)})))`
				: undefined,
		);

		const [count] = await db.select({ n: sql<number>`count(*)` }).from(users).where(filter);

		const at = decodeCursor<{ value: string | number; id: string }>(options.cursor);
		const page = at
			? descending
				? sql`(${sort.expr} < ${at.value} OR (${sort.expr} = ${at.value} AND ${users.id} < ${at.id}))`
				: sql`(${sort.expr} > ${at.value} OR (${sort.expr} = ${at.value} AND ${users.id} > ${at.id}))`
			: undefined;

		const rows = await db
			.select()
			.from(users)
			.where(and(filter, page))
			.orderBy(
				descending ? sql`${sort.expr} DESC` : sql`${sort.expr} ASC`,
				descending ? sql`${users.id} DESC` : sql`${users.id} ASC`,
			)
			.limit(limit + 1);

		const pageRows = rows.slice(0, limit);
		const cursorFor = (row: UserRow | undefined) =>
			row ? encodeCursor({ value: sort.value(row), id: row.id }) : null;
		return {
			users: await hydrate(db, pageRows),
			nextCursor: rows.length > limit ? cursorFor(pageRows[pageRows.length - 1]) : null,
			prevCursor: at ? cursorFor(pageRows[0]) : null,
			total: count?.n ?? 0,
		};
	},

	async create(db: Db, data: UserCreate): Promise<User> {
		const values = { ...columns(data), email: data.email.trim().toLowerCase() };
		const [row] = await db.insert(users).values(values).returning();
		const created = row as UserRow;
		const groupIds = [...new Set(data.groupIds ?? [])];
		await runBatch(
			db,
			memberInserts(
				db,
				groupIds.map((groupId) => ({ userId: created.id, groupId })),
			),
		);
		return toUser(created, groupIds);
	},

	async update(db: Db, userId: string, data: UserPatch): Promise<User | null> {
		const patch = columns(data);
		const statements: Statement[] = [];
		if (Object.keys(patch).length > 0)
			statements.push(db.update(users).set(patch).where(eq(users.id, userId)));
		if (data.groupIds != null) {
			const groupIds = [...new Set(data.groupIds)];
			statements.push(db.delete(userGroupMembers).where(eq(userGroupMembers.userId, userId)));
			statements.push(
				...memberInserts(
					db,
					groupIds.map((groupId) => ({ userId, groupId })),
				),
			);
		}
		await runBatch(db, statements);
		return this.getById(db, userId);
	},

	/** Marks the user deleted and removes them from everyone's following list. */
	async softDelete(db: Db, userId: string, deletedBy: string): Promise<User | null> {
		await db.batch([
			db
				.update(users)
				.set({ status: "deleted", deletedAt: new Date(), deletedBy })
				.where(and(eq(users.id, userId), notDeleted)),
			db.delete(userFollows).where(eq(userFollows.followedUserId, userId)),
		]);
		return this.getById(db, userId);
	},

	/** Brings a deleted user back as an active one. */
	async reactivateUser(db: Db, userId: string, data: UserPatch = {}): Promise<User | null> {
		return this.update(db, userId, {
			...data,
			status: "active",
			deletedAt: null,
			deletedBy: null,
		});
	},

	async activateUser(db: Db, userId: string): Promise<User | null> {
		await db
			.update(users)
			.set({ status: "active" })
			.where(and(eq(users.id, userId), eq(users.status, "suspended")));
		return this.getById(db, userId);
	},

	async deactivateUser(db: Db, userId: string): Promise<User | null> {
		await db
			.update(users)
			.set({ status: "suspended" })
			.where(and(eq(users.id, userId), eq(users.status, "active")));
		return this.getById(db, userId);
	},

	/** Whether `managerId` reports, directly or through others, to `userId`. */
	async reportsTo(db: Db, managerId: string, userId: string): Promise<boolean> {
		const rows = await db.all<{ id: string }>(sql`
			WITH RECURSIVE chain(id, depth) AS (
				SELECT manager_id, 0 FROM users WHERE id = ${managerId}
				UNION ALL
				SELECT u.manager_id, chain.depth + 1 FROM users u JOIN chain ON u.id = chain.id
				WHERE chain.depth < 50
			)
			SELECT id FROM chain WHERE id = ${userId} LIMIT 1`);
		return rows.length > 0;
	},

	/** Active users holding the Owner role, leaving out the given ids. */
	async countOwners(db: Db, exceptUserIds: string[] = []): Promise<number> {
		const [row] = await db
			.select({ n: sql<number>`count(*)` })
			.from(users)
			.innerJoin(roles, eq(roles.id, users.roleId))
			.where(
				and(
					eq(roles.isOwner, true),
					eq(users.status, "active"),
					sql`${users.id} NOT IN (SELECT value FROM json_each(${JSON.stringify(exceptUserIds)}))`,
				),
			);
		return row?.n ?? 0;
	},

	async getFavorites(
		db: Db,
		userId: string,
	): Promise<{ placeId?: string; spaceId?: string } | null> {
		const user = await this.getById(db, userId);
		return user ? (user.favorites ?? {}) : null;
	},

	async updateFavorites(
		db: Db,
		userId: string,
		favorites: { placeId?: string; spaceId?: string },
	): Promise<User | null> {
		return this.update(db, userId, { favorites });
	},

	async getFollowing(db: Db, userId: string): Promise<string[]> {
		const rows = await db
			.select({ id: userFollows.followedUserId })
			.from(userFollows)
			.where(eq(userFollows.userId, userId));
		return rows.map((r) => r.id);
	},

	async setFollowing(
		db: Db,
		userId: string,
		targetUserId: string,
		follow: boolean,
	): Promise<string[]> {
		if (follow) {
			await db
				.insert(userFollows)
				.values({ userId, followedUserId: targetUserId })
				.onConflictDoNothing();
		} else {
			await db
				.delete(userFollows)
				.where(and(eq(userFollows.userId, userId), eq(userFollows.followedUserId, targetUserId)));
		}
		return this.getFollowing(db, userId);
	},

	async countByDepartment(db: Db): Promise<Map<string, number>> {
		const rows = await db
			.select({ departmentId: users.departmentId, n: sql<number>`count(*)` })
			.from(users)
			.where(and(notDeleted, sql`${users.departmentId} IS NOT NULL`))
			.groupBy(users.departmentId);
		return new Map(rows.map((r) => [r.departmentId as string, r.n]));
	},

	async getByGroupId(db: Db, groupId: string): Promise<User[]> {
		const rows = await db
			.select({ user: users })
			.from(userGroupMembers)
			.innerJoin(users, eq(users.id, userGroupMembers.userId))
			.where(and(eq(userGroupMembers.groupId, groupId), notDeleted))
			.orderBy(asc(users.name), asc(users.id));
		return hydrate(
			db,
			rows.map((r) => r.user),
		);
	},

	async setGroupMembers(db: Db, groupId: string, userIds: string[]): Promise<void> {
		const unique = [...new Set(userIds)];
		await runBatch(db, [
			db.delete(userGroupMembers).where(eq(userGroupMembers.groupId, groupId)),
			...memberInserts(
				db,
				unique.map((userId) => ({ userId, groupId })),
			),
		]);
	},

	async removeFromGroup(db: Db, userId: string, groupId: string): Promise<void> {
		await db
			.delete(userGroupMembers)
			.where(and(eq(userGroupMembers.userId, userId), eq(userGroupMembers.groupId, groupId)));
	},

	async bulkAddToGroup(db: Db, userIds: string[], groupId: string): Promise<BulkResult> {
		const found = await db
			.select({ id: users.id })
			.from(users)
			.where(and(inList(users.id, userIds), notDeleted));
		const ids = found.map((r) => r.id);
		await runBatch(
			db,
			memberInserts(
				db,
				ids.map((userId) => ({ userId, groupId })),
			),
		);
		const ok = new Set(ids);
		return { success: ids.length, failed: userIds.filter((id) => !ok.has(id)) };
	},

	async bulkRemoveFromGroup(db: Db, userIds: string[], groupId: string): Promise<BulkResult> {
		await db
			.delete(userGroupMembers)
			.where(and(eq(userGroupMembers.groupId, groupId), inList(userGroupMembers.userId, userIds)));
		return { success: userIds.length, failed: [] };
	},

	/** Suspends the active users in the list; the rest are reported as failed. */
	async bulkSuspend(db: Db, userIds: string[]): Promise<BulkResult> {
		const done = await db
			.update(users)
			.set({ status: "suspended" })
			.where(and(inList(users.id, userIds), eq(users.status, "active")))
			.returning({ id: users.id });
		const ok = new Set(done.map((r) => r.id));
		return { success: ok.size, failed: userIds.filter((id) => !ok.has(id)) };
	},

	/** Deletes only users that are already suspended. */
	async bulkDelete(
		db: Db,
		userIds: string[],
		deletedBy: string,
	): Promise<BulkResult & { notSuspended: string[] }> {
		const found = await db
			.select({ id: users.id, status: users.status })
			.from(users)
			.where(inList(users.id, userIds));
		const status = new Map(found.map((r) => [r.id, r.status]));
		const suspended = userIds.filter((id) => status.get(id) === "suspended");
		if (suspended.length > 0) {
			await db.batch([
				db
					.update(users)
					.set({ status: "deleted", deletedAt: new Date(), deletedBy })
					.where(and(inList(users.id, suspended), eq(users.status, "suspended"))),
				db.delete(userFollows).where(inList(userFollows.followedUserId, suspended)),
			]);
		}
		return {
			success: suspended.length,
			failed: userIds.filter((id) => !status.has(id) || status.get(id) === "deleted"),
			notSuspended: userIds.filter((id) => status.get(id) === "active"),
		};
	},

	async bulkSetRole(db: Db, userIds: string[], roleId: string): Promise<BulkResult> {
		const done = await db
			.update(users)
			.set({ roleId })
			.where(and(inList(users.id, userIds), notDeleted))
			.returning({ id: users.id });
		const ok = new Set(done.map((r) => r.id));
		return { success: ok.size, failed: userIds.filter((id) => !ok.has(id)) };
	},

	/**
	 * Where a new user lands: the first visible site, the first visible building
	 * in it, and weekday defaults that mark the site's closed days.
	 */
	async defaultsForNewUser(
		db: Db,
		siteId?: string,
	): Promise<{
		assignedSiteId?: string;
		assignedBuildingId?: string;
		statusDefaults?: StatusDefaults;
	}> {
		const usable = (p: { is_available: boolean; is_hidden: boolean }) =>
			p.is_available && !p.is_hidden;
		const site = siteId ?? (await placeRepository.getByType(db, "Site")).find(usable)?._id;
		if (!site) return {};
		const building = (await placeRepository.getChildren(db, site)).find(
			(p) => p.type === "Building" && usable(p),
		);
		const { config } = await placeRepository.getEffectiveWorkingHours(db, site);
		return {
			assignedSiteId: site,
			assignedBuildingId: building?._id,
			statusDefaults: generateStatusDefaultsFromSchedule(
				config.schedule ?? DEFAULT_WEEKLY_SCHEDULE,
			),
		};
	},

	/** The timezone a user's dates are read in: their site's, else the org default. */
	async getTimezone(db: Db, user: { assignedSiteId?: string | null }): Promise<string> {
		return placeRepository.getTimezone(db, user.assignedSiteId ?? "");
	},
};
