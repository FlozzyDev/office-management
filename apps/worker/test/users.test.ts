import { eq } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import { auditLogs, userFollows, users } from "../src/db/schema";
import { seedTree } from "./fixtures";
import { OWNER, api, db, json } from "./helpers";
import {
	ADMIN,
	MANAGER,
	MEMBER,
	VISITOR,
	roleId,
	seedPeople,
	seedUserWithRole,
} from "./people-fixtures";

async function createUser(body: Record<string, unknown>, as?: string) {
	return api("/api/users", { body, as });
}

describe("user list", () => {
	it("lists users and pages through them with a cursor", async () => {
		await seedPeople();
		const all = await json(await api("/api/users"));
		expect(all.total).toBe(5);
		expect(all.users.map((u: any) => u.name)).toEqual(
			[...all.users.map((u: any) => u.name)].sort(),
		);

		const seen: string[] = [];
		let cursor: string | null = null;
		for (let page = 0; page < 5; page++) {
			const qs: string = `?paginated=true&limit=2${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ""}`;
			const body = await json(await api(`/api/users${qs}`));
			expect(body.total).toBe(5);
			seen.push(...body.users.map((u: any) => u.email));
			cursor = body.nextCursor;
			if (!cursor) break;
			expect(JSON.parse(atob(cursor))).toHaveProperty("id");
		}
		expect(seen).toHaveLength(5);
		expect(new Set(seen).size).toBe(5);
	});

	it("pages in descending order by email", async () => {
		await seedPeople();
		const first = await json(await api("/api/users?paginated=true&limit=3&sort=email&order=desc"));
		const second = await json(
			await api(
				`/api/users?paginated=true&limit=3&sort=email&order=desc&cursor=${encodeURIComponent(first.nextCursor)}`,
			),
		);
		const emails = [...first.users, ...second.users].map((u: any) => u.email);
		expect(emails).toEqual([...emails].sort().reverse());
		expect(emails).toHaveLength(5);
		expect(second.prevCursor).toBeTruthy();
	});

	it("searches by name and email, treating wildcards as text", async () => {
		await seedPeople();
		await createUser({ email: "under_score@example.com", name: "100% Real" });
		const byEmail = await json(await api("/api/users?paginated=true&search=visit"));
		expect(byEmail.users.map((u: any) => u.email)).toEqual([VISITOR]);
		const byName = await json(await api("/api/users?paginated=true&search=100%25"));
		expect(byName.users.map((u: any) => u.email)).toEqual(["under_score@example.com"]);
		const underscore = await json(await api("/api/users?search=r_s"));
		expect(underscore.users.map((u: any) => u.email)).toEqual(["under_score@example.com"]);
		const long = await api(`/api/users?paginated=true&search=${"é".repeat(200)}`);
		expect(long.status).toBe(200);
	});

	it("filters by role, status and group", async () => {
		const people = await seedPeople();
		const group = await json(
			await api("/api/user-groups", { body: { name: "Eng", memberIds: [people.member] } }),
		);
		const byGroup = await json(await api(`/api/users?paginated=true&groupId=${group._id}`));
		expect(byGroup.users.map((u: any) => u._id)).toEqual([people.member]);
		expect(byGroup.users[0].groupIds).toEqual([group._id]);
		const byRole = await json(
			await api(`/api/users?paginated=true&roleId=${await roleId("Visitor")}`),
		);
		expect(byRole.total).toBe(1);
		await api(`/api/users/${people.visitor}`, { method: "PATCH", body: { status: "suspended" } });
		const suspended = await json(await api("/api/users?paginated=true&status=suspended"));
		expect(suspended.users.map((u: any) => u._id)).toEqual([people.visitor]);
	});

	it("needs view_users, except for your own record and the batch summary", async () => {
		const people = await seedPeople();
		expect((await api("/api/users", { as: VISITOR })).status).toBe(403);
		expect((await api(`/api/users/${people.member}`, { as: VISITOR })).status).toBe(403);
		expect((await api(`/api/users/${people.visitor}`, { as: VISITOR })).status).toBe(200);
		const batch = await json(
			await api("/api/users/batch", { as: VISITOR, body: { ids: [people.member, "system"] } }),
		);
		expect(batch).toHaveLength(1);
		expect(Object.keys(batch[0]).sort()).toEqual(
			["_id", "avatar", "email", "name", "status"].sort(),
		);
		const full = await json(
			await api("/api/users/batch", { as: MEMBER, body: { ids: [people.member] } }),
		);
		expect(full[0]).toHaveProperty("groupIds");
	});
});

