import { eq, sql } from "drizzle-orm";
import { describe, expect, it } from "vitest";
import {
	auditLogs,
	userDepartments,
	userGroupMembers,
	userGroups,
	userImports,
	users,
} from "../src/db/schema";
import { parseCsv } from "../src/lib/csv";
import { seedTree } from "./fixtures";
import { OWNER, api, db, json } from "./helpers";
import { ADMIN, MANAGER, MEMBER, VISITOR, roleId, seedPeople } from "./people-fixtures";

async function preview(csv: string, options: Record<string, unknown> = {}, as?: string) {
	return api("/api/users/import/preview", { body: { csv, options }, as });
}

async function previewJson(csv: string, options: Record<string, unknown> = {}, as?: string) {
	const res = await preview(csv, options, as);
	expect(res.status).toBe(200);
	return json(res);
}

async function apply(id: string, body: Record<string, unknown> = {}, as?: string) {
	return api(`/api/users/import/${id}/apply`, { body, as });
}

function rowFor(result: any, email: string) {
	return result.rows.find((r: any) => r.email === email);
}

async function count(table: typeof users | typeof userGroups | typeof userDepartments) {
	const [row] = await db.select({ n: sql<number>`count(*)` }).from(table);
	return row?.n ?? 0;
}

async function userByEmail(email: string) {
	const [row] = await db.select().from(users).where(eq(users.email, email));
	return row;
}

describe("CSV parsing", () => {
	it("handles quotes, escaped quotes, line breaks in fields, CRLF, blank lines and a BOM", () => {
		const text = '﻿email,title\r\n"a@x.com","Head, ""Ops"""\r\n\r\nb@x.com,"Two\nlines"\n,\n';
		expect(parseCsv(text)).toEqual([
			{ line: 1, cells: ["email", "title"] },
			{ line: 2, cells: ["a@x.com", 'Head, "Ops"'] },
			{ line: 4, cells: ["b@x.com", "Two\nlines"] },
			{ line: 6, cells: ["", ""] },
		]);
	});

	it("rejects broken quoting with the line number", async () => {
		await seedPeople();
		const unclosed = await preview('email,title\na@x.com,"open\n');
		expect(unclosed.status).toBe(400);
		expect(await json(unclosed)).toMatchObject({ error: "invalid_csv", details: { line: 2 } });
		const trailing = await preview('email,title\na@x.com,"x"y\n');
		expect((await json(trailing)).error).toBe("invalid_csv");
		const inner = await preview('email,title\na@x.com,x"y\n');
		expect((await json(inner)).error).toBe("invalid_csv");
	});

	it("accepts the body the web app sends and reads headers in any case", async () => {
		await seedPeople();
		const res = await previewJson("﻿Email,First_Name\r\nNew@Example.com,Ana\r\n");
		expect(res.summary).toEqual({ rows: 1, create: 1, update: 0, unchanged: 0, skip: 0, error: 0 });
		expect(res.rows[0]).toMatchObject({
			row: 2,
			email: "new@example.com",
			action: "create",
			changes: { first_name: { from: null, to: "Ana" }, name: { from: null, to: "Ana" } },
			errors: [],
		});
		expect(res.import_id).toMatch(/^[0-9a-f]{24}$/);
		expect(res.new_departments).toEqual([]);
		expect(res.new_groups).toEqual([]);
		// Options may be left out; a body that is not { csv, options } is refused.
		const bare = await api("/api/users/import/preview", { body: { csv: "email\na@x.com\n" } });
		expect(bare.status).toBe(200);
		expect((await api("/api/users/import/preview", { body: "email\na@x.com" })).status).toBe(400);
		expect((await preview("email\na@x.com\n", { create_groups: "yes" })).status).toBe(400);
	});
});

