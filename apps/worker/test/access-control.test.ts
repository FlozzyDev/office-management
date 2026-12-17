import type { Assignment, Space, SpaceGroup } from "@app/core-domain";
import { describe, expect, it } from "vitest";
import { places, userDepartments, userGroupMembers, userGroups, users } from "../src/db/schema";
import { resolveUserAccessContext } from "../src/repos/space-access";
import { spaceRepository } from "../src/repos/spaces";
import {
	type UserAccessContext,
	evaluateSpaceAccess,
	getRestrictingAssignments,
} from "../src/services/access-control";
import { canUserBookSpace, getSpaceAccessType } from "../src/services/space-access";
import { MEMBER, seedSpace, seedSpaceGroup, seedTree, seedUser } from "./fixtures";
import { api, db, json } from "./helpers";
import { eq } from "drizzle-orm";

const USER_ID = "user-1";
const NOW = new Date("2026-07-07T10:00:00Z");

function makeAssignment(overrides: Partial<Assignment> = {}): Assignment {
	return {
		assignment_id: "a-1",
		user_ids: [],
		user_group_ids: [],
		user_department_ids: [],
		...overrides,
	};
}

function makeSpace(overrides: Partial<Space> = {}): Space {
	return {
		_id: "space-1",
		place_id: "floor-1",
		space_type_id: "type-1",
		orderKey: "a0",
		label: "D-001",
		groupId: null,
		capacity: null,
		slots: 1,
		amenity_ids: [],
		is_reservable: true,
		assignments: [],
		restrict_to_assignments: true,
		is_active: true,
		qr_version: 0,
		created_at: NOW,
		updated_at: NOW,
		...overrides,
	};
}

function makeGroup(assignments: Assignment[], restrict = true): SpaceGroup {
	return {
		_id: "group-1",
		place_id: "floor-1",
		name: "Executive Desks",
		description: "",
		memberIds: ["space-1"],
		assignments,
		restrict_to_assignments: restrict,
		created_at: NOW,
		updated_at: NOW,
	};
}

function ctx(overrides: Partial<UserAccessContext> = {}): UserAccessContext {
	return { userId: USER_ID, groupIds: [], departmentIds: [], ...overrides };
}