describe("creating users", () => {
	it("creates the row with defaults; the person signs in later", async () => {
		const tree = await seedTree();
		const res = await createUser({
			email: " New.Person@Example.com ",
			firstName: "New",
			lastName: "Person",
		});
		expect(res.status).toBe(201);
		const user = await json(res);
		expect(user).toMatchObject({
			email: "new.person@example.com",
			name: "New Person",
			status: "active",
			directorySource: "manual",
			assignedSiteId: tree.site._id,
			assignedBuildingId: tree.building._id,
			roleId: await roleId("Member"),
		});
		expect(user.statusDefaults).toEqual({});
		expect(user.joinedAt).toBeUndefined();

		const me = await json(await api("/api/me", { as: "new.person@example.com" }));
		expect(me.user._id).toBe(user._id);
		expect(me.user.joinedAt).toBeTruthy();
	});

	it("refuses a duplicate email and an invalid one", async () => {
		await createUser({ email: "a@example.com" });
		expect((await createUser({ email: "A@example.com" })).status).toBe(409);
		expect((await createUser({ email: "nope" })).status).toBe(400);
		expect((await createUser({ email: "b@example.com", role: "Wizard" })).status).toBe(400);
		expect((await createUser({ email: "b@example.com", departmentId: "x" })).status).toBe(400);
	});

	it("brings a deleted user back instead of adding a second row", async () => {
		const first = await json(await createUser({ email: "back@example.com", name: "Back" }));
		await api(`/api/users/${first._id}`, { method: "DELETE" });
		const again = await createUser({ email: "back@example.com", name: "Back Again" });
		expect(again.status).toBe(201);
		const user = await json(again);
		expect(user._id).toBe(first._id);
		expect(user).toMatchObject({ status: "active", name: "Back Again" });
		expect(user.deletedAt).toBeUndefined();
	});
});