describe("file checks", () => {
	it("refuses unknown and repeated columns, a missing email column and empty files", async () => {
		await seedPeople();
		const unknown = await preview("email,nickname\na@x.com,A\n");
		expect(unknown.status).toBe(400);
		expect(await json(unknown)).toEqual({
			error: "unknown_column",
			details: { columns: ["nickname"] },
		});
		expect((await json(await preview("email,EMAIL\na@x.com,a@x.com\n"))).error).toBe(
			"duplicate_column",
		);
		expect((await json(await preview("name\nAna\n"))).error).toBe("missing_email_column");
		expect((await json(await preview(""))).error).toBe("empty_file");
	});

	it("refuses more than 2,000 rows and more than 1 MB", async () => {
		await seedPeople();
		const rows = Array.from({ length: 2001 }, (_, i) => `u${i}@x.com`);
		const many = await preview(`email\n${rows.join("\n")}\n`);
		expect(many.status).toBe(400);
		expect(await json(many)).toMatchObject({ error: "too_many_rows", details: { rows: 2001 } });
		const big = await preview(`email,title\na@x.com,${"x".repeat(1024 * 1024)}\n`);
		expect((await json(big)).error).toBe("too_large");
	});

	it("serves the template and needs manage_users for every import route", async () => {
		await seedPeople();
		const template = await api("/api/users/import/template");
		expect(template.headers.get("content-type")).toMatch(/^text\/csv/);
		expect(await template.text()).toBe(
			"email,first_name,last_name,name,title,department,groups,role,manager_email,site,building,employee_id,cost_center,phone\r\n",
		);
		expect((await api("/api/users/import/template", { as: MEMBER })).status).toBe(403);
		expect((await preview("email\na@x.com\n", {}, MEMBER)).status).toBe(403);
	});
});