describe("evaluateSpaceAccess", () => {
	it("allows open spaces", () => {
		expect(evaluateSpaceAccess(makeSpace(), null, ctx(), NOW)).toEqual({
			allowed: true,
			accessType: "open",
		});
	});

	it("treats assignments as informational when the restrict flag is off", () => {
		const space = makeSpace({
			restrict_to_assignments: false,
			assignments: [makeAssignment({ user_group_ids: ["ug-sales"] })],
		});
		expect(evaluateSpaceAccess(space, null, ctx(), NOW)).toEqual({
			allowed: true,
			accessType: "open",
		});
		const group = makeGroup([makeAssignment({ user_group_ids: ["ug-sales"] })], false);
		expect(
			evaluateSpaceAccess(
				makeSpace({ restrict_to_assignments: false, groupId: group._id }),
				group,
				ctx(),
				NOW,
			).allowed,
		).toBe(true);
	});

	it("gates each level's assignments on its own restrict flag", () => {
		const group = makeGroup([makeAssignment({ user_group_ids: ["ug-leadership"] })], true);
		const space = makeSpace({
			restrict_to_assignments: false,
			groupId: group._id,
			assignments: [makeAssignment({ assignment_id: "a-2", user_ids: [USER_ID] })],
		});
		expect(evaluateSpaceAccess(space, group, ctx(), NOW).allowed).toBe(false);
		expect(
			evaluateSpaceAccess(space, group, ctx({ groupIds: ["ug-leadership"] }), NOW).allowed,
		).toBe(true);
		expect(getRestrictingAssignments(space, group)).toHaveLength(1);
	});

	it("rejects spaces that are not reservable or not active", () => {
		expect(evaluateSpaceAccess(makeSpace({ is_reservable: false }), null, ctx(), NOW).allowed).toBe(
			false,
		);
		expect(evaluateSpaceAccess(makeSpace({ is_active: false }), null, ctx(), NOW).allowed).toBe(
			false,
		);
	});

	it("matches a direct user assignment", () => {
		const space = makeSpace({ assignments: [makeAssignment({ user_ids: [USER_ID] })] });
		expect(evaluateSpaceAccess(space, null, ctx(), NOW)).toEqual({
			allowed: true,
			accessType: "assignment",
		});
	});

	it("matches user-group membership", () => {
		const space = makeSpace({ assignments: [makeAssignment({ user_group_ids: ["ug-1"] })] });
		expect(evaluateSpaceAccess(space, null, ctx({ groupIds: ["ug-1"] }), NOW).allowed).toBe(true);
		const denied = evaluateSpaceAccess(space, null, ctx({ groupIds: ["ug-other"] }), NOW);
		expect(denied.allowed).toBe(false);
		expect(denied.reason).toBe("You are not assigned to this space");
	});

	it("matches a department through its ancestors", () => {
		const space = makeSpace({
			assignments: [makeAssignment({ user_department_ids: ["dept-sales"] })],
		});
		const salesWest = ctx({ departmentIds: ["dept-sales-west", "dept-sales"] });
		expect(evaluateSpaceAccess(space, null, salesWest, NOW).allowed).toBe(true);
		expect(
			evaluateSpaceAccess(space, null, ctx({ departmentIds: ["dept-eng"] }), NOW).allowed,
		).toBe(false);
	});

	it("respects assignment date windows", () => {
		const past = makeAssignment({
			user_ids: [USER_ID],
			start_date: new Date("2026-01-01"),
			end_date: new Date("2026-02-01"),
		});
		const space = makeSpace({ assignments: [past] });
		expect(evaluateSpaceAccess(space, null, ctx(), NOW).allowed).toBe(false);
		expect(evaluateSpaceAccess(space, null, ctx(), new Date("2026-01-15")).allowed).toBe(true);
	});

	it("inherits the group's assignments when the space has none", () => {
		const group = makeGroup([
			makeAssignment({ label: "Leadership", user_group_ids: ["ug-leadership"] }),
		]);
		const space = makeSpace({ groupId: group._id });
		expect(evaluateSpaceAccess(space, group, ctx({ groupIds: ["ug-leadership"] }), NOW)).toEqual({
			allowed: true,
			accessType: "assignment",
		});
		const denied = evaluateSpaceAccess(space, group, ctx(), NOW);
		expect(denied.allowed).toBe(false);
		expect(denied.restrictionLabel).toBe("Leadership");
	});

	it("unions space and group assignments", () => {
		const group = makeGroup([makeAssignment({ user_group_ids: ["ug-leadership"] })]);
		const space = makeSpace({
			groupId: group._id,
			assignments: [makeAssignment({ assignment_id: "a-2", user_ids: [USER_ID] })],
		});
		expect(evaluateSpaceAccess(space, group, ctx(), NOW).allowed).toBe(true);
	});

	it("puts an owner restriction above assignments", () => {
		const space = makeSpace({
			space_owner: { user_id: "other-user", restriction_disabled: false, scheduled_releases: [] },
			assignments: [makeAssignment({ user_ids: [USER_ID] })],
		});
		const result = evaluateSpaceAccess(space, null, ctx(), NOW);
		expect(result.allowed).toBe(false);
		expect(result.reason).toBe("This space is assigned to another user");
		expect(evaluateSpaceAccess(space, null, ctx({ userId: "other-user" }), NOW).accessType).toBe(
			"owner",
		);
	});

	it("opens an owned space during a scheduled release", () => {
		const space = makeSpace({
			restrict_to_assignments: false,
			space_owner: {
				user_id: "other-user",
				restriction_disabled: false,
				scheduled_releases: [
					{ start_date: new Date("2026-07-01"), end_date: new Date("2026-07-31") },
				],
			},
		});
		expect(evaluateSpaceAccess(space, null, ctx(), NOW).accessType).toBe("open");
		expect(evaluateSpaceAccess(space, null, ctx(), new Date("2026-08-15")).allowed).toBe(false);
	});

	it("lets an active override replace space and group assignments", () => {
		const group = makeGroup([makeAssignment({ user_group_ids: ["ug-leadership"] })]);
		const space = makeSpace({
			groupId: group._id,
			assignments: [makeAssignment({ assignment_id: "a-2", user_ids: [USER_ID] })],
			assignment_override: {
				label: "Company Event",
				start_date: new Date("2026-07-01"),
				end_date: new Date("2026-07-31"),
				assignments: [makeAssignment({ assignment_id: "a-3", user_group_ids: ["ug-events"] })],
			},
		});
		const denied = evaluateSpaceAccess(space, group, ctx(), NOW);
		expect(denied.allowed).toBe(false);
		expect(denied.reason).toBe("Company Event");
		expect(evaluateSpaceAccess(space, group, ctx({ groupIds: ["ug-events"] }), NOW).allowed).toBe(
			true,
		);
	});
});

async function seedPeople() {
	const member = await seedUser(MEMBER);
	const [group] = await db.insert(userGroups).values({ name: "Leadership" }).returning();
	const [sales] = await db.insert(userDepartments).values({ name: "Sales" }).returning();
	const [west] = await db
		.insert(userDepartments)
		.values({ name: "Sales West", parentId: sales?.id, depth: 1 })
		.returning();
	await db.insert(userGroupMembers).values({ userId: member._id, groupId: group?.id as string });
	await db.update(users).set({ departmentId: west?.id }).where(eq(users.id, member._id));
	return {
		member,
		groupId: group?.id as string,
		salesId: sales?.id as string,
		westId: west?.id as string,
	};
}

