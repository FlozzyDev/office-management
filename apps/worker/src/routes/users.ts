import {
	DailyStatusTypeSchema,
	type Role,
	StatusDefaultsSchema,
	type User,
	UserPhoneSchema,
} from "@app/core-domain";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can, hasPermission } from "../auth/middleware";
import { isId } from "../db/ids";
import { audit, buildChanges } from "../lib/audit";
import { badRequest, conflict, forbidden, notFound } from "../lib/errors";
import { todayIn } from "../lib/time";
import { body, query } from "../lib/validate";
import { placeRepository } from "../repos/places";
import { roleRepository } from "../repos/roles";
import { userDailyStatusRepository } from "../repos/user-daily-status";
import { userDepartmentRepository } from "../repos/user-departments";
import { userGroupRepository } from "../repos/user-groups";
import { type UserPatch, userRepository } from "../repos/users";
import { removeAvatar, setAvatarPreset, uploadAvatar } from "../services/avatar";
import { mayAssignRole } from "../services/role-rules";
import {
	enumerateDates,
	isDate,
	resolveStatus,
	resolveStatusBatch,
	resolveStatusForUsers,
} from "../services/user-status";

const MAX_RANGE_DAYS = 45;
const BULK_MAX = 2000;

type C = Context<AppEnv>;

const optionalText = (max: number) => z.string().trim().max(max).nullable().optional();

const ProfileFields = {
	name: z.string().trim().min(1).max(200).optional(),
	firstName: z.string().trim().max(100).optional(),
	lastName: z.string().trim().max(100).optional(),
	title: optionalText(200),
	departmentId: z.string().nullable().optional(),
	managerId: z.string().nullable().optional(),
	costCenter: optionalText(100),
	employeeId: optionalText(100),
	phones: z.array(UserPhoneSchema).max(10).optional(),
	groupIds: z.array(z.string()).max(500).optional(),
	assignedSiteId: z.string().nullable().optional(),
	assignedBuildingId: z.string().nullable().optional(),
	primaryGroupId: z.string().nullable().optional(),
	booking_allowances: z.record(z.string(), z.number().int().min(0)).optional(),
	statusDefaults: StatusDefaultsSchema.optional(),
};

const CreateBody = z.object({
	...ProfileFields,
	email: z.string().trim().toLowerCase().email().max(254),
	/** A role name; `roleId` wins when both are given. */
	role: z.string().optional(),
	roleId: z.string().optional(),
});

const UpdateBody = z.object({
	...ProfileFields,
	roleId: z.string().optional(),
	status: z.enum(["active", "suspended"]).optional(),
});

const BulkBody = z.object({ userIds: z.array(z.string()).min(1).max(BULK_MAX) });

const ListQuery = z.object({
	search: z.string().optional(),
	roleId: z.string().optional(),
	departmentId: z.string().optional(),
	groupId: z.string().optional(),
	siteId: z.string().optional(),
	status: z.enum(["active", "suspended"]).optional(),
	active: z.enum(["true", "false"]).optional(),
	paginated: z.string().optional(),
	sort: z.string().optional(),
	order: z.enum(["asc", "desc"]).optional(),
	limit: z.coerce.number().int().optional(),
	cursor: z.string().optional(),
});

function sameIds(a: string[], b: string[]): boolean {
	const set = new Set(a);
	return set.size === new Set(b).size && b.every((id) => set.has(id));
}

function pageSize(limit: number | undefined): number {
	return Math.min(Math.max(limit ?? 50, 1), 100);
}

/** What someone without view_users may see of another user. */
function summary(user: User) {
	return {
		_id: user._id,
		email: user.email,
		name: user.name,
		firstName: user.firstName,
		lastName: user.lastName,
		avatar: user.avatar,
		profilePicture: user.profilePicture,
		status: user.status,
	};
}

async function liveUser(c: C, id: string): Promise<User> {
	const user = isId(id) ? await userRepository.getById(c.get("db"), id) : null;
	if (!user || user.status === "deleted") throw notFound("User not found");
	return user;
}

async function roleOf(c: C, user: User): Promise<Role | null> {
	return user.roleId ? roleRepository.getById(c.get("db"), user.roleId) : null;
}

/** Nobody changes the role or status of someone at or above their own level. */
function requireOutranks(c: C, targetRole: Role | null): void {
	if (targetRole && !mayAssignRole(c.get("actor"), targetRole))
		throw forbidden("Cannot manage a user at or above your level");
}

