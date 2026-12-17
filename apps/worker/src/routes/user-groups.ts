import { type Context, Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { audit, buildChanges } from "../lib/audit";
import { badRequest, conflict, notFound } from "../lib/errors";
import { body } from "../lib/validate";
import { userGroupRepository } from "../repos/user-groups";
import { userRepository } from "../repos/users";

const GROUP_COLORS = [
	"#f472b6",
	"#fb923c",
	"#facc15",
	"#4ade80",
	"#22d3ee",
	"#818cf8",
	"#c084fc",
	"#f87171",
	"#a3e635",
	"#2dd4bf",
];

const Color = z.string().regex(/^#[0-9A-Fa-f]{6}$/);
const CreateBody = z.object({
	name: z.string().trim().min(1).max(100),
	description: z.string().max(500).optional(),
	color: Color.optional(),
	memberIds: z.array(z.string()).max(2000).optional(),
});
const UpdateBody = CreateBody.omit({ memberIds: true }).partial();
const MembersBody = z.object({ userIds: z.array(z.string()).max(2000) });

async function requireGroup(c: Context<AppEnv>, id: string) {
	const group = await userGroupRepository.getById(c.get("db"), id);
	if (!group) throw notFound("User group not found");
	return group;
}

async function requireUsers(db: AppEnv["Variables"]["db"], userIds: string[]): Promise<void> {
	const unique = [...new Set(userIds)];
	const found = (await userRepository.getByIds(db, unique)).filter((u) => u.status !== "deleted");
	if (found.length !== unique.length) throw badRequest("One or more user IDs are invalid");
}

export const userGroupsRoutes = new Hono<AppEnv>();

// Group names and sizes are open to every signed-in user: booking and map
// screens show them.
userGroupsRoutes.get("/", async (c) => c.json(await userGroupRepository.getAll(c.get("db"))));

// Open to every signed-in user, as above.
userGroupsRoutes.get("/summaries", async (c) =>
	c.json(await userGroupRepository.getAllSummaries(c.get("db"))),
);

// Open to every signed-in user, as above.
userGroupsRoutes.get("/:id", async (c) => c.json(await requireGroup(c, c.req.param("id"))));

userGroupsRoutes.get("/:id/members", can("view_users"), async (c) => {
	const group = await requireGroup(c, c.req.param("id"));
	return c.json(await userRepository.getByGroupId(c.get("db"), group._id));
});

userGroupsRoutes.post("/", can("manage_user_groups"), async (c) => {
	const db = c.get("db");
	const data = await body(c, CreateBody);
	if (await userGroupRepository.getByName(db, data.name))
		throw conflict("A user group with this name already exists");
	const memberIds = [...new Set(data.memberIds ?? [])];
	await requireUsers(db, memberIds);

	let color = data.color;
	if (!color) {
		const all = await userGroupRepository.getAll(db);
		const used = new Set(all.map((g) => g.color));
		color =
			GROUP_COLORS.find((candidate) => !used.has(candidate)) ??
			GROUP_COLORS[all.length % GROUP_COLORS.length];
	}
	const group = await userGroupRepository.create(db, {
		name: data.name,
		description: data.description,
		color,
	});
	if (memberIds.length > 0) await userRepository.setGroupMembers(db, group._id, memberIds);
	await audit(c, {
		action: "user-group.created",
		category: "user-management",
		resource: { type: "user-group", id: group._id, name: group.name },
	});
	return c.json({ ...group, memberCount: memberIds.length }, 201);
});

userGroupsRoutes.patch("/:id", can("manage_user_groups"), async (c) => {
	const db = c.get("db");
	const data = await body(c, UpdateBody);
	const existing = await requireGroup(c, c.req.param("id"));
	if (data.name && data.name.toLowerCase() !== existing.name.toLowerCase()) {
		if (await userGroupRepository.getByName(db, data.name))
			throw conflict("A user group with this name already exists");
	}
	const group = await userGroupRepository.update(db, existing._id, data);
	if (!group) throw notFound("User group not found");
	await audit(c, {
		action: "user-group.updated",
		category: "user-management",
		resource: { type: "user-group", id: group._id, name: group.name },
		changes: buildChanges(existing, group, ["name", "description", "color"]),
	});
	return c.json(group);
});

userGroupsRoutes.delete("/:id", can("manage_user_groups"), async (c) => {
	const group = await requireGroup(c, c.req.param("id"));
	await userGroupRepository.delete(c.get("db"), group._id);
	await audit(c, {
		action: "user-group.deleted",
		category: "user-management",
		resource: { type: "user-group", id: group._id, name: group.name },
	});
	return c.json({ success: true });
});

userGroupsRoutes.post("/:id/members", can("manage_user_groups"), async (c) => {
	const db = c.get("db");
	const { userIds } = await body(c, MembersBody);
	const group = await requireGroup(c, c.req.param("id"));
	await requireUsers(db, userIds);
	await userRepository.bulkAddToGroup(db, userIds, group._id);
	await audit(c, {
		action: "user-group.members_added",
		category: "user-management",
		resource: { type: "user-group", id: group._id, name: group.name },
		changes: [{ field: "members", from: null, to: userIds }],
	});
	return c.json({ success: true });
});

userGroupsRoutes.put("/:id/members", can("manage_user_groups"), async (c) => {
	const db = c.get("db");
	const { userIds } = await body(c, MembersBody);
	const group = await requireGroup(c, c.req.param("id"));
	await requireUsers(db, userIds);
	await userRepository.setGroupMembers(db, group._id, userIds);
	await audit(c, {
		action: "user-group.members_set",
		category: "user-management",
		resource: { type: "user-group", id: group._id, name: group.name },
		changes: [{ field: "members", from: null, to: userIds.length }],
	});
	return c.json({ success: true });
});

userGroupsRoutes.delete("/:id/members/:userId", can("manage_user_groups"), async (c) => {
	const group = await requireGroup(c, c.req.param("id"));
	await userRepository.removeFromGroup(c.get("db"), c.req.param("userId"), group._id);
	await audit(c, {
		action: "user-group.member_removed",
		category: "user-management",
		resource: { type: "user-group", id: group._id, name: group.name },
		changes: [{ field: "members", from: c.req.param("userId"), to: null }],
	});
	return c.json({ success: true });
});