describe("role and status rules", () => {
	it("suspending blocks sign-in and reactivating restores it", async () => {
		const people = await seedPeople();
		const res = await api(`/api/users/${people.member}`, {
			method: "PATCH",
			body: { status: "suspended" },
		});
		expect(res.status).toBe(200);
		expect((await api("/api/me", { as: MEMBER })).status).toBe(403);
		await api(`/api/users/${people.member}`, { method: "PATCH", body: { status: "active" } });
		expect((await api("/api/me", { as: MEMBER })).status).toBe(200);
		const actions = (await db.select().from(auditLogs)).map((l) => l.action);
		expect(actions.filter((a) => a === "user.status_changed")).toHaveLength(2);
	});

	it("nobody changes their own role or suspends or deletes themselves", async () => {
		const people = await seedPeople();
		const member = await roleId("Member");
		for (const [email, id] of [
			[OWNER, people.owner],
			[ADMIN, people.admin],
		] as const) {
			expect(
				(await api(`/api/users/${id}`, { as: email, method: "PATCH", body: { roleId: member } }))
					.status,
			).toBe(403);
			expect(
				(
					await api(`/api/users/${id}`, {
						as: email,
						method: "PATCH",
						body: { status: "suspended" },
					})
				).status,
			).toBe(403);
			expect((await api(`/api/users/${id}`, { as: email, method: "DELETE" })).status).toBe(403);
		}
		// Sending your current role along with other fields is not a role change.
		const same = await api(`/api/users/${people.admin}`, {
			as: ADMIN,
			method: "PATCH",
			body: { roleId: await roleId("Organization Admin"), title: "Boss" },
		});
		expect(same.status).toBe(200);
	});

	it("keeps at least one Owner", async () => {
		const people = await seedPeople();
		const owner = await roleId("Owner");
		const second = await seedUserWithRole("second@example.com", "Owner");
		// With two owners, one may be demoted.
		expect(
			(
				await api(`/api/users/${second}`, {
					method: "PATCH",
					body: { roleId: await roleId("Member") },
				})
			).status,
		).toBe(200);
		// The remaining owner cannot be removed by anyone.
		for (const as of [ADMIN, MANAGER]) {
			for (const body of [{ roleId: await roleId("Member") }, { status: "suspended" }]) {
				const res = await api(`/api/users/${people.owner}`, { as, method: "PATCH", body });
				expect(res.status).toBe(403);
			}
			expect((await api(`/api/users/${people.owner}`, { as, method: "DELETE" })).status).toBe(403);
		}
		// A lone owner being demoted through a second owner account that is suspended.
		await db.update(users).set({ roleId: owner, status: "suspended" }).where(eq(users.id, second));
		await db.update(users).set({ roleId: owner }).where(eq(users.id, people.admin));
		const lone = await api(`/api/users/${people.owner}`, {
			as: ADMIN,
			method: "PATCH",
			body: { roleId: await roleId("Member") },
		});
		expect(lone.status).toBe(200);
		const last = await api(`/api/users/${people.admin}`, {
			as: "second@example.com",
			method: "PATCH",
			body: { status: "suspended" },
		});
		expect(last.status).toBe(403); // suspended accounts cannot act at all
		const bulk = await json(
			await api("/api/users/bulk/role", {
				as: ADMIN,
				body: { userIds: [people.admin], roleId: await roleId("Member") },
			}),
		);
		expect(bulk).toEqual({ success: 0, failed: [people.admin] });
		const [row] = await db.select().from(users).where(eq(users.id, people.admin));
		expect(row?.roleId).toBe(owner);
	});

	it("refuses to remove the last active Owner when another owner exists only suspended", async () => {
		const people = await seedPeople();
		const owner = await roleId("Owner");
		await db.update(users).set({ roleId: owner }).where(eq(users.id, people.admin));
		await db.update(users).set({ status: "suspended" }).where(eq(users.id, people.owner));
		// ADMIN is now the only active owner; make MANAGER an owner to act on them.
		await db.update(users).set({ roleId: owner }).where(eq(users.id, people.manager));
		await db.update(users).set({ status: "suspended" }).where(eq(users.id, people.manager));
		await db.update(users).set({ status: "active" }).where(eq(users.id, people.manager));
		// Two active owners: demoting one is fine, then the other is the last.
		expect(
			(
				await api(`/api/users/${people.manager}`, {
					as: ADMIN,
					method: "PATCH",
					body: { roleId: await roleId("Member") },
				})
			).status,
		).toBe(200);
		await db.update(users).set({ roleId: owner }).where(eq(users.id, people.manager));
		await db
			.update(users)
			.set({ roleId: await roleId("Member") })
			.where(eq(users.id, people.admin));
		await db.update(users).set({ roleId: owner }).where(eq(users.id, people.member));
		// MEMBER and MANAGER are owners. MEMBER demotes MANAGER, then nobody can demote MEMBER.
		expect(
			(
				await api(`/api/users/${people.manager}`, {
					as: MEMBER,
					method: "PATCH",
					body: { status: "suspended" },
				})
			).status,
		).toBe(200);
		await db.update(users).set({ status: "active" }).where(eq(users.id, people.manager));
		await db.update(users).set({ status: "suspended" }).where(eq(users.id, people.member));
		const res = await api(`/api/users/${people.member}`, {
			as: MANAGER,
			method: "DELETE",
		});
		// MEMBER is suspended, so MANAGER is the last active owner and MEMBER may go.
		expect(res.status).toBe(200);
		const lastOne = await api("/api/users/bulk/suspend", {
			as: MANAGER,
			body: { userIds: [people.manager] },
		});
		expect(await json(lastOne)).toEqual({ success: 0, failed: [people.manager] });
	});

	it("only lets you assign roles below your own", async () => {
		const people = await seedPeople();
		const asManager = (id: string, role: string) =>
			roleId(role).then((rid) =>
				api(`/api/users/${id}`, { as: MANAGER, method: "PATCH", body: { roleId: rid } }),
			);
		expect((await asManager(people.member, "Visitor")).status).toBe(200);
		expect((await asManager(people.member, "Site Manager")).status).toBe(403);
		expect((await asManager(people.member, "Organization Admin")).status).toBe(403);
		expect((await asManager(people.member, "Owner")).status).toBe(403);
		// An admin cannot be changed by a site manager, even to a lower role.
		expect((await asManager(people.admin, "Visitor")).status).toBe(403);
		expect(
			(
				await api(`/api/users/${people.admin}`, {
					as: MANAGER,
					method: "PATCH",
					body: { status: "suspended" },
				})
			).status,
		).toBe(403);
		expect(
			(await api(`/api/users/${people.admin}`, { as: MANAGER, method: "DELETE" })).status,
		).toBe(403);
		expect(
			(await createUser({ email: "x@example.com", role: "Organization Admin" }, MANAGER)).status,
		).toBe(403);
		expect((await createUser({ email: "x@example.com", role: "Member" }, MANAGER)).status).toBe(
			201,
		);
		// The admin can make someone a site manager but not another admin or an owner.
		const asAdmin = async (role: string) =>
			api(`/api/users/${people.member}`, {
				as: ADMIN,
				method: "PATCH",
				body: { roleId: await roleId(role) },
			});
		expect((await asAdmin("Site Manager")).status).toBe(200);
		expect((await asAdmin("Organization Admin")).status).toBe(403);
		expect((await asAdmin("Owner")).status).toBe(403);
	});

	it("refuses a custom role that grants more than the assigner has", async () => {
		const people = await seedPeople();
		const custom = await json(
			await api("/api/roles", {
				body: { name: "Settings Editor", permissions: ["view_admin", "manage_settings"] },
			}),
		);
		const safe = await json(
			await api("/api/roles", { body: { name: "Booker", permissions: ["book_spaces"] } }),
		);
		const assign = (rid: string, as: string) =>
			api(`/api/users/${people.member}`, { as, method: "PATCH", body: { roleId: rid } });
		// The site manager lacks manage_settings.
		expect((await assign(custom._id, MANAGER)).status).toBe(403);
		expect((await assign(safe._id, MANAGER)).status).toBe(200);
		expect((await assign(custom._id, ADMIN)).status).toBe(200);
		const bulk = await api("/api/users/bulk/role", {
			as: MANAGER,
			body: { userIds: [people.visitor], roleId: custom._id },
		});
		expect(bulk.status).toBe(403);
	});
});