/** Only an Owner edits an Owner's record. */
function requireMayEdit(c: C, target: User, targetRole: Role | null): void {
	const actor = c.get("actor");
	if (target._id !== actor.user.id && targetRole?.isOwner && !actor.role?.isOwner)
		throw forbidden("Only an Owner can change an Owner");
}

/** Group membership is managed with manage_user_groups, wherever it is set. */
function requireGroupPermission(c: C, groupIds: string[] | undefined): void {
	if (groupIds !== undefined && !hasPermission(c.get("actor"), "manage_user_groups"))
		throw forbidden("Changing groups needs manage_user_groups");
}

async function requireNotLastOwner(c: C, userIds: string[]): Promise<void> {
	if ((await userRepository.countOwners(c.get("db"), userIds)) === 0)
		throw conflict("Cannot remove the last Owner");
}

/** Checks the ids a profile refers to, so a bad one is a 400 and not a broken row. */
async function checkReferences(c: C, data: UserPatch, userId?: string): Promise<void> {
	const db = c.get("db");
	if (data.departmentId && !(await userDepartmentRepository.getById(db, data.departmentId)))
		throw badRequest("Unknown department");
	if (data.groupIds?.length) {
		const unique = [...new Set(data.groupIds)];
		if ((await userGroupRepository.getByIds(db, unique)).length !== unique.length)
			throw badRequest("Unknown group");
	}
	if (data.managerId) {
		if (data.managerId === userId) throw badRequest("A user cannot be their own manager");
		const manager = await userRepository.getById(db, data.managerId);
		if (!manager || manager.status === "deleted") throw badRequest("Unknown manager");
		if (userId && (await userRepository.reportsTo(db, data.managerId, userId)))
			throw badRequest("That manager reports to this user");
	}
	for (const [id, type] of [
		[data.assignedSiteId, "Site"],
		[data.assignedBuildingId, "Building"],
	] as const) {
		if (!id) continue;
		const place = await placeRepository.getById(db, id);
		if (!place || place.type !== type) throw badRequest(`Unknown ${type.toLowerCase()}`);
	}
}

export const usersRoutes = new Hono<AppEnv>();

// ------------------------------------------------------------ my own records
// The /me routes act only on the signed-in user's own record and are open to
// every signed-in user.

usersRoutes.get("/me/favorites", async (c) => {
	const favorites = await userRepository.getFavorites(c.get("db"), c.get("actor").user.id);
	return c.json(favorites ?? {});
});

usersRoutes.put("/me/favorites", async (c) => {
	const data = await body(
		c,
		z.object({ placeId: z.string().optional(), spaceId: z.string().optional() }),
	);
	const user = await userRepository.updateFavorites(c.get("db"), c.get("actor").user.id, data);
	return c.json(user?.favorites ?? {});
});

usersRoutes.get("/me/following", async (c) =>
	c.json({
		followedUserIds: await userRepository.getFollowing(c.get("db"), c.get("actor").user.id),
	}),
);

// Following someone shows their status, so it needs the directory permission.
usersRoutes.put("/me/following/:userId", can("view_users"), async (c) => {
	const me = c.get("actor").user.id;
	const target = c.req.param("userId");
	if (target === me) throw badRequest("You cannot follow yourself");
	await liveUser(c, target);
	return c.json({
		followedUserIds: await userRepository.setFollowing(c.get("db"), me, target, true),
	});
});

usersRoutes.delete("/me/following/:userId", async (c) =>
	c.json({
		followedUserIds: await userRepository.setFollowing(
			c.get("db"),
			c.get("actor").user.id,
			c.req.param("userId"),
			false,
		),
	}),
);

function statusUser(c: C) {
	const { user } = c.get("actor");
	return { _id: user.id, statusDefaults: user.statusDefaults ?? undefined };
}

usersRoutes.get("/me/status", async (c) => {
	const { date } = query(c, z.object({ date: z.string().refine(isDate, "Use YYYY-MM-DD") }));
	return c.json(await resolveStatus(c.get("db"), statusUser(c), date));
});

