import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { spaces } from "../src/db/schema";
import { spaceGroupRepository } from "../src/repos/space-groups";
import { MEMBER, ROOM_TYPE, seedSpace, seedSpaceGroup, seedTree } from "./fixtures";
import { api, db, json } from "./helpers";

const COLOR = "#C0A878";

async function members(groupId: string): Promise<string[]> {
	return (await json(await api(`/api/space-groups/${groupId}`))).memberIds;
}

describe("space groups", () => {
	it("creates a group and lists it by floor", async () => {
		const { floor, building } = await seedTree();
		const floor2 = await json(
			await api("/api/places", { body: { name: "2", type: "Floor", parent_id: building._id } }),
		);
		const res = await api("/api/space-groups", {
			body: { place_id: floor._id, name: "Sales Pod", description: "West side", color: COLOR },
		});
		expect(res.status).toBe(201);
		const group = await json(res);
		expect(group).toMatchObject({
			place_id: floor._id,
			name: "Sales Pod",
			description: "West side",
			color: COLOR,
			memberIds: [],
			assignments: [],
			restrict_to_assignments: false,
		});
		await seedSpaceGroup(floor2._id, "Other");

		expect(await json(await api("/api/space-groups"))).toHaveLength(2);
		const onFloor = await json(await api(`/api/space-groups?place_id=${floor._id}`));
		expect(onFloor.map((g: any) => g._id)).toEqual([group._id]);
		expect((await api("/api/space-groups/000000000000000000000000")).status).toBe(404);
	});

	it("rejects a bad colour, a place that is not a floor and a duplicate name", async () => {
		const { floor, building } = await seedTree();
		const post = (body: Record<string, unknown>) => api("/api/space-groups", { body });
		expect((await post({ place_id: floor._id, name: "A", color: "#123456" })).status).toBe(400);
		expect((await post({ place_id: building._id, name: "A" })).status).toBe(400);
		expect((await post({ place_id: floor._id, name: "" })).status).toBe(400);

		const first = await seedSpaceGroup(floor._id, "Sales Pod");
		expect((await post({ place_id: floor._id, name: "sales pod" })).status).toBe(409);
		const second = await seedSpaceGroup(floor._id, "Other");
		const rename = await api(`/api/space-groups/${second._id}`, {
			method: "PATCH",
			body: { name: "Sales Pod" },
		});
		expect(rename.status).toBe(409);
		const same = await api(`/api/space-groups/${first._id}`, {
			method: "PATCH",
			body: { name: "Sales Pod", description: "x" },
		});
		expect(same.status).toBe(200);
	});

	it("derives memberIds from the spaces, in floor order", async () => {
		const { floor } = await seedTree();
		const a = await seedSpace(floor._id);
		const b = await seedSpace(floor._id);
		const room = await seedSpace(floor._id, { space_type_id: ROOM_TYPE });
		const group = await seedSpaceGroup(floor._id, "Pod", { memberIds: [b._id, a._id] });
		expect(group.memberIds).toEqual([a._id, b._id]);

		const added = await json(
			await api(`/api/space-groups/${group._id}/members`, { body: { spaceIds: [room._id] } }),
		);
		expect(added.memberIds.sort()).toEqual([a._id, b._id, room._id].sort());
		expect((await json(await api(`/api/spaces/${room._id}`))).groupId).toBe(group._id);

		const listed = await json(await api(`/api/space-groups/${group._id}/members`));
		expect(listed.map((s: any) => s._id).sort()).toEqual([a._id, b._id, room._id].sort());
	});

	it("moves a space out of its old group when it joins another", async () => {
		const { floor } = await seedTree();
		const a = await seedSpace(floor._id);
		const b = await seedSpace(floor._id);
		const one = await seedSpaceGroup(floor._id, "One", { memberIds: [a._id, b._id] });
		const two = await seedSpaceGroup(floor._id, "Two");
		await api(`/api/space-groups/${two._id}/members`, { body: { spaceIds: [a._id] } });
		expect(await members(one._id)).toEqual([b._id]);
		expect(await members(two._id)).toEqual([a._id]);
	});

	it("replaces and removes members", async () => {
		const { floor } = await seedTree();
		const a = await seedSpace(floor._id);
		const b = await seedSpace(floor._id);
		const c = await seedSpace(floor._id);
		const group = await seedSpaceGroup(floor._id, "Pod", { memberIds: [a._id, b._id] });

		const set = await api(`/api/space-groups/${group._id}/members`, {
			method: "PUT",
			body: { spaceIds: [b._id, c._id] },
		});
		expect((await json(set)).memberIds).toEqual([b._id, c._id]);
		expect((await json(await api(`/api/spaces/${a._id}`))).groupId).toBeNull();

		const removed = await api(`/api/space-groups/${group._id}/members/${b._id}`, {
			method: "DELETE",
		});
		expect((await json(removed)).memberIds).toEqual([c._id]);

		const viaPatch = await api(`/api/space-groups/${group._id}`, {
			method: "PATCH",
			body: { memberIds: [] },
		});
		expect((await json(viaPatch)).memberIds).toEqual([]);
		expect(
			(
				await api("/api/space-groups/000000000000000000000000/members", {
					method: "PUT",
					body: { spaceIds: [] },
				})
			).status,
		).toBe(404);
	});

	it("only takes live spaces of its own floor", async () => {
		const { floor, building } = await seedTree();
		const floor2 = await json(
			await api("/api/places", { body: { name: "2", type: "Floor", parent_id: building._id } }),
		);
		const here = await seedSpace(floor._id);
		const gone = await seedSpace(floor._id);
		const elsewhere = await seedSpace(floor2._id);
		await api(`/api/spaces/${gone._id}`, { method: "DELETE" });
		const group = await seedSpaceGroup(floor._id, "Pod");
		const res = await api(`/api/space-groups/${group._id}/members`, {
			body: { spaceIds: [here._id, gone._id, elsewhere._id] },
		});
		expect((await json(res)).memberIds).toEqual([here._id]);

		const viaSpace = await api(`/api/spaces/${elsewhere._id}`, {
			method: "PATCH",
			body: { groupId: group._id },
		});
		expect(viaSpace.status).toBe(400);
	});

	it("stores assignments and gives their dates back as dates", async () => {
		const { floor } = await seedTree();
		const group = await seedSpaceGroup(floor._id, "Leads", {
			restrict_to_assignments: true,
			assignments: [
				{
					assignment_id: "a1",
					label: "Leadership",
					start_date: "2026-01-01T00:00:00.000Z",
					user_ids: [],
					user_group_ids: ["ug1"],
					user_department_ids: [],
				},
			],
		});
		expect(group.restrict_to_assignments).toBe(true);
		expect(group.assignments[0].start_date).toBe("2026-01-01T00:00:00.000Z");
		const entity = await spaceGroupRepository.getById(db, group._id);
		expect(entity?.assignments[0]?.start_date).toBeInstanceOf(Date);
		expect(entity?.assignments[0]?.end_date).toBeUndefined();
	});

	it("deleting a group leaves its spaces ungrouped", async () => {
		const { floor } = await seedTree();
		const a = await seedSpace(floor._id);
		const group = await seedSpaceGroup(floor._id, "Pod", { memberIds: [a._id] });
		expect((await api(`/api/space-groups/${group._id}`, { method: "DELETE" })).status).toBe(200);
		const [row] = await db.select().from(spaces).where(eq(spaces.id, a._id));
		expect(row?.groupId).toBeNull();
		expect(row?.deletedAt).toBeNull();
		expect((await api(`/api/space-groups/${group._id}`, { method: "DELETE" })).status).toBe(404);
	});

	it("lets a member read groups", async () => {
		const { floor } = await seedTree();
		const group = await seedSpaceGroup(floor._id, "Pod");
		expect((await api("/api/space-groups", { as: MEMBER })).status).toBe(200);
		expect((await api(`/api/space-groups/${group._id}/members`, { as: MEMBER })).status).toBe(200);
	});
});
