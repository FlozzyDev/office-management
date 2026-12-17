import { PERMISSIONS } from "@app/core-domain";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can, canAny } from "../auth/middleware";
import { audit, buildChanges } from "../lib/audit";
import { conflict, forbidden, notFound } from "../lib/errors";
import { body } from "../lib/validate";
import { roleRepository } from "../repos/roles";
import { holdsAll } from "../services/role-rules";

const CreateBody = z.object({
	name: z.string().trim().min(1).max(100),
	description: z.string().max(500).optional(),
	permissions: z.array(z.enum(PERMISSIONS)),
	isDefault: z.boolean().optional(),
});
const UpdateBody = CreateBody.partial();

// Reading roles needs manage_users (to pick a role for someone) or manage_roles.
const canReadRoles = canAny("manage_users", "manage_roles");

export const rolesRoutes = new Hono<AppEnv>();

rolesRoutes.get("/", canReadRoles, async (c) => c.json(await roleRepository.getAll(c.get("db"))));

rolesRoutes.get("/summaries", canReadRoles, async (c) =>
	c.json(await roleRepository.getAllSummaries(c.get("db"))),
);

rolesRoutes.get("/permissions", canReadRoles, (c) => c.json(PERMISSIONS));

rolesRoutes.get("/:id", canReadRoles, async (c) => {
	const role = await roleRepository.getById(c.get("db"), c.req.param("id"));
	if (!role) throw notFound("Role not found");
	return c.json(role);
});

rolesRoutes.post("/", can("manage_roles"), async (c) => {
	const db = c.get("db");
	const data = await body(c, CreateBody);
	if (!holdsAll(c.get("actor"), data.permissions))
		throw forbidden("Cannot grant a permission you do not have");
	if (await roleRepository.getByName(db, data.name))
		throw conflict("A role with this name already exists");
	const role = await roleRepository.create(db, data);
	await audit(c, {
		action: "role.created",
		category: "user-management",
		resource: { type: "role", id: role._id, name: role.name },
	});
	return c.json(role, 201);
});

rolesRoutes.patch("/:id", can("manage_roles"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const data = await body(c, UpdateBody);
	const existing = await roleRepository.getById(db, id);
	if (!existing) throw notFound("Role not found");
	if (existing.isSystem && (data.name !== undefined || data.permissions !== undefined))
		throw forbidden("Cannot modify name or permissions of system roles");
	if (existing.isOwner && data.isDefault) throw forbidden("The Owner role cannot be the default");
	if (data.isDefault === false && existing.isDefault)
		throw conflict("Make another role the default instead");
	if (data.isDefault && !holdsAll(c.get("actor"), existing.permissions))
		throw forbidden("Cannot grant a permission you do not have");
	if (data.permissions) {
		// Editing a role changes what its holders can do, so both the old and
		// the new permission sets must be within the editor's own.
		if (!holdsAll(c.get("actor"), [...data.permissions, ...existing.permissions]))
			throw forbidden("Cannot grant a permission you do not have");
	}
	if (data.name && data.name.toLowerCase() !== existing.name.toLowerCase()) {
		if (await roleRepository.getByName(db, data.name))
			throw conflict("A role with this name already exists");
	}
	const role = await roleRepository.update(db, id, data);
	if (!role) throw notFound("Role not found");
	await audit(c, {
		action: "role.updated",
		category: "user-management",
		resource: { type: "role", id, name: role.name },
		changes: buildChanges(existing, role, ["name", "description", "permissions", "isDefault"]),
	});
	return c.json(role);
});

rolesRoutes.delete("/:id", can("manage_roles"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const role = await roleRepository.getById(db, id);
	if (!role) throw notFound("Role not found");
	if (role.isSystem) throw forbidden("Cannot delete system roles");
	if (role.isDefault) throw conflict("Make another role the default first");
	const holders = await roleRepository.countUsersWithRole(db, id);
	if (holders > 0) throw conflict(`Cannot delete role: ${holders} users are assigned this role`);
	await roleRepository.delete(db, id);
	await audit(c, {
		action: "role.deleted",
		category: "user-management",
		resource: { type: "role", id, name: role.name },
	});
	return c.json({ success: true });
});