usersRoutes.get("/me/status/range", async (c) => {
	const { start, end } = query(
		c,
		z.object({
			start: z.string().refine(isDate, "Use YYYY-MM-DD"),
			end: z.string().refine(isDate, "Use YYYY-MM-DD"),
		}),
	);
	const dates = enumerateDates(start, end);
	if (dates.length > 366) throw badRequest("Date range cannot exceed 366 days");
	return c.json(await resolveStatusBatch(c.get("db"), statusUser(c), dates));
});

usersRoutes.get("/me/status/defaults", (c) =>
	c.json({ statusDefaults: c.get("actor").user.statusDefaults ?? {} }),
);

usersRoutes.put("/me/status/defaults", async (c) => {
	const statusDefaults = await body(c, StatusDefaultsSchema);
	const user = await userRepository.update(c.get("db"), c.get("actor").user.id, {
		statusDefaults,
	});
	return c.json({ success: true, statusDefaults: user?.statusDefaults });
});

usersRoutes.put("/me/status/:date", async (c) => {
	const date = c.req.param("date");
	if (!isDate(date)) throw badRequest("Invalid date format. Use YYYY-MM-DD");
	const { status } = await body(c, z.object({ status: DailyStatusTypeSchema }));
	const saved = await userDailyStatusRepository.upsert(
		c.get("db"),
		c.get("actor").user.id,
		date,
		status,
		"manual",
	);
	return c.json({ date, status: saved.status, source: saved.source, canEdit: true });
});

usersRoutes.delete("/me/status/:date", async (c) => {
	const date = c.req.param("date");
	if (!isDate(date)) throw badRequest("Invalid date format. Use YYYY-MM-DD");
	await userDailyStatusRepository.delete(c.get("db"), c.get("actor").user.id, date);
	return c.json(await resolveStatus(c.get("db"), statusUser(c), date));
});

// ------------------------------------------------------------------- who's in

usersRoutes.get("/whos-in", can("view_users"), async (c) => {
	const db = c.get("db");
	const q = query(
		c,
		z.object({
			start: z.string().refine(isDate),
			end: z.string().refine(isDate),
			scope: z.enum(["everyone", "following", "my_groups"]).default("everyone"),
			groupId: z.string().optional(),
			siteId: z.string().optional(),
			search: z.string().optional(),
			limit: z.coerce.number().int().optional(),
			cursor: z.string().optional(),
		}),
	);
	if (q.start > q.end) throw badRequest("start and end must be YYYY-MM-DD with start <= end");
	const days = enumerateDates(q.start, q.end);
	if (days.length > MAX_RANGE_DAYS)
		throw badRequest(`Date range cannot exceed ${MAX_RANGE_DAYS} days`);

	const me = await userRepository.getById(db, c.get("actor").user.id);
	const followed = me?.followedUserIds ?? [];
	const myGroups = me?.groupIds ?? [];
	const empty = { days, users: [], summary: null, nextCursor: null, total: 0 };
	if (q.scope === "following" && followed.length === 0) return c.json(empty);
	if (q.scope === "my_groups" && myGroups.length === 0) return c.json(empty);

	const { users, nextCursor, total } = await userRepository.getPaginated(db, {
		search: q.search,
		groupId: q.groupId,
		assignedSiteId: q.siteId,
		status: "active",
		sort: "name",
		order: "asc",
		limit: pageSize(q.limit),
		cursor: q.cursor,
		userIds: q.scope === "following" ? followed : undefined,
		groupIds: q.scope === "my_groups" && !q.groupId ? myGroups : undefined,
	});
	if (q.scope === "my_groups" && q.groupId && !myGroups.includes(q.groupId)) return c.json(empty);

	const statuses = await resolveStatusForUsers(db, users, days);
	const placeIds = [
		...new Set(users.flatMap((u) => [u.assignedSiteId, u.assignedBuildingId]).filter(Boolean)),
	] as string[];
	const names = new Map((await placeRepository.getByIds(db, placeIds)).map((p) => [p._id, p.name]));

	// "Today" is the viewer's day, in their site's timezone.
	const today = todayIn(await userRepository.getTimezone(db, me ?? {}));
	const todayInRange = days.includes(today);
	let inOfficeToday = 0;
	const followedSet = new Set(followed);
	const result = users.map((user) => {
		const list = (statuses.get(user._id) ?? []).map(({ date, status, source }) => ({
			date,
			status,
			source,
		}));
		if (todayInRange && list.find((s) => s.date === today)?.status === "in_office") inOfficeToday++;
		return {
			userId: user._id,
			name: user.name ?? user.email,
			email: user.email,
			avatar: user.avatar,
			siteId: user.assignedSiteId,
			siteName: user.assignedSiteId ? names.get(user.assignedSiteId) : undefined,
			buildingId: user.assignedBuildingId,
			buildingName: user.assignedBuildingId ? names.get(user.assignedBuildingId) : undefined,
			isFollowed: followedSet.has(user._id),
			isSelf: user._id === me?._id,
			statuses: list,
		};
	});
	return c.json({
		days,
		users: result,
		summary: todayInRange ? { inOfficeToday } : null,
		nextCursor,
		total,
	});
});

