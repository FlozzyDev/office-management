import { describe, expect, it } from "vitest";
import { LIBRARY, buildLibraryRows, syncLibrary } from "../src/db/library";
import { iconTemplates, objectTemplates, spaceVisualObjects } from "../src/db/schema";
import { MEMBER, seedLibrary } from "./fixtures";
import { api, db, json } from "./helpers";

const count = (kind: string) => LIBRARY.filter((item) => item.kind === kind).length;

async function ids() {
	const rows = [
		...(await db.select().from(spaceVisualObjects)),
		...(await db.select().from(objectTemplates)),
		...(await db.select().from(iconTemplates)),
	];
	return new Map(rows.map((row) => [row.key, row.id]));
}

describe("map library", () => {
	it("holds every manifest entry", () => {
		expect(LIBRARY).toHaveLength(162);
		expect([count("space"), count("object"), count("icon")]).toEqual([18, 115, 29]);
		const rows = buildLibraryRows();
		expect(rows.spaceVisuals.length + rows.objects.length + rows.icons.length).toBe(162);
	});

	it("loads every entry into the template tables", async () => {
		const result = await seedLibrary();
		expect(result).toEqual({ spaceVisuals: 18, objects: 115, icons: 29 });
		expect(await db.$count(spaceVisualObjects)).toBe(18);
		expect(await db.$count(objectTemplates)).toBe(115);
		expect(await db.$count(iconTemplates)).toBe(29);
		const stored = await ids();
		for (const item of LIBRARY) expect(stored.get(item.key)).toBe(item.id);
	});

	it("keeps ids and row counts when it runs again", async () => {
		await seedLibrary();
		const before = await ids();
		await syncLibrary(db);
		const after = await ids();
		expect(after.size).toBe(162);
		expect([...after]).toEqual([...before]);
	});

	it("updates changed entries and deprecates ones that left the library", async () => {
		await seedLibrary();
		const [first, ...rest] = LIBRARY.filter((item) => item.kind === "icon");
		const renamed = rest.map((item, i) => (i === 0 ? { ...item, name: "Renamed" } : item));
		const others = LIBRARY.filter((item) => item.kind !== "icon");
		await syncLibrary(db, [...others, ...renamed]);

		const icons = await db.select().from(iconTemplates);
		expect(icons).toHaveLength(29);
		expect(icons.find((i) => i.key === first?.key)?.deprecated).toBe(true);
		expect(icons.find((i) => i.key === renamed[0]?.key)?.name).toBe("Renamed");
		expect(icons.filter((i) => i.deprecated)).toHaveLength(1);

		await syncLibrary(db);
		const revived = await db.select().from(iconTemplates);
		expect(revived.filter((i) => i.deprecated)).toHaveLength(0);
		expect(revived.find((i) => i.key === first?.key)?.id).toBe(first?.id);
	});

	it("refuses a bad entry before writing anything", async () => {
		const bad = { ...LIBRARY[0], key: "bad/one", category: "Nope" } as (typeof LIBRARY)[number];
		await expect(syncLibrary(db, [...LIBRARY, bad])).rejects.toThrow(/unknown category/);
		expect(await db.$count(spaceVisualObjects)).toBe(0);
	});

	it("serves the three template lists and single templates to members", async () => {
		await seedLibrary();
		for (const [path, total] of [
			["space-visual-objects", 18],
			["object-templates", 115],
			["icon-templates", 29],
		] as const) {
			const list = await json(await api(`/api/${path}`, { as: MEMBER }));
			expect(list).toHaveLength(total);
			expect(list[0].svg_data).toContain("<svg");
			const one = await json(await api(`/api/${path}/${list[0]._id}`, { as: MEMBER }));
			expect(one.key).toBe(list[0].key);
			expect((await api(`/api/${path}/000000000000000000000000`)).status).toBe(404);
		}
		const desks = await json(await api("/api/space-visual-objects"));
		expect(desks[0].seat_anchor).toEqual({ x: expect.any(Number), y: expect.any(Number) });
		expect(desks[0].space_type_id).toMatch(/^[0-9a-f]{24}$/);
	});

	it("has no template write routes", async () => {
		await seedLibrary();
		const [icon] = await json(await api("/api/icon-templates"));
		for (const path of ["space-visual-objects", "object-templates", "icon-templates"]) {
			expect((await api(`/api/${path}`, { body: { name: "x" } })).status).toBe(404);
			expect(
				(await api(`/api/${path}/${icon._id}`, { method: "PATCH", body: { name: "x" } })).status,
			).toBe(404);
			expect((await api(`/api/${path}/${icon._id}`, { method: "DELETE" })).status).toBe(404);
		}
		expect((await api("/api/trace-visual-objects")).status).toBe(404);
	});

	it("syncs through the setup route", async () => {
		const res = await api("/api/setup/sync-library", { method: "POST" });
		expect(res.status).toBe(200);
		expect(await json(res)).toEqual({ spaceVisuals: 18, objects: 115, icons: 29 });
		expect(await db.$count(objectTemplates)).toBe(115);
	});
});