describe("editing and deleting users", () => {
	it("updates profile fields, groups and location, and audits the change", async () => {
		const tree = await seedTree();
		const people = await seedPeople();
		const dept = await json(await api("/api/user-departments", { body: { name: "Ops" } }));
		const group = await json(await api("/api/user-groups", { body: { name: "Leads" } }));
		const res = await api(`/api/users/${people.member}`, {
			method: "PATCH",
			body: {
				title: "Engineer",
				departmentId: dept._id,
				managerId: people.manager,
				groupIds: [group._id],
				assignedSiteId: tree.site._id,
				booking_allowances: { abc: 2 },
				statusDefaults: { monday: "remote" },
				managedPlaceIds: ["ignored"],
			},
		});
		expect(res.status).toBe(200);
		const user = await json(res);
		expect(user).toMatchObject({
			title: "Engineer",
			departmentId: dept._id,
			managerId: people.manager,
			groupIds: [group._id],
			booking_allowances: { abc: 2 },
			statusDefaults: { monday: "remote" },
		});
		expect(user.managedPlaceIds).toBeUndefined();
		const cleared = await json(
			await api(`/api/users/${people.member}`, {
				method: "PATCH",
				body: { title: null, departmentId: null, groupIds: [] },
			}),
		);
		expect(cleared.title).toBeUndefined();
		expect(cleared.departmentId).toBeUndefined();
		expect(cleared.groupIds).toEqual([]);
		const logs = await db.select().from(auditLogs).where(eq(auditLogs.action, "user.updated"));
		expect(logs).toHaveLength(2);
		expect(logs[0]?.resourceId).toBe(people.member);
	});

	it("rejects references that do not exist and manager loops", async () => {
		const people = await seedPeople();
		const patch = (id: string, body: Record<string, unknown>) =>
			api(`/api/users/${id}`, { method: "PATCH", body });
		expect((await patch(people.member, { departmentId: "nope" })).status).toBe(400);
		expect((await patch(people.member, { groupIds: ["nope"] })).status).toBe(400);
		expect((await patch(people.member, { managerId: people.member })).status).toBe(400);
		expect((await patch(people.member, { roleId: "nope" })).status).toBe(400);
		expect((await patch(people.member, { assignedSiteId: "nope" })).status).toBe(400);
		expect((await patch(people.member, { managerId: people.manager })).status).toBe(200);
		expect((await patch(people.manager, { managerId: people.admin })).status).toBe(200);
		expect((await patch(people.admin, { managerId: people.member })).status).toBe(400);
		expect((await patch("nope", { title: "x" })).status).toBe(404);
	});

	it("soft-deletes: hidden from lists, sign-in refused, follows removed", async () => {
		const people = await seedPeople();
		await api(`/api/users/me/following/${people.visitor}`, { as: MEMBER, method: "PUT" });
		const res = await api(`/api/users/${people.visitor}`, { method: "DELETE" });
		expect(await json(res)).toEqual({ success: true });
		const list = await json(await api("/api/users"));
		expect(list.users.map((u: any) => u._id)).not.toContain(people.visitor);
		expect(await db.select().from(userFollows)).toHaveLength(0);
		const gone = await json(await api(`/api/users/${people.visitor}`));
		expect(gone.status).toBe("deleted");
		expect(gone.deletedBy).toBe(people.owner);
		expect((await api(`/api/users/${people.visitor}`, { method: "DELETE" })).status).toBe(404);
		const signIn = await api("/api/me", { as: VISITOR });
		expect(signIn.status).toBe(403);
		expect(await db.select().from(users).where(eq(users.email, VISITOR))).toHaveLength(1);
	});

	it("bulk suspend, delete and group changes skip what is not allowed", async () => {
		const people = await seedPeople();
		const suspend = await json(
			await api("/api/users/bulk/suspend", {
				as: ADMIN,
				body: { userIds: [people.member, people.visitor, people.owner, people.admin] },
			}),
		);
		expect(suspend.success).toBe(2);
		expect(suspend.failed.sort()).toEqual([people.owner, people.admin].sort());
		const del = await json(
			await api("/api/users/bulk/delete", {
				as: ADMIN,
				body: { userIds: [people.member, people.manager] },
			}),
		);
		expect(del).toMatchObject({ success: 1, notSuspended: [people.manager] });
		const group = await json(await api("/api/user-groups", { body: { name: "G" } }));
		const add = await json(
			await api("/api/users/bulk/group/add", {
				body: { userIds: [people.manager, people.admin, people.manager], groupId: group._id },
			}),
		);
		expect(add.success).toBe(2);
		await api("/api/users/bulk/group/remove", {
			body: { userIds: [people.admin], groupId: group._id },
		});
		const members = await json(await api(`/api/user-groups/${group._id}/members`));
		expect(members.map((u: any) => u._id)).toEqual([people.manager]);
	});
});

describe("Owner records", () => {
	it("only an Owner edits an Owner", async () => {
		const people = await seedPeople();
		const path = `/api/users/${people.owner}`;
		expect((await api(path, { as: ADMIN, method: "PATCH", body: { title: "CEO" } })).status).toBe(
			403,
		);
		expect((await api(`${path}/avatar`, { as: ADMIN, method: "DELETE" })).status).toBe(403);
		expect((await api(path, { as: ADMIN, method: "DELETE" })).status).toBe(403);
		const second = await seedUserWithRole("second@example.com", "Owner");
		const edit = await api(`/api/users/${second}`, {
			method: "PATCH",
			body: { title: "Co-founder" },
		});
		expect(edit.status).toBe(200);
	});
});