// ---------------------------------------------------------------------- reads

usersRoutes.get("/", can("view_users"), async (c) => {
	const db = c.get("db");
	const q = query(c, ListQuery);
	if (q.paginated === "true") {
		return c.json(
			await userRepository.getPaginated(db, {
				search: q.search,
				roleId: q.roleId,
				departmentId: q.departmentId,
				groupId: q.groupId,
				assignedSiteId: q.siteId,
				status: q.status,
				sort: q.sort,
				order: q.order,
				limit: pageSize(q.limit),
				cursor: q.cursor,
			}),
		);
	}
	let users = await userRepository.getAll(db, { search: q.search });
	if (q.roleId) users = users.filter((u) => u.roleId === q.roleId);
	if (q.active) users = users.filter((u) => (u.status === "active") === (q.active === "true"));
	return c.json({ users, total: users.length });
});

// Open to every signed-in user, because names and avatars appear on bookings.
// Without view_users only the name, email and avatar are returned.
usersRoutes.post("/batch", async (c) => {
	const { ids } = await body(c, z.object({ ids: z.array(z.string()).max(BULK_MAX) }));
	const valid = [...new Set(ids.filter(isId))];
	const users = await userRepository.getByIds(c.get("db"), valid);
	return c.json(hasPermission(c.get("actor"), "view_users") ? users : users.map(summary));
});

usersRoutes.get("/email/:email", can("view_users"), async (c) => {
	const user = await userRepository.getByEmail(c.get("db"), c.req.param("email"));
	if (!user || user.status === "deleted") throw notFound("User not found");
	return c.json(user);
});

// Your own record is always readable; anyone else's needs view_users.
usersRoutes.get("/:id", async (c) => {
	const id = c.req.param("id");
	const actor = c.get("actor");
	if (id !== actor.user.id && !hasPermission(actor, "view_users")) throw forbidden();
	const user = isId(id) ? await userRepository.getById(c.get("db"), id) : null;
	if (!user) throw notFound("User not found");
	return c.json(user);
});

// --------------------------------------------------------------------- writes

usersRoutes.post("/", can("manage_users"), async (c) => {
	const db = c.get("db");
	const { role: roleName, roleId, ...data } = await body(c, CreateBody);

	const role = roleId
		? await roleRepository.getById(db, roleId)
		: roleName
			? await roleRepository.getByName(db, roleName)
			: await roleRepository.getDefault(db);
	if (!role) throw badRequest("Invalid role");
	if (!mayAssignRole(c.get("actor"), role))
		throw forbidden("Cannot assign a role at or above your level");
	if (data.groupIds?.length) requireGroupPermission(c, data.groupIds);
	await checkReferences(c, data);

	const name =
		data.name ??
		([data.firstName, data.lastName].filter(Boolean).join(" ") ||
			(data.email.split("@")[0] as string));
	const existing = await userRepository.getByEmail(db, data.email);
	if (existing && existing.status !== "deleted")
		throw conflict("A user with this email already exists in this organization.");

	const defaults = await userRepository.defaultsForNewUser(db, data.assignedSiteId ?? undefined);
	const values = {
		...defaults,
		...data,
		assignedBuildingId: data.assignedBuildingId ?? defaults.assignedBuildingId,
		statusDefaults: data.statusDefaults ?? defaults.statusDefaults,
		name,
		roleId: role._id,
	};
	const user = existing
		? await userRepository.reactivateUser(db, existing._id, values)
		: await userRepository.create(db, { ...values, directorySource: "manual" });
	if (!user) throw notFound("User not found");
	await audit(c, {
		action: existing ? "user.reactivated" : "user.created",
		category: "user-management",
		resource: { type: "user", id: user._id, name: user.email },
	});
	return c.json(user, 201);
});