describe("resolveUserAccessContext", () => {
	it("collects the user's groups and department chain, nearest first", async () => {
		const { member, groupId, salesId, westId } = await seedPeople();
		expect(await resolveUserAccessContext(db, member._id)).toEqual({
			userId: member._id,
			groupIds: [groupId],
			departmentIds: [westId, salesId],
		});
	});

	it("handles a user without groups or department, and a department loop", async () => {
		const owner = await seedUser("owner@example.com");
		expect(await resolveUserAccessContext(db, owner._id)).toEqual({
			userId: owner._id,
			groupIds: [],
			departmentIds: [],
		});
		const [a] = await db.insert(userDepartments).values({ name: "A" }).returning();
		const [b] = await db.insert(userDepartments).values({ name: "B", parentId: a?.id }).returning();
		await db
			.update(userDepartments)
			.set({ parentId: b?.id })
			.where(eq(userDepartments.id, a?.id as string));
		await db.update(users).set({ departmentId: a?.id }).where(eq(users.id, owner._id));
		const result = await resolveUserAccessContext(db, owner._id);
		expect(result.departmentIds).toEqual([a?.id, b?.id]);
	});
});

describe("canUserBookSpace", () => {
	it("reads the space's group and the user's memberships", async () => {
		const { floor } = await seedTree();
		const { member, groupId } = await seedPeople();
		const owner = await seedUser("owner@example.com");
		const group = await seedSpaceGroup(floor._id, "Leads", {
			restrict_to_assignments: true,
			assignments: [
				{ assignment_id: "a1", user_ids: [], user_group_ids: [groupId], user_department_ids: [] },
			],
		});
		const created = await seedSpace(floor._id, { groupId: group._id });
		const space = (await spaceRepository.getById(db, created._id)) as Space;

		expect((await canUserBookSpace(db, member._id, space, NOW)).allowed).toBe(true);
		expect((await canUserBookSpace(db, owner._id, space, NOW)).allowed).toBe(false);
		expect(await getSpaceAccessType(db, member._id, space, NOW)).toBe("assigned");
		expect(await getSpaceAccessType(db, owner._id, space, NOW)).toBe("restricted");

		const passed = await canUserBookSpace(db, member._id, space, NOW, {
			group: null,
			context: { userId: member._id, groupIds: [], departmentIds: [] },
		});
		expect(passed).toEqual({ allowed: true, accessType: "open" });
	});
});

describe("viewer access", () => {
	it("gives the signed-in user's verdict for every space on the floor", async () => {
		const { floor } = await seedTree();
		const { member, groupId, salesId } = await seedPeople();
		const open = await seedSpace(floor._id);
		const off = await seedSpace(floor._id, { is_active: false });
		const mine = await seedSpace(floor._id, {
			restrict_to_assignments: true,
			assignments: [
				{ assignment_id: "a1", user_ids: [], user_group_ids: [], user_department_ids: [salesId] },
			],
		});
		const owned = await seedSpace(floor._id, { space_owner: { user_id: member._id } });
		const labelled = await seedSpace(floor._id, {
			restrict_to_assignments: true,
			assignments: [
				{
					assignment_id: "a2",
					label: "Finance only",
					user_ids: ["someone"],
					user_group_ids: [],
					user_department_ids: [],
				},
			],
		});

		const asMember = (
			await json(await api(`/api/spaces/by-place/${floor._id}/viewer-access`, { as: MEMBER }))
		).access;
		expect(asMember[open._id]).toEqual({ allowed: true });
		expect(asMember[off._id]).toEqual({ allowed: false, reason: "This space is not active" });
		expect(asMember[mine._id]).toEqual({ allowed: true });
		expect(asMember[owned._id]).toEqual({ allowed: true });
		expect(asMember[labelled._id]).toMatchObject({ allowed: false, label: "Finance only" });

		const asOwner = (
			await json(await api(`/api/spaces/by-place/${floor._id}/viewer-access?date=2026-07-07`))
		).access;
		expect(asOwner[mine._id]).toEqual({
			allowed: false,
			reason: "You are not assigned to this space",
			label: "Assigned to Sales",
		});
		expect(asOwner[owned._id]).toMatchObject({
			allowed: false,
			reason: "This space is assigned to another user",
		});
		expect(groupId).toBeTruthy();
		expect(await db.select().from(places)).toHaveLength(3);
	});
});