describe("row errors", () => {
	it("reports every row-level error code", async () => {
		const tree = await seedTree();
		const people = await seedPeople();
		const other = await json(
			await api("/api/places", {
				body: { name: "Annex", type: "Site", parent_id: null },
			}),
		);
		await api("/api/places", { body: { name: "South", type: "Building", parent_id: other._id } });
		void tree;
		await db.update(users).set({ status: "suspended" }).where(eq(users.id, people.visitor));
		await db.insert(users).values({ email: "gone@x.com", status: "deleted" });
		await db.insert(users).values({ email: "boss@x.com" });
		await db.insert(users).values({ email: "worker@x.com" });
		const boss = await userByEmail("boss@x.com");
		await db
			.update(users)
			.set({ managerId: (await userByEmail("worker@x.com"))?.id })
			.where(eq(users.id, boss?.id as string));

		const csv = [
			"email,first_name,role,department,groups,manager_email,site,building",
			"not-an-email,,,,,,,",
			"twice@x.com,,,,,,,",
			"TWICE@x.com,,,,,,,",
			"r1@x.com,,Wizard,,,,,",
			"r2@x.com,,Organization Admin,,,,,",
			"r3@x.com,,,Nowhere,,,,",
			"r4@x.com,,,,Ghosts,,,",
			"r5@x.com,,,,,nobody@x.com,,",
			"r6@x.com,,,,,r6@x.com,,",
			"worker@x.com,,,,,boss@x.com,,",
			"r7@x.com,,,,,,Mars,",
			"r8@x.com,,,,,,,Nope",
			"r9@x.com,,,,,,HQ,South",
			`${OWNER},Changed,,,,,,`,
			"gone@x.com,,,,,,,",
			`${VISITOR},,,,,,,`,
			`r10@x.com,${"x".repeat(101)},,,,,,`,
			"r11@x.com,,Owner,,,,,",
		].join("\n");
		const res = await previewJson(csv, {}, ADMIN);
		const codes = (email: string) => rowFor(res, email)?.errors;
		expect(codes("not-an-email")).toEqual(["invalid_email"]);
		expect(
			res.rows.filter((r: any) => r.email === "twice@x.com").map((r: any) => r.errors),
		).toEqual([["duplicate_in_file"], ["duplicate_in_file"]]);
		expect(codes("r1@x.com")).toEqual(["unknown_role"]);
		expect(codes("r2@x.com")).toEqual(["role_not_allowed"]);
		expect(codes("r3@x.com")).toEqual(["unknown_department"]);
		expect(codes("r4@x.com")).toEqual(["unknown_group"]);
		expect(codes("r5@x.com")).toEqual(["unknown_manager"]);
		expect(codes("r6@x.com")).toEqual(["self_manager"]);
		expect(codes("worker@x.com")).toEqual(["manager_cycle"]);
		expect(codes("r7@x.com")).toEqual(["unknown_site"]);
		expect(codes("r8@x.com")).toEqual(["unknown_building"]);
		expect(codes("r9@x.com")).toEqual(["building_not_in_site"]);
		expect(rowFor(res, OWNER)).toMatchObject({ action: "skip", errors: ["owner_protected"] });
		expect(rowFor(res, "gone@x.com")).toMatchObject({ action: "skip", errors: ["user_deleted"] });
		expect(rowFor(res, VISITOR)).toMatchObject({ action: "skip", errors: ["user_suspended"] });
		expect(codes("r10@x.com")).toEqual(["too_long"]);
		// Even the Owner cannot hand out the Owner role through a file.
		const owner = await previewJson("email,role\nr11@x.com,Owner\n");
		expect(owner.rows[0].errors).toEqual(["role_not_allowed"]);
		expect(res.summary).toMatchObject({ skip: 3, create: 0, update: 0 });
		expect(res.summary.error).toBe(res.summary.rows - 3);

		const errors = await api(`/api/users/import/${res.import_id}/errors`, { as: ADMIN });
		const text = await errors.text();
		expect(text.split("\r\n")[0]).toBe("row,email,action,errors");
		expect(text).toContain("worker@x.com,error,manager_cycle");
		expect(text).toContain("twice@x.com,error,duplicate_in_file");
	});

	it("keeps formulas out of the errors file", async () => {
		await seedPeople();
		const res = await previewJson("email\n=HYPERLINK(1)\n");
		const text = await (await api(`/api/users/import/${res.import_id}/errors`)).text();
		expect(text).toContain("'=hyperlink(1)");
	});

	it("needs manage_user_groups to set groups", async () => {
		await seedPeople();
		await api("/api/user-groups", { body: { name: "Ops" } });
		const res = await preview("email,groups\nnew@x.com,Ops\n", {}, MANAGER);
		expect(res.status).toBe(403);
		expect(await json(res)).toEqual({ error: "groups_not_allowed" });
		expect((await preview("email,groups\nnew@x.com,\n", {}, MANAGER)).status).toBe(200);
	});
});

