import { env } from "cloudflare:workers";
import { describe, expect, it } from "vitest";
import { createDb, schema } from "../src/db";
import { isId, newId } from "../src/db/ids";

describe("database", () => {
	it("creates every table", async () => {
		const { results } = await env.DB.prepare(
			"SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%' AND name NOT LIKE 'd1_%' AND name NOT LIKE '_cf_%'",
		).all<{ name: string }>();
		const names = results.map((r) => r.name);
		for (const table of [
			"settings",
			"places",
			"spaces",
			"traces",
			"reservations",
			"users",
			"roles",
			"audit_logs",
		]) {
			expect(names).toContain(table);
		}
	});

	it("round-trips json, booleans and dates", async () => {
		const db = createDb(env.DB);
		const [site] = await db
			.insert(schema.places)
			.values({
				type: "Site",
				name: "HQ",
				orderKey: "a0",
				workingHoursConfig: { timezone: "America/Boise" },
			})
			.returning();
		expect(isId(site?.id)).toBe(true);
		expect(site?.isAvailable).toBe(true);
		expect(site?.createdAt).toBeInstanceOf(Date);
		expect(site?.workingHoursConfig).toEqual({ timezone: "America/Boise" });
	});

	it("enforces foreign keys", async () => {
		const db = createDb(env.DB);
		await expect(
			db
				.insert(schema.spaces)
				.values({ placeId: newId(), spaceTypeId: newId(), orderKey: "a0", label: "D1" }),
		).rejects.toThrow();
	});

	it("supports recursive CTEs and json_each", async () => {
		const row = await env.DB.prepare(
			"WITH RECURSIVE n(x) AS (SELECT 1 UNION ALL SELECT x + 1 FROM n WHERE x < 5) SELECT sum(x) AS total FROM n",
		).first<{ total: number }>();
		expect(row?.total).toBe(15);
		const list = await env.DB.prepare("SELECT count(*) AS c FROM json_each(?)")
			.bind(JSON.stringify(["a", "b", "c"]))
			.first<{ c: number }>();
		expect(list?.c).toBe(3);
	});

	it("mints sortable 24-hex ids", () => {
		const a = newId(1_700_000_000_000);
		const b = newId(1_700_000_001_000);
		expect(a).toMatch(/^[0-9a-f]{24}$/);
		expect(a < b).toBe(true);
	});
});
