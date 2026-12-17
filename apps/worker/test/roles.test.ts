import { describe, expect, it } from "vitest";
import { api, json } from "./helpers";
import { ADMIN, MANAGER, MEMBER, roleId, seedPeople } from "./people-fixtures";

async function createRole(body: Record<string, unknown>, as?: string) {
	return api("/api/roles", { body, as });
}

describe("roles", () => {
	it("lists the system roles to anyone who manages users or roles", async () => {
		await seedPeople();
		const list = await json(await api("/api/roles", { as: MANAGER }));
		expect(list.map((r: any) => r.name)).toEqual(
			expect.arrayContaining(["Owner", "Organization Admin", "Site Manager", "Member", "Visitor"]),
		);
		const summaries = await json(await api("/api/roles/summaries", { as: ADMIN }));
		expect(summaries[0]).toHaveProperty("permissionCount");
		expect(await json(await api("/api/roles/permissions", { as: MANAGER }))).toContain(
			"manage_users",
		);
		const member = await roleId("Member");
		expect((await json(await api(`/api/roles/${member}`, { as: MANAGER }))).name).toBe("Member");
		expect((await api("/api/roles/000000000000000000000abc")).status).toBe(404);
		expect((await api("/api/roles", { as: MEMBER })).status).toBe(403);
	});

	it("creates, renames and deletes a custom role", async () => {
		await seedPeople();
		const res = await createRole({
			name: "Front desk",
			permissions: ["view_users", "book_spaces"],
		});
		expect(res.status).toBe(201);
		const role = await json(res);
		expect(role).toMatchObject({ name: "Front desk", isSystem: false, isDefault: false });
		expect((await createRole({ name: "front DESK", permissions: [] })).status).toBe(409);
		expect((await createRole({ name: "Bad", permissions: ["fly"] })).status).toBe(400);

		const renamed = await json(
			await api(`/api/roles/${role._id}`, { method: "PATCH", body: { name: "Reception" } }),
		);
		expect(renamed.name).toBe("Reception");
		expect(
			(await api(`/api/roles/${role._id}`, { method: "PATCH", body: { name: "Member" } })).status,
		).toBe(409);
		expect((await api(`/api/roles/${role._id}`, { method: "DELETE" })).status).toBe(200);
		expect((await api(`/api/roles/${role._id}`)).status).toBe(404);
	});

	it("protects system roles and the default role", async () => {
		await seedPeople();
		const member = await roleId("Member");
		const owner = await roleId("Owner");
		expect(
			(await api(`/api/roles/${member}`, { method: "PATCH", body: { permissions: [] } })).status,
		).toBe(403);
		expect(
			(await api(`/api/roles/${member}`, { method: "PATCH", body: { name: "People" } })).status,
		).toBe(403);
		expect((await api(`/api/roles/${member}`, { method: "DELETE" })).status).toBe(403);
		expect(
			(await api(`/api/roles/${owner}`, { method: "PATCH", body: { isDefault: true } })).status,
		).toBe(403);
		expect(
			(await api(`/api/roles/${member}`, { method: "PATCH", body: { isDefault: false } })).status,
		).toBe(409);
		const described = await json(
			await api(`/api/roles/${member}`, { method: "PATCH", body: { description: "Staff" } }),
		);
		expect(described.description).toBe("Staff");
	});

	it("moves the default flag and refuses to delete a role in use or the default", async () => {
		const people = await seedPeople();
		const custom = await json(
			await createRole({ name: "Guest", permissions: ["book_spaces"], isDefault: true }),
		);
		const roles = await json(await api("/api/roles"));
		expect(roles.filter((r: any) => r.isDefault).map((r: any) => r._id)).toEqual([custom._id]);
		expect((await api(`/api/roles/${custom._id}`, { method: "DELETE" })).status).toBe(409);

		await api(`/api/roles/${await roleId("Member")}`, {
			method: "PATCH",
			body: { isDefault: true },
		});
		await api("/api/users/bulk/role", { body: { userIds: [people.member], roleId: custom._id } });
		const res = await api(`/api/roles/${custom._id}`, { method: "DELETE" });
		expect(res.status).toBe(409);
		expect((await json(res)).error).toMatch(/1 users/);
	});

	it("never lets a role grant what its editor lacks", async () => {
		await seedPeople();
		// An Organization Admin has every permission except manage_organization.
		expect(
			(await createRole({ name: "Boss", permissions: ["manage_organization"] }, ADMIN)).status,
		).toBe(403);
		const ok = await createRole({ name: "Helpers", permissions: ["view_users"] }, ADMIN);
		expect(ok.status).toBe(201);
		const helpers = await json(ok);
		expect(
			(
				await api(`/api/roles/${helpers._id}`, {
					as: ADMIN,
					method: "PATCH",
					body: { permissions: ["view_users", "manage_organization"] },
				})
			).status,
		).toBe(403);

		// A role the owner made with more than the admin holds cannot be edited by the admin.
		const strong = await json(
			await createRole({ name: "Strong", permissions: ["manage_organization"] }),
		);
		expect(
			(
				await api(`/api/roles/${strong._id}`, {
					as: ADMIN,
					method: "PATCH",
					body: { permissions: [] },
				})
			).status,
		).toBe(403);
		expect(
			(
				await api(`/api/roles/${strong._id}`, {
					as: ADMIN,
					method: "PATCH",
					body: { isDefault: true },
				})
			).status,
		).toBe(403);
		// A Site Manager may read roles but not change them.
		expect((await createRole({ name: "X", permissions: [] }, MANAGER)).status).toBe(403);
	});
});
