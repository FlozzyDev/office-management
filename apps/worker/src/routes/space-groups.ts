import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { audit } from "../lib/audit";
import { badRequest, conflict, notFound } from "../lib/errors";
import { body, query } from "../lib/validate";
import { placeRepository } from "../repos/places";
import { spaceGroupRepository } from "../repos/space-groups";
import { spaceRepository } from "../repos/spaces";
import { AssignmentBody, GroupColorBody } from "./space-schemas";

const CreateBody = z.object({
	place_id: z.string(),
	name: z.string().trim().min(1),
	description: z.string().optional(),
	color: GroupColorBody.optional(),
	memberIds: z.array(z.string()).optional(),
	assignments: z.array(AssignmentBody).optional(),
	restrict_to_assignments: z.boolean().optional(),
});

const UpdateBody = CreateBody.omit({ place_id: true }).partial();
const MembersBody = z.object({ spaceIds: z.array(z.string()) });

export const spaceGroupsRoutes = new Hono<AppEnv>();

spaceGroupsRoutes.get("/", can("view_maps"), async (c) => {
	const { place_id } = query(c, z.object({ place_id: z.string().optional() }));
	const db = c.get("db");
	return c.json(
		place_id
			? await spaceGroupRepository.getByPlaceId(db, place_id)
			: await spaceGroupRepository.getAll(db),
	);
});

spaceGroupsRoutes.get("/:id", can("view_maps"), async (c) => {
	const group = await spaceGroupRepository.getById(c.get("db"), c.req.param("id"));
	if (!group) throw notFound("Group not found");
	return c.json(group);
});

spaceGroupsRoutes.get("/:id/members", can("view_maps"), async (c) =>
	c.json(await spaceRepository.getByGroupId(c.get("db"), c.req.param("id"))),
);

spaceGroupsRoutes.post("/", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const data = await body(c, CreateBody);
	const floor = await placeRepository.getById(db, data.place_id);
	if (!floor || floor.type !== "Floor") throw badRequest("A space group belongs to a floor");
	if (await spaceGroupRepository.getByName(db, data.place_id, data.name))
		throw conflict("A group with this name already exists on this floor");
	const group = await spaceGroupRepository.create(db, data);
	await audit(c, {
		action: "space_group.created",
		category: "places",
		resource: { type: "space_group", id: group._id, name: group.name },
	});
	return c.json(group, 201);
});

spaceGroupsRoutes.patch("/:id", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const data = await body(c, UpdateBody);
	const before = await spaceGroupRepository.getById(db, id);
	if (!before) throw notFound("Group not found");
	if (data.name) {
		const same = await spaceGroupRepository.getByName(db, before.place_id, data.name);
		if (same && same._id !== id)
			throw conflict("A group with this name already exists on this floor");
	}
	const group = await spaceGroupRepository.update(db, id, data);
	if (!group) throw notFound("Group not found");
	await audit(c, {
		action: "space_group.updated",
		category: "places",
		resource: { type: "space_group", id, name: group.name },
	});
	return c.json(group);
});

spaceGroupsRoutes.delete("/:id", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const group = await spaceGroupRepository.getById(db, id);
	if (!group || !(await spaceGroupRepository.delete(db, id))) throw notFound("Group not found");
	await audit(c, {
		action: "space_group.deleted",
		category: "places",
		resource: { type: "space_group", id, name: group.name },
	});
	return c.json({ success: true });
});

spaceGroupsRoutes.post("/:id/members", can("manage_spaces"), async (c) => {
	const { spaceIds } = await body(c, MembersBody);
	const group = await spaceGroupRepository.addMembers(c.get("db"), c.req.param("id"), spaceIds);
	if (!group) throw notFound("Group not found");
	return c.json(group);
});

spaceGroupsRoutes.put("/:id/members", can("manage_spaces"), async (c) => {
	const { spaceIds } = await body(c, MembersBody);
	const group = await spaceGroupRepository.setMembers(c.get("db"), c.req.param("id"), spaceIds);
	if (!group) throw notFound("Group not found");
	return c.json(group);
});

spaceGroupsRoutes.delete("/:id/members/:spaceId", can("manage_spaces"), async (c) => {
	const group = await spaceGroupRepository.removeMember(
		c.get("db"),
		c.req.param("id"),
		c.req.param("spaceId"),
	);
	if (!group) throw notFound("Group not found");
	return c.json(group);
});
