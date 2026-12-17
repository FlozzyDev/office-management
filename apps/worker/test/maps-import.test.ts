import { eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { SAMPLE_MAPS, seedDemo } from "../src/db/demo";
import { LIBRARY } from "../src/db/library";
import { floorIcons, floorObjects, places, spaces, traces } from "../src/db/schema";
import { importShellMap } from "../src/services/floor-map";
import { MEMBER, type Tree, seedLibrary, seedTree } from "./fixtures";
import { api, db, json } from "./helpers";

const kindOf = new Map(LIBRARY.map((item) => [item.key, item.kind]));

/** What a sample map should turn into, counted from the file. */
function expected(map: any) {
	const seats = map.items.filter((item: any) => kindOf.get(item.template) === "space").length;
	const objects = map.items.length - seats;
	const bookableObjects = map.items.filter(
		(item: any) => kindOf.get(item.template) === "object" && item.reservable,
	).length;
	return {
		seats,
		objects,
		icons: map.icons.length,
		spaces: map.sections.length + seats + bookableObjects,
		sections: map.sections.length + map.fillers.length,
	};
}

describe("map import", () => {
	let tree: Tree;
	beforeEach(async () => {
		await seedLibrary();
		tree = await seedTree();
	});
	const importMap = (map: unknown, as?: string) =>
		api(`/api/maps/${tree.floor._id}/import`, { body: map, as });

	it("has eight sample maps", () => {
		expect(SAMPLE_MAPS.map((sample) => sample.name)).toEqual(
			[1, 2, 3, 4, 5, 6, 7, 8].map((n) => `fp_${n}`),
		);
	});

	for (const [index, name] of [1, 2, 3, 4, 5, 6, 7, 8].map((n) => `fp_${n}`).entries()) {
		it(`imports ${name} with the seats and spaces of the file`, async () => {
			const map = SAMPLE_MAPS[index]?.map as any;
			const want = expected(map);
			const res = await importMap(map);
			expect(res.status).toBe(200);
			const { floor, ids, summary } = await json(res);

			expect(floor.spaces).toHaveLength(want.spaces);
			expect(floor.spaces.filter((s: any) => s.template_id)).toHaveLength(want.seats);
			expect(floor.objects).toHaveLength(want.objects);
			expect(floor.icons).toHaveLength(want.icons);
			expect(floor.trace.sections).toHaveLength(want.sections);
			expect(floor.trace.doors).toHaveLength(map.doors.length);
			expect(floor.trace.windows).toHaveLength(map.windows.length);
			expect(Object.keys(floor.positions)).toHaveLength(map.items.length + map.icons.length);
			expect(summary.spaces).toEqual({ created: want.spaces, updated: 0, deleted: 0 });
			expect(ids.spaces).toHaveLength(want.spaces);
			// Objects keep the order of the file.
			expect(floor.objects.map((o: any) => o._id)).toEqual(ids.objects);
			expect(new Set(floor.spaces.map((s: any) => s.orderKey + s.space_type_id)).size).toBe(
				want.spaces,
			);
		});
	}

	it("accepts the map wrapped in { map } and replaces the floor on a second import", async () => {
		const [first, second] = [SAMPLE_MAPS[0]?.map as any, SAMPLE_MAPS[1]?.map as any];
		const before = (await json(await importMap(first))).floor;
		const res = await importMap({ map: second });
		expect(res.status).toBe(200);
		const { floor, summary } = await json(res);
		const want = expected(second);
		expect(summary.spaces).toEqual({
			created: want.spaces,
			updated: 0,
			deleted: before.spaces.length,
		});
		expect(floor.spaces).toHaveLength(want.spaces);
		expect(floor.objects).toHaveLength(want.objects);
		expect(await db.$count(floorObjects)).toBe(want.objects);
		expect(await db.$count(floorIcons)).toBe(want.icons);
		expect(await db.$count(spaces, isNull(spaces.deletedAt))).toBe(want.spaces);
		expect(await db.$count(spaces)).toBe(want.spaces + before.spaces.length);
	});

	it("drops the floor plan picture of the replaced floor", async () => {
		const bytes = new Uint8Array(33);
		bytes.set([0x89, 0x50, 0x4e, 0x47]);
		const form = new FormData();
		form.append("file", new File([bytes], "plan.png", { type: "image/png" }));
		const { url } = await json(
			await api(`/api/traces/by-place/${tree.floor._id}/floorplan`, { body: form }),
		);
		expect((await importMap(SAMPLE_MAPS[0]?.map)).status).toBe(200);
		const [trace] = await db.select().from(traces).where(eq(traces.placeId, tree.floor._id));
		expect(trace?.backgroundImageUrl).toBeNull();
		expect((await api(url)).status).toBe(404);
	});

	it("refuses a bad map and writes nothing", async () => {
		const map = SAMPLE_MAPS[0]?.map as any;
		const cases: [unknown, RegExp][] = [
			[{ ...map, format: "other/2.0" }, /format is "other\/2.0"/],
			[{ ...map, items: "none" }, /items: expected a list/],
			[{ ...map, items: [{ ...map.items[0], template: "desk/missing" }] }, /unknown template/],
			[
				{ ...map, icons: [{ ...map.icons[0], template: "desk/standard" }] },
				/unknown icon template/,
			],
		];
		for (const [bad, problem] of cases) {
			const res = await importMap(bad);
			expect(res.status).toBe(400);
			const { error, details } = await json(res);
			expect(error).toBe("The map cannot be imported.");
			expect(details.join("\n")).toMatch(problem);
		}
		expect((await importMap("not json {")).status).toBe(400);
		expect(await db.$count(spaces)).toBe(0);
		expect(await db.$count(traces)).toBe(0);
		expect((await api("/api/maps/000000000000000000000000/import", { body: map })).status).toBe(
			404,
		);
		expect((await importMap(map, MEMBER)).status).toBe(403);
	});

	it("saves the largest sample floor in a handful of statements", async () => {
		const counts: Record<string, number> = {};
		for (const sample of SAMPLE_MAPS) {
			const floor = await json(
				await api("/api/places", {
					body: { name: sample.name, type: "Floor", parent_id: tree.building._id },
				}),
			);
			const result = await importShellMap(db, floor._id, sample.map, "test");
			if (result.status !== "imported") throw new Error(result.status);
			counts[sample.name] = result.statements;
		}
		console.log("statements per first import", counts);
		// Spaces, objects, icons, trace, picture reset, positions.
		expect(Math.max(...Object.values(counts))).toBe(6);

		// Importing over a full floor adds the deletes: still one batch.
		const floors = await db.select().from(places).where(eq(places.name, "fp_5"));
		const again = await importShellMap(db, floors[0]?.id as string, SAMPLE_MAPS[4]?.map, "test");
		console.log(
			"statements for a re-import of fp_5",
			again.status === "imported" && again.statements,
		);
		expect(again).toMatchObject({ status: "imported", statements: 11 });
	});
});

describe("demo seed", () => {
	const counts = async () => ({
		places: await db.$count(places),
		spaces: await db.$count(spaces),
		objects: await db.$count(floorObjects),
		icons: await db.$count(floorIcons),
		traces: await db.$count(traces),
	});

	it("creates the demo site with one floor per sample map, once", async () => {
		const first = await seedDemo(db);
		expect(first.site.name).toBe("Demo Office");
		expect(first.floors.map((f) => f.map)).toEqual(SAMPLE_MAPS.map((s) => s.name));
		expect(first.floors.every((f) => f.imported)).toBe(true);

		const after = await counts();
		const total = SAMPLE_MAPS.map((s) => expected(s.map)).reduce(
			(sum, e) => ({
				spaces: sum.spaces + e.spaces,
				objects: sum.objects + e.objects,
				icons: sum.icons + e.icons,
			}),
			{ spaces: 0, objects: 0, icons: 0 },
		);
		expect(after).toEqual({ places: 10, traces: 8, ...total });

		const second = await seedDemo(db);
		expect(second.floors.some((f) => f.imported)).toBe(false);
		expect(second.site._id).toBe(first.site._id);
		expect(second.floors.map((f) => f._id)).toEqual(first.floors.map((f) => f._id));
		expect(await counts()).toEqual(after);
	}, 30_000);

	it("fills in a floor that went missing and runs through the setup route", async () => {
		const res = await api("/api/setup/demo", { method: "POST" });
		expect(res.status).toBe(200);
		const first = await json(res);
		const gone = first.floors[2];
		await db.update(spaces).set({ deletedAt: new Date() }).where(eq(spaces.placeId, gone._id));
		expect((await api(`/api/places/${gone._id}`, { method: "DELETE" })).status).toBe(200);

		const second = await json(await api("/api/setup/demo", { method: "POST" }));
		expect(second.floors.filter((f: any) => f.imported).map((f: any) => f.name)).toEqual([
			gone.name,
		]);
		expect(second.floors[2]._id).not.toBe(gone._id);

		const tree = await json(await api(`/api/places/${first.building._id}/children`));
		expect(tree).toHaveLength(8);
		const floor = await json(await api(`/api/maps/${first.floors[0]._id}`, { as: MEMBER }));
		expect(floor.trace.foundation.vertices.length).toBeGreaterThan(3);
	}, 30_000);
});