usersRoutes.post("/bulk/suspend", can("manage_users"), async (c) => {
	const db = c.get("db");
	const { userIds } = await body(c, BulkBody);
	const allowed = await manageable(c, userIds);
	if (allowed.owners.length > 0) await requireNotLastOwner(c, allowed.owners);
	const result = await userRepository.bulkSuspend(db, allowed.ids);
	await audit(c, {
		action: "user.status_changed",
		category: "user-management",
		resource: { type: "user", name: `${result.success} users` },
		changes: [{ field: "status", from: "active", to: "suspended" }],
		reason: `Bulk suspend of ${allowed.ids.length} users`,
	});
	return c.json({
		success: result.success,
		failed: [...result.failed, ...allowed.refused],
	});
});

usersRoutes.post("/bulk/delete", can("manage_users"), async (c) => {
	const db = c.get("db");
	const { userIds } = await body(c, BulkBody);
	const allowed = await manageable(c, userIds);
	const result = await userRepository.bulkDelete(db, allowed.ids, c.get("actor").user.id);
	await audit(c, {
		action: "user.deleted",
		category: "user-management",
		resource: { type: "user", name: `${result.success} users` },
		reason: `Bulk delete of ${allowed.ids.length} users`,
	});
	return c.json({ ...result, failed: [...result.failed, ...allowed.refused] });
});

usersRoutes.post("/bulk/role", can("manage_users"), async (c) => {
	const db = c.get("db");
	const { userIds, roleId } = await body(c, BulkBody.extend({ roleId: z.string() }));
	const role = await roleRepository.getById(db, roleId);
	if (!role) throw badRequest("Invalid role");
	if (!mayAssignRole(c.get("actor"), role))
		throw forbidden("Cannot assign a role at or above your level");
	const allowed = await manageable(c, userIds);
	if (!role.isOwner && allowed.owners.length > 0) await requireNotLastOwner(c, allowed.owners);
	const result = await userRepository.bulkSetRole(db, allowed.ids, roleId);
	await audit(c, {
		action: "user.role_changed",
		category: "user-management",
		resource: { type: "user", name: `${result.success} users` },
		changes: [{ field: "roleId", from: null, to: roleId }],
		reason: `Bulk role change of ${allowed.ids.length} users to ${role.name}`,
	});
	return c.json({ success: result.success, failed: [...result.failed, ...allowed.refused] });
});

usersRoutes.post("/bulk/group/add", can("manage_user_groups"), async (c) => {
	const db = c.get("db");
	const { userIds, groupId } = await body(c, BulkBody.extend({ groupId: z.string() }));
	if (!(await userGroupRepository.getById(db, groupId))) throw notFound("User group not found");
	return c.json(await userRepository.bulkAddToGroup(db, userIds, groupId));
});

usersRoutes.post("/bulk/group/remove", can("manage_user_groups"), async (c) => {
	const db = c.get("db");
	const { userIds, groupId } = await body(c, BulkBody.extend({ groupId: z.string() }));
	if (!(await userGroupRepository.getById(db, groupId))) throw notFound("User group not found");
	return c.json(await userRepository.bulkRemoveFromGroup(db, userIds, groupId));
});

/**
 * Splits a bulk selection into the users the actor may change and the ones
 * refused: themselves and anyone at or above their level.
 */
async function manageable(
	c: C,
	userIds: string[],
): Promise<{ ids: string[]; refused: string[]; owners: string[] }> {
	const db = c.get("db");
	const actor = c.get("actor");
	const unique = [...new Set(userIds)];
	const users = await userRepository.getByIds(db, unique);
	const roles = new Map((await roleRepository.getAll(db)).map((r) => [r._id, r]));
	const ids: string[] = [];
	const refused: string[] = [];
	const owners: string[] = [];
	for (const user of users) {
		const role = user.roleId ? roles.get(user.roleId) : undefined;
		if (user._id === actor.user.id || (role && !mayAssignRole(actor, role))) {
			refused.push(user._id);
			continue;
		}
		ids.push(user._id);
		if (role?.isOwner) owners.push(user._id);
	}
	return { ids, refused, owners };
}