describe("preview and apply", () => {
	it("writes nothing on preview except the preview itself", async () => {
		await seedPeople();
		const before = {
			users: await count(users),
			groups: await count(userGroups),
			departments: await count(userDepartments),
			audit: (await db.select().from(auditLogs)).length,
		};
		const res = await previewJson("email,department,groups\nnew@x.com,Facilities,Ops;Desk\n", {
			create_departments: true,
			create_groups: true,
		});
		expect(res.new_departments).toEqual(["Facilities"]);
		expect(res.new_groups).toEqual(["Ops", "Desk"]);
		expect({
			users: await count(users),
			groups: await count(userGroups),
			departments: await count(userDepartments),
			audit: (await db.select().from(auditLogs)).length,
		}).toEqual(before);
		const stored = await db.select().from(userImports);
		expect(stored).toHaveLength(1);
		expect(stored[0]).toMatchObject({ status: "previewed" });
	});

	it("creates and updates users, groups, departments and managers, with one audit entry", async () => {
		const tree = await seedTree();
		const people = await seedPeople();
		const ops = await json(await api("/api/user-groups", { body: { name: "Ops" } }));
		const old = await json(await api("/api/user-groups", { body: { name: "Old" } }));
		await api(`/api/user-groups/${old._id}/members`, { body: { userIds: [people.member] } });
		await api(`/api/users/${people.member}`, {
			method: "PATCH",
			body: { title: "Engineer", employeeId: "E1" },
		});

		const csv = [
			"email,first_name,last_name,title,department,groups,role,manager_email,site,employee_id,phone",
			"lead@x.com,Lea,Dee,Lead,Facilities,Ops;New,Site Manager,,HQ,,555-1",
			"ann@x.com,Ann,,Analyst,,,,lead@x.com,,,",
			`${MEMBER},,,Senior Engineer,,Ops,,ann@x.com,,-,`,
		].join("\n");
		const res = await previewJson(csv, { create_departments: true, create_groups: true });
		expect(res.summary).toMatchObject({ create: 2, update: 1, error: 0 });
		expect(rowFor(res, MEMBER)).toMatchObject({
			action: "update",
			changes: {
				title: { from: "Engineer", to: "Senior Engineer" },
				employee_id: { from: "E1", to: null },
				groups: { from: ["Old"], to: ["Ops"] },
				manager_email: { from: null, to: "ann@x.com" },
			},
		});

		const applied = await apply(res.import_id);
		expect(applied.status).toBe(200);
		const result = await json(applied);
		expect(result.summary).toEqual(res.summary);
		expect(result.batches).toBe(1);

		const lead = await userByEmail("lead@x.com");
		const ann = await userByEmail("ann@x.com");
		const member = await userByEmail(MEMBER);
		expect(lead).toMatchObject({
			name: "Lea Dee",
			title: "Lead",
			directorySource: "csv",
			roleId: await roleId("Site Manager"),
			assignedSiteId: tree.site._id,
			assignedBuildingId: tree.building._id,
			phones: [{ value: "555-1", type: "work", primary: true }],
		});
		expect(lead?.statusDefaults).toBeTruthy();
		expect(ann).toMatchObject({ name: "Ann", managerId: lead?.id, roleId: await roleId("Member") });
		expect(member).toMatchObject({
			title: "Senior Engineer",
			employeeId: null,
			managerId: ann?.id,
		});
		const [facilities] = await db.select().from(userDepartments);
		expect(lead?.departmentId).toBe(facilities?.id);
		const groupNames = async (userId: string) =>
			(
				await db
					.select({ name: userGroups.name })
					.from(userGroupMembers)
					.innerJoin(userGroups, eq(userGroups.id, userGroupMembers.groupId))
					.where(eq(userGroupMembers.userId, userId))
			)
				.map((g) => g.name)
				.sort();
		expect(await groupNames(lead?.id as string)).toEqual(["New", "Ops"]);
		expect(await groupNames(people.member)).toEqual(["Ops"]);
		void ops;

		const audit = await db.select().from(auditLogs).where(eq(auditLogs.action, "user.imported"));
		expect(audit).toHaveLength(1);
		expect(audit[0]).toMatchObject({ actorEmail: OWNER, resourceId: res.import_id });
		const allAudit = await db
			.select()
			.from(auditLogs)
			.where(sql`${auditLogs.timestamp} >= ${audit[0]?.timestamp.getTime()}`);
		expect(allAudit).toHaveLength(1);
	});

	it("leaves empty cells alone, clears with a dash and can add groups instead of replacing", async () => {
		const people = await seedPeople();
		const a = await json(await api("/api/user-groups", { body: { name: "A" } }));
		await api("/api/user-groups", { body: { name: "B" } });
		await api(`/api/user-groups/${a._id}/members`, { body: { userIds: [people.member] } });
		await api(`/api/users/${people.member}`, {
			method: "PATCH",
			body: { title: "Keep", costCenter: "CC" },
		});
		const res = await previewJson(`email,title,cost_center,groups\n${MEMBER},,-,B\n`, {
			groups_mode: "add",
		});
		expect(rowFor(res, MEMBER).changes).toEqual({
			cost_center: { from: "CC", to: null },
			groups: { from: ["A"], to: ["A", "B"] },
		});
		await apply(res.import_id);
		const member = await json(await api(`/api/users/${people.member}`));
		expect(member.title).toBe("Keep");
		expect(member.costCenter).toBeUndefined();
		expect(member.groupIds).toHaveLength(2);

		const clear = await previewJson(`email,groups\n${MEMBER},-\n`);
		await apply(clear.import_id);
		expect((await json(await api(`/api/users/${people.member}`))).groupIds).toEqual([]);
	});

	it("reactivates suspended and deleted users only when asked", async () => {
		const people = await seedPeople();
		await db.update(users).set({ status: "suspended" }).where(eq(users.id, people.visitor));
		await api(`/api/users/${people.manager}`, { method: "DELETE" });
		const csv = `email\n${VISITOR}\n${MANAGER}\n`;
		const res = await previewJson(csv, { reactivate: true });
		expect(res.rows.map((r: any) => [r.action, r.changes.status])).toEqual([
			["update", { from: "suspended", to: "active" }],
			["update", { from: "deleted", to: "active" }],
		]);
		await apply(res.import_id);
		expect((await userByEmail(VISITOR))?.status).toBe("active");
		const manager = await userByEmail(MANAGER);
		expect(manager).toMatchObject({ status: "active", deletedAt: null });
		expect((await api("/api/me", { as: MANAGER })).status).toBe(200);
	});

	it("is idempotent: a second apply does nothing and the same file converges", async () => {
		await seedPeople();
		const csv = "email,title,groups\nn1@x.com,One,Team\nn2@x.com,Two,Team\n";
		const first = await previewJson(csv, { create_groups: true });
		const once = await json(await apply(first.import_id));
		expect(once.summary.create).toBe(2);
		const twice = await json(await apply(first.import_id));
		expect(twice).toEqual({ summary: once.summary, already_applied: true });
		expect(await count(users)).toBe(7);

		const again = await previewJson(csv, { create_groups: true });
		expect(again.summary).toMatchObject({ create: 0, update: 0, unchanged: 2 });
		expect(again.new_groups).toEqual([]);
		await apply(again.import_id);
		expect(await count(users)).toBe(7);
		expect(await count(userGroups)).toBe(1);
		expect(await db.select().from(userGroupMembers)).toHaveLength(2);
		expect(
			(await db.select().from(auditLogs).where(eq(auditLogs.action, "user.imported"))).length,
		).toBe(2);
	});

	it("refuses a stale preview, unless only valid rows are applied", async () => {
		const people = await seedPeople();
		const res = await previewJson(`email,title\n${MEMBER},Lead\nfresh@x.com,New\n`);
		await api(`/api/users/${people.member}`, { method: "PATCH", body: { title: "Manager" } });
		const refused = await apply(res.import_id);
		expect(refused.status).toBe(409);
		const body = await json(refused);
		expect(body.error).toBe("import_stale");
		expect(body.details.rows[0]).toMatchObject({ email: MEMBER, errors: ["stale"] });
		expect(await userByEmail("fresh@x.com")).toBeUndefined();

		const partial = await json(await apply(res.import_id, { valid_rows_only: true }));
		expect(partial.summary).toMatchObject({ create: 1, error: 1 });
		expect((await userByEmail(MEMBER))?.title).toBe("Manager");
		expect(await userByEmail("fresh@x.com")).toBeTruthy();
	});

	it("refuses to apply a preview with errors unless only valid rows are applied", async () => {
		await seedPeople();
		const res = await previewJson("email\nok@x.com\nbad\n");
		const refused = await apply(res.import_id);
		expect(refused.status).toBe(409);
		expect((await json(refused)).error).toBe("import_has_errors");
		expect(await userByEmail("ok@x.com")).toBeUndefined();
		expect((await apply(res.import_id, { valid_rows_only: true })).status).toBe(200);
		expect(await userByEmail("ok@x.com")).toBeTruthy();
	});

	it("refuses an expired preview and one made by someone else", async () => {
		await seedPeople();
		const res = await previewJson("email\nlate@x.com\n");
		const mine = await previewJson("email\nmine@x.com\n", {}, ADMIN);
		expect((await apply(mine.import_id)).status).toBe(404);
		expect((await api(`/api/users/import/${mine.import_id}/errors`)).status).toBe(404);

		await db
			.update(userImports)
			.set({ expiresAt: new Date(Date.now() - 1000) })
			.where(eq(userImports.id, res.import_id));
		const expired = await apply(res.import_id);
		expect(expired.status).toBe(410);
		expect(await json(expired)).toEqual({ error: "import_expired" });
		expect(await userByEmail("late@x.com")).toBeUndefined();
		expect((await apply("000000000000000000000abc")).status).toBe(404);
	});
});

