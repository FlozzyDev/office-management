import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { users } from "../src/db/schema";
import { api, db, json } from "./helpers";
import { MANAGER, MEMBER, VISITOR, seedPeople } from "./people-fixtures";

describe("user departments", () => {
	it("creates a flat department and counts its live members", async () => {
		const people = await seedPeople();
		const res = await api("/api/user-departments", {
			as: MANAGER,
			body: { name: " Facilities ", description: "Buildings" },
		});
		expect(res.status).toBe(201);
		const dept = await json(res);
		expect(dept).toMatchObject({
			name: "Facilities",
			parentId: null,
			depth: 0,
			path: "Facilities",
			memberCount: 0,
		});
		expect((await api("/api/user-departments", { body: { name: "facilities" } })).status).toBe(409);

		await api(`/api/users/${people.member}`, {
			method: "PATCH",
			body: { departmentId: dept._id },
		});
		await api(`/api/users/${people.visitor}`, {
			method: "PATCH",
			body: { departmentId: dept._id },
		});
		expect((await api("/api/user-departments", { as: VISITOR })).status).toBe(403);
		await db.update(users).set({ status: "deleted" }).where(eq(users.id, people.visitor));

		const list = await json(await api("/api/user-departments", { as: MEMBER }));
		expect(list).toHaveLength(1);
		expect(list[0].memberCount).toBe(1);
		const one = await json(await api(`/api/user-departments/${dept._id}`, { as: MEMBER }));
		expect(one.memberCount).toBe(1);
		expect((await api("/api/user-departments/000000000000000000000abc")).status).toBe(404);
	});

	it("renames and deletes, leaving members without a department", async () => {
		const people = await seedPeople();
		const dept = await json(await api("/api/user-departments", { body: { name: "Sales" } }));
		await api("/api/user-departments", { body: { name: "Legal" } });
		await api(`/api/users/${people.member}`, { method: "PATCH", body: { departmentId: dept._id } });

		const renamed = await json(
			await api(`/api/user-departments/${dept._id}`, {
				method: "PATCH",
				body: { name: "Revenue" },
			}),
		);
		expect(renamed).toMatchObject({ name: "Revenue", path: "Revenue" });
		expect(
			(
				await api(`/api/user-departments/${dept._id}`, {
					method: "PATCH",
					body: { name: "LEGAL" },
				})
			).status,
		).toBe(409);

		expect((await api(`/api/user-departments/${dept._id}`, { method: "DELETE" })).status).toBe(200);
		const [row] = await db.select().from(users).where(eq(users.id, people.member));
		expect(row?.departmentId).toBeNull();
		expect((await api(`/api/user-departments/${dept._id}`, { method: "DELETE" })).status).toBe(404);
	});
});
