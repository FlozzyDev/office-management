import { describe, expect, it } from "vitest";
import { auditLogs } from "../src/db/schema";
import { OWNER, api, db, json } from "./helpers";
import { ADMIN, MANAGER, MEMBER, seedPeople } from "./people-fixtures";

async function seedLogs(count: number, at: Date) {
	await db.insert(auditLogs).values(
		Array.from({ length: count }, (_, i) => ({
			timestamp: at,
			actorType: "system" as const,
			action: i % 2 === 0 ? "thing.made" : "thing.gone",
			category: i % 2 === 0 ? "spaces" : "user-management",
			resourceType: "thing",
			resourceId: `t${i}`,
		})),
	);
}

describe("audit log", () => {
	it("records admin actions with the actor and lists them newest first", async () => {
		const people = await seedPeople();
		await api("/api/user-groups", { body: { name: "Audited" } });
		await api(`/api/users/${people.member}`, { method: "PATCH", body: { title: "Lead" } });

		const { logs } = await json(await api("/api/audit-logs?category=user-management"));
		expect(logs[0]).toMatchObject({
			action: "user.updated",
			actor: { email: OWNER, type: "user" },
			resource: { type: "user", id: people.member, name: MEMBER },
			changes: [{ field: "title", to: "Lead" }],
		});
		expect(logs[1]).toMatchObject({ action: "user-group.created" });

		const forUser = await json(
			await api(`/api/audit-logs?resourceType=user&resourceId=${people.member}`),
		);
		expect(forUser.logs.map((l: any) => l.action)).toEqual(["user.updated"]);
	});

	it("pages with a cursor through entries that share a timestamp", async () => {
		await seedLogs(7, new Date("2027-01-01T00:00:00Z"));
		const seen: string[] = [];
		let cursor: string | null = null;
		let pages = 0;
		do {
			const qs: string = cursor ? `&cursor=${encodeURIComponent(cursor)}` : "";
			const page: any = await json(await api(`/api/audit-logs?limit=3${qs}`));
			seen.push(...page.logs.map((l: any) => l._id));
			cursor = page.nextCursor;
			expect(page.hasMore).toBe(cursor !== null);
			pages++;
		} while (cursor);
		expect(pages).toBe(3);
		expect(new Set(seen).size).toBe(7);
	});

	it("filters by action and time window", async () => {
		await seedLogs(4, new Date("2027-01-01T00:00:00Z"));
		await seedLogs(2, new Date("2027-02-01T00:00:00Z"));
		const gone = await json(await api("/api/audit-logs?action=thing.gone"));
		expect(gone.logs).toHaveLength(3);
		const feb = await json(
			await api("/api/audit-logs?startDate=2027-01-15T00:00:00Z&endDate=2027-03-01T00:00:00Z"),
		);
		expect(feb.logs).toHaveLength(2);
		expect((await api("/api/audit-logs?startDate=soon")).status).toBe(400);
		expect((await api("/api/audit-logs?limit=500")).status).toBe(400);
	});

	it("is readable with manage_settings only", async () => {
		await seedPeople();
		expect((await api("/api/audit-logs", { as: ADMIN })).status).toBe(200);
		expect((await api("/api/audit-logs", { as: MANAGER })).status).toBe(403);
		expect((await api("/api/audit-logs", { as: MEMBER })).status).toBe(403);
	});
});
