import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { userGroupMembers, users } from "../src/db/schema";
import { api, db, json } from "./helpers";
import { MANAGER, MEMBER, VISITOR, seedPeople } from "./people-fixtures";

async function createGroup(body: Record<string, unknown>, as?: string) {
	return api("/api/user-groups", { body, as });
}

describe("user groups", () => {
	it("creates a group with members and picks an unused colour", async () => {
		const people = await seedPeople();
		const res = await createGroup({ name: "Design", memberIds: [people.member, people.member] });
		expect(res.status).toBe(201);
		const design = await json(res);
		expect(design).toMatchObject({ name: "Design", memberCount: 1, source: "manual" });
		expect(design.color).toMatch(/^#[0-9a-f]{6}$/);
		const ops = await json(await createGroup({ name: "Ops" }));
		expect(ops.color).not.toBe(design.color);
		expect((await createGroup({ name: "design" })).status).toBe(409);
		expect(
			(await createGroup({ name: "Bad", memberIds: ["000000000000000000000abc"] })).status,
		).toBe(400);
		expect((await createGroup({ name: "Bad", color: "red" })).status).toBe(400);

		const list = await json(await api("/api/user-groups", { as: VISITOR }));
		expect(list.map((g: any) => [g.name, g.memberCount])).toEqual([
			["Design", 1],
			["Ops", 0],
		]);
		const summaries = await json(await api("/api/user-groups/summaries", { as: VISITOR }));
		expect(Object.keys(summaries[0]).sort()).toEqual(["_id", "memberCount", "name"]);
		expect((await api(`/api/user-groups/${ops._id}`, { as: VISITOR })).status).toBe(200);
	});

	it("adds, replaces and removes members through user_group_members", async () => {
		const people = await seedPeople();
		const group = await json(await createGroup({ name: "Floor 2" }));
		const path = `/api/user-groups/${group._id}/members`;
		await api(path, { body: { userIds: [people.member, people.manager] } });
		await api(path, { body: { userIds: [people.member] } });
		const memberIds = async () =>
			(await db.select().from(userGroupMembers).where(eq(userGroupMembers.groupId, group._id)))
				.map((r) => r.userId)
				.sort();
		expect(await memberIds()).toEqual([people.member, people.manager].sort());

		await api(path, { method: "PUT", body: { userIds: [people.visitor] } });
		expect(await memberIds()).toEqual([people.visitor]);
		expect(
			(await api(path, { method: "PUT", body: { userIds: ["000000000000000000000abc"] } })).status,
		).toBe(400);

		await api(`${path}/${people.visitor}`, { method: "DELETE" });
		expect(await memberIds()).toEqual([]);

		await api(path, { body: { userIds: [people.member] } });
		const members = await json(await api(path, { as: MEMBER }));
		expect(members.map((u: any) => u._id)).toEqual([people.member]);
		expect((await api(path, { as: VISITOR })).status).toBe(403);
		const me = await json(await api("/api/me", { as: MEMBER }));
		expect(me.user.groupIds).toEqual([group._id]);
	});

	it("renames and deletes a group, dropping its memberships and primary group", async () => {
		const people = await seedPeople();
		const group = await json(await createGroup({ name: "Temp", memberIds: [people.member] }));
		await db.update(users).set({ primaryGroupId: group._id }).where(eq(users.id, people.member));
		const renamed = await json(
			await api(`/api/user-groups/${group._id}`, {
				method: "PATCH",
				body: { name: "Interns", color: "#000000" },
			}),
		);
		expect(renamed).toMatchObject({ name: "Interns", color: "#000000" });
		await createGroup({ name: "Other" });
		expect(
			(await api(`/api/user-groups/${group._id}`, { method: "PATCH", body: { name: "other" } }))
				.status,
		).toBe(409);

		expect((await api(`/api/user-groups/${group._id}`, { method: "DELETE" })).status).toBe(200);
		expect((await api(`/api/user-groups/${group._id}`)).status).toBe(404);
		expect(await db.select().from(userGroupMembers)).toEqual([]);
		const [row] = await db.select().from(users).where(eq(users.id, people.member));
		expect(row?.primaryGroupId).toBeNull();
	});

	it("needs manage_user_groups for every change, also through a user's profile", async () => {
		const people = await seedPeople();
		const group = await json(await createGroup({ name: "Locked" }));
		// A Site Manager manages users but not groups.
		expect((await createGroup({ name: "Mine" }, MANAGER)).status).toBe(403);
		expect(
			(
				await api(`/api/users/${people.member}`, {
					as: MANAGER,
					method: "PATCH",
					body: { groupIds: [group._id] },
				})
			).status,
		).toBe(403);
		expect(
			(
				await api("/api/users/bulk/group/add", {
					as: MANAGER,
					body: { userIds: [people.member], groupId: group._id },
				})
			).status,
		).toBe(403);
		// Sending the same groups back with other edits is fine.
		const edit = await api(`/api/users/${people.member}`, {
			as: MANAGER,
			method: "PATCH",
			body: { title: "Clerk", groupIds: [] },
		});
		expect(edit.status).toBe(200);
		expect(await db.select().from(userGroupMembers)).toEqual([]);
	});
});