usersRoutes.patch("/:id", can("manage_users"), async (c) => {
	const db = c.get("db");
	const actor = c.get("actor");
	const { status, ...fields } = await body(c, UpdateBody);
	const existing = await liveUser(c, c.req.param("id"));
	const id = existing._id;
	const isSelf = id === actor.user.id;
	const currentRole = await roleOf(c, existing);
	requireMayEdit(c, existing, currentRole);
	if (fields.groupIds !== undefined && !sameIds(fields.groupIds, existing.groupIds))
		requireGroupPermission(c, fields.groupIds);

	const roleChange = fields.roleId !== undefined && fields.roleId !== existing.roleId;
	const statusChange = status !== undefined && status !== existing.status;

	if (roleChange) {
		if (isSelf) throw forbidden("You cannot change your own role");
		const target = await roleRepository.getById(db, fields.roleId as string);
		if (!target) throw badRequest("Invalid role");
		if (!mayAssignRole(actor, target))
			throw forbidden("Cannot assign a role at or above your level");
		requireOutranks(c, currentRole);
		if (currentRole?.isOwner && !target.isOwner) await requireNotLastOwner(c, [id]);
	}
	if (statusChange) {
		if (isSelf) throw forbidden("You cannot suspend yourself");
		requireOutranks(c, currentRole);
		if (status === "suspended" && currentRole?.isOwner) await requireNotLastOwner(c, [id]);
	}
	await checkReferences(c, fields, id);

	const patch: UserPatch = { ...fields };
	if (!roleChange) patch.roleId = undefined;
	if (
		fields.name === undefined &&
		(fields.firstName !== undefined || fields.lastName !== undefined)
	) {
		const full = [fields.firstName ?? existing.firstName, fields.lastName ?? existing.lastName]
			.filter(Boolean)
			.join(" ");
		if (full) patch.name = full;
	}
	if (statusChange) patch.status = status;

	const user = await userRepository.update(db, id, patch);
	if (!user) throw notFound("User not found");

	const resource = { type: "user", id, name: existing.email };
	if (roleChange) {
		await audit(c, {
			action: "user.role_changed",
			category: "user-management",
			resource,
			changes: buildChanges(existing, user, ["roleId"]),
		});
	}
	if (statusChange) {
		await audit(c, {
			action: "user.status_changed",
			category: "user-management",
			resource,
			changes: buildChanges(existing, user, ["status"]),
		});
	}
	await audit(c, {
		action: "user.updated",
		category: "user-management",
		resource,
		changes: buildChanges(existing, user, [
			"name",
			"firstName",
			"lastName",
			"status",
			"roleId",
			"departmentId",
			"managerId",
			"assignedSiteId",
			"assignedBuildingId",
			"primaryGroupId",
			"title",
			"groupIds",
		]),
	});
	return c.json(user);
});

usersRoutes.delete("/:id", can("manage_users"), async (c) => {
	const actor = c.get("actor");
	const user = await liveUser(c, c.req.param("id"));
	if (user._id === actor.user.id) throw forbidden("You cannot delete yourself");
	const role = await roleOf(c, user);
	requireOutranks(c, role);
	if (role?.isOwner && user.status === "active") await requireNotLastOwner(c, [user._id]);
	await userRepository.softDelete(c.get("db"), user._id, actor.user.id);
	await audit(c, {
		action: "user.deleted",
		category: "user-management",
		resource: { type: "user", id: user._id, name: user.email },
	});
	return c.json({ success: true });
});

// -------------------------------------------------------------------- avatars
// Your own avatar is yours to change; anyone else's needs manage_users.

async function avatarTarget(c: C): Promise<User> {
	const id = c.req.param("id") as string;
	const actor = c.get("actor");
	if (id !== actor.user.id && !hasPermission(actor, "manage_users")) throw forbidden();
	const user = await liveUser(c, id);
	requireMayEdit(c, user, await roleOf(c, user));
	return user;
}

usersRoutes.post("/:id/avatar", async (c) =>
	c.json({ success: true, avatar: await uploadAvatar(c, await avatarTarget(c)) }),
);

usersRoutes.post("/:id/avatar/preset", async (c) => {
	const user = await avatarTarget(c);
	const { presetId } = await body(c, z.object({ presetId: z.string().min(1).max(64) }));
	return c.json({ success: true, avatar: await setAvatarPreset(c, user, presetId) });
});

usersRoutes.delete("/:id/avatar", async (c) => {
	await removeAvatar(c, await avatarTarget(c));
	return c.json({ success: true });
});