describe("a 2,000-row file", () => {
	it("previews and applies within D1 limits", async () => {
		await seedTree();
		await seedPeople();
		const departments = ["Sales", "Ops", "Eng", "Finance"];
		const lines = ["email,first_name,last_name,title,department,groups,manager_email,site,phone"];
		for (let i = 0; i < 2000; i++) {
			const manager = i % 50 === 0 ? "" : `user${i - (i % 50)}@example.com`;
			lines.push(
				[
					`user${i}@example.com`,
					`First${i}`,
					`Last${i}`,
					`Title ${i % 7}`,
					departments[i % 4],
					`Team ${i % 10};All`,
					manager,
					"HQ",
					`555-${i}`,
				].join(","),
			);
		}
		const csv = `${lines.join("\n")}\n`;

		let started = Date.now();
		const res = await previewJson(csv, { create_departments: true, create_groups: true });
		const previewMs = Date.now() - started;
		expect(res.summary).toMatchObject({ rows: 2000, create: 2000, error: 0 });

		started = Date.now();
		const applied = await apply(res.import_id);
		const applyMs = Date.now() - started;
		expect(applied.status).toBe(200);
		const stats = await json(applied);
		expect(await count(users)).toBe(2005);
		expect(await db.select().from(userGroupMembers)).toHaveLength(4000);
		const managed = await db.select().from(users).where(sql`${users.managerId} IS NOT NULL`);
		expect(managed).toHaveLength(1960);
		expect(stats.batches).toBeLessThanOrEqual(10);

		// Applying the same file again changes nothing.
		started = Date.now();
		const again = await previewJson(csv, { create_departments: true, create_groups: true });
		expect(again.summary).toMatchObject({ unchanged: 2000 });
		const rerun = await json(await apply(again.import_id));
		const rerunMs = Date.now() - started;
		expect(rerun.statements).toBe(0);

		// Every row changes: one UPDATE per user.
		const retitled = csv.replace(/,Title (\d)/g, ",Role $1");
		started = Date.now();
		const update = await previewJson(retitled, { create_departments: true, create_groups: true });
		expect(update.summary).toMatchObject({ update: 2000 });
		const updated = await json(await apply(update.import_id));
		const updateMs = Date.now() - started;
		expect(updated.batches).toBeLessThanOrEqual(25);

		console.log(
			`2,000-row import: ${bytes(csv)} bytes, preview ${previewMs} ms, apply ${applyMs} ms ` +
				`(${stats.statements} statements in ${stats.batches} batches), unchanged re-run ${rerunMs} ms, ` +
				`all-update run ${updateMs} ms (${updated.statements} statements in ${updated.batches} batches)`,
		);
	}, 120_000);
});

function bytes(text: string): number {
	return new TextEncoder().encode(text).length;
}
