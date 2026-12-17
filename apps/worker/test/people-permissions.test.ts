import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { userDailyStatus, userFollows, users } from "../src/db/schema";
import { api, db, json } from "./helpers";
import { MEMBER, png, roleId, seedPeople } from "./people-fixtures";

async function seedTargets() {
	const people = await seedPeople();
	const group = await json(await api("/api/user-groups", { body: { name: "G" } }));
	const dept = await json(await api("/api/user-departments", { body: { name: "D" } }));
	const role = await json(await api("/api/roles", { body: { name: "R", permissions: [] } }));
	const preview = await json(
		await api("/api/users/import/preview", { body: { csv: "email\nnew@example.com\n" } }),
	);
	return { people, group, dept, role, importId: preview.import_id as string };
}

describe("people permissions", () => {
	it("answers 403 on every write route for a plain member", async () => {
		const { people, group, dept, role, importId } = await seedTargets();
		const other = people.visitor;
		const writes: [string, string, unknown?][] = [
			["POST", "/api/users", { email: "x@example.com" }],
			["PATCH", `/api/users/${other}`, { title: "x" }],
			["PATCH", `/api/users/${people.member}`, { roleId: await roleId("Owner") }],
			["DELETE", `/api/users/${other}`],
			["POST", "/api/users/bulk/suspend", { userIds: [other] }],
			["POST", "/api/users/bulk/delete", { userIds: [other] }],
			["POST", "/api/users/bulk/role", { userIds: [other], roleId: role._id }],
			["POST", "/api/users/bulk/group/add", { userIds: [other], groupId: group._id }],
			["POST", "/api/users/bulk/group/remove", { userIds: [other], groupId: group._id }],
			["POST", `/api/users/${other}/avatar`, png()],
			["POST", `/api/users/${other}/avatar/preset`, { presetId: "owl-white-fedora" }],
			["DELETE", `/api/users/${other}/avatar`],
			["GET", "/api/users/import/template"],
			["POST", "/api/users/import/preview", { csv: "email\na@example.com\n" }],
			["GET", `/api/users/import/${importId}/errors`],
			["POST", `/api/users/import/${importId}/apply`, {}],
			["POST", "/api/roles", { name: "x", permissions: [] }],
			["PATCH", `/api/roles/${role._id}`, { name: "y" }],
			["DELETE", `/api/roles/${role._id}`],
			["POST", "/api/user-groups", { name: "x" }],
			["PATCH", `/api/user-groups/${group._id}`, { name: "y" }],
			["DELETE", `/api/user-groups/${group._id}`],
			["POST", `/api/user-groups/${group._id}/members`, { userIds: [people.member] }],
			["PUT", `/api/user-groups/${group._id}/members`, { userIds: [people.member] }],
			["DELETE", `/api/user-groups/${group._id}/members/${people.member}`],
			["POST", "/api/user-departments", { name: "x" }],
			["PATCH", `/api/user-departments/${dept._id}`, { name: "y" }],
			["DELETE", `/api/user-departments/${dept._id}`],
			["GET", "/api/roles"],
			["GET", "/api/audit-logs"],
		];
		for (const [method, path, body] of writes) {
			const res = await api(path, { method, body, as: MEMBER });
			expect(res.status, `${method} ${path}`).toBe(403);
		}

		const [visitor] = await db.select().from(users).where(eq(users.id, other));
		expect(visitor).toMatchObject({ status: "active", title: null, avatar: null });
		expect((await json(await api("/api/me", { as: MEMBER }))).role.name).toBe("Member");
		expect(await json(await api("/api/user-groups"))).toHaveLength(1);
		expect(await json(await api("/api/user-departments"))).toHaveLength(1);
		expect((await json(await api("/api/users?paginated=true"))).total).toBe(5);
	});

	it("lets a member use the self-service and directory routes", async () => {
		const { people, group } = await seedTargets();
		const ok: [string, string, unknown?][] = [
			["GET", "/api/me"],
			["PATCH", "/api/me", { firstName: "Mo" }],
			["PATCH", "/api/me/theme", { themeMode: "dark" }],
			["PATCH", "/api/me/week-start-day", { weekStartDay: "monday" }],
			["POST", "/api/me/complete-onboarding"],
			["POST", "/api/me/avatar", png()],
			["POST", "/api/me/avatar/preset", { presetId: "owl-white-fedora" }],
			["DELETE", "/api/me/avatar"],
			["POST", `/api/users/${people.member}/avatar/preset`, { presetId: "fox-plaidscarf" }],
			["GET", "/api/users/me/favorites"],
			["PUT", "/api/users/me/favorites", { placeId: "p" }],
			["GET", "/api/users/me/following"],
			["PUT", `/api/users/me/following/${people.admin}`],
			["DELETE", `/api/users/me/following/${people.admin}`],
			["GET", "/api/users/me/status?date=2027-03-01"],
			["GET", "/api/users/me/status/range?start=2027-03-01&end=2027-03-07"],
			["GET", "/api/users/me/status/defaults"],
			["PUT", "/api/users/me/status/defaults", { monday: "remote" }],
			["PUT", "/api/users/me/status/2027-03-01", { status: "remote" }],
			["DELETE", "/api/users/me/status/2027-03-01"],
			["GET", "/api/users/whos-in?start=2027-03-01&end=2027-03-01"],
			["GET", "/api/users"],
			["GET", `/api/users/${people.admin}`],
			["POST", "/api/users/batch", { ids: [people.admin] }],
			["GET", "/api/user-groups"],
			["GET", `/api/user-groups/${group._id}/members`],
			["GET", "/api/user-departments"],
			["GET", "/api/avatar-presets"],
		];
		for (const [method, path, body] of ok) {
			const res = await api(path, { method, body, as: MEMBER });
			expect(res.status, `${method} ${path}`).toBe(200);
		}
	});

	it("keeps self-service routes to the caller's own records", async () => {
		const { people } = await seedTargets();
		// Follows and statuses are always the caller's, whatever the body says.
		await api(`/api/users/me/following/${people.manager}`, {
			as: MEMBER,
			method: "PUT",
			body: { userId: people.admin },
		});
		expect(await db.select().from(userFollows)).toEqual([
			{ userId: people.member, followedUserId: people.manager },
		]);
		await api("/api/users/me/status/2027-03-02", {
			as: MEMBER,
			method: "PUT",
			body: { status: "ooo", userId: people.admin },
		});
		const statuses = await db.select().from(userDailyStatus);
		expect(statuses.map((s) => s.userId)).toEqual([people.member]);

		// /api/me edits only the caller.
		await api("/api/me", {
			as: MEMBER,
			method: "PATCH",
			body: { name: "Renamed", _id: people.admin },
		});
		const [admin] = await db.select().from(users).where(eq(users.id, people.admin));
		expect(admin?.name).not.toBe("Renamed");

		// A member's own profile is changed through /api/me, not the admin route.
		expect(
			(
				await api(`/api/users/${people.member}`, {
					as: MEMBER,
					method: "PATCH",
					body: { title: "Self-promoted" },
				})
			).status,
		).toBe(403);
		// Another user's avatar is out of reach, and a missing one does not leak.
		expect(
			(await api("/api/users/000000000000000000000abc/avatar", { as: MEMBER, method: "DELETE" }))
				.status,
		).toBe(403);
	});
});
