import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { audit, buildChanges } from "../lib/audit";
import { conflict, notFound } from "../lib/errors";
import { body } from "../lib/validate";
import { userDepartmentRepository } from "../repos/user-departments";
import { userRepository } from "../repos/users";

const CreateBody = z.object({
	name: z.string().trim().min(1).max(200),
	description: z.string().max(500).optional(),
});
const UpdateBody = CreateBody.partial();

export const userDepartmentsRoutes = new Hono<AppEnv>();

userDepartmentsRoutes.get("/", can("view_users"), async (c) => {
	const db = c.get("db");
	const [departments, counts] = await Promise.all([
		userDepartmentRepository.getAll(db),
		userRepository.countByDepartment(db),
	]);
	return c.json(departments.map((d) => ({ ...d, memberCount: counts.get(d._id) ?? 0 })));
});

userDepartmentsRoutes.get("/:id", can("view_users"), async (c) => {
	const db = c.get("db");
	const department = await userDepartmentRepository.getById(db, c.req.param("id"));
	if (!department) throw notFound("Department not found");
	const counts = await userRepository.countByDepartment(db);
	return c.json({ ...department, memberCount: counts.get(department._id) ?? 0 });
});

userDepartmentsRoutes.post("/", can("manage_users"), async (c) => {
	const db = c.get("db");
	const data = await body(c, CreateBody);
	if (await userDepartmentRepository.getByName(db, data.name))
		throw conflict("A department with this name already exists");
	const department = await userDepartmentRepository.create(db, data);
	await audit(c, {
		action: "user-department.created",
		category: "user-management",
		resource: { type: "user-department", id: department._id, name: department.name },
	});
	return c.json({ ...department, memberCount: 0 }, 201);
});

userDepartmentsRoutes.patch("/:id", can("manage_users"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const data = await body(c, UpdateBody);
	const existing = await userDepartmentRepository.getById(db, id);
	if (!existing) throw notFound("Department not found");
	if (data.name && data.name.toLowerCase() !== existing.name.toLowerCase()) {
		if (await userDepartmentRepository.getByName(db, data.name))
			throw conflict("A department with this name already exists");
	}
	const department = await userDepartmentRepository.update(db, id, data);
	if (!department) throw notFound("Department not found");
	await audit(c, {
		action: "user-department.updated",
		category: "user-management",
		resource: { type: "user-department", id, name: department.name },
		changes: buildChanges(existing, department, ["name", "description"]),
	});
	return c.json(department);
});

userDepartmentsRoutes.delete("/:id", can("manage_users"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const department = await userDepartmentRepository.getById(db, id);
	if (!department) throw notFound("Department not found");
	await userDepartmentRepository.delete(db, id);
	await audit(c, {
		action: "user-department.deleted",
		category: "user-management",
		resource: { type: "user-department", id, name: department.name },
	});
	return c.json({ success: true });
});
