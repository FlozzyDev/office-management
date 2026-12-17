import { eq, isNull } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { SAMPLE_MAPS } from "../src/db/demo";
import { reservations, spaces } from "../src/db/schema";
import { todayIn } from "../src/lib/time";
import { ADMIN_TZ, type Tree, bookDesk, seedLibrary, seedTree } from "./fixtures";
import { api, db, json } from "./helpers";
// A map.json from the floor map maker that uses every feature it has: cubicle rows and packs,
// all four stair kinds, openings, fillers, counters, bookable furniture, a desk switched off.
import features from "./map-maker-features.json";

let tree: Tree;
beforeEach(async () => {
	await seedLibrary();
	tree = await seedTree();
});

const importMap = (map: unknown) => api(`/api/maps/${tree.floor._id}/import`, { body: map });
const load = async () => json(await api(`/api/maps/${tree.floor._id}`));
const tomorrow = () => todayIn(ADMIN_TZ, new Date(Date.now() + 26 * 3_600_000));

describe("a map from the floor map maker", () => {
	it("imports every feature as real records", async () => {
		const res = await importMap(features);
		expect(res.status).toBe(200);
		const { floor } = await json(res);

		const desks = features.items.filter((i: any) => /^(desk|cubicle)\//.test(i.template));
		const seats = floor.spaces.filter((s: any) => s.template_id);
		expect(seats).toHaveLength(desks.length);
		expect(floor.trace.doors).toHaveLength(features.doors.length);
		expect(floor.trace.windows).toHaveLength(features.windows.length);
		expect(floor.icons).toHaveLength(features.icons.length);
		expect(floor.trace.stairs.map((s: any) => s.kind).sort()).toEqual([
			"curved",
			"spiral",
			"straight",
			"switchback",
		]);
		expect(floor.trace.rects).toHaveLength(features.counters.length);
		expect(floor.trace.sections).toHaveLength(features.sections.length + features.fillers.length);

		// Desk labels from the file become the spaces' names.
		const labels = desks.flatMap((d: any) => d.labels);
		expect(seats.map((s: any) => s.label).sort()).toEqual([...labels].sort());

		// The desk switched off in the plan exists but cannot be booked.
		const off = features.items.find((i: any) => i.template === "desk/standard") as any;
		const offSpace = seats.find((s: any) => s.label === off.labels[0]);
		expect(offSpace.is_reservable).toBe(false);

		// Bookable furniture keeps its label and slots.
		const table = floor.spaces.find((s: any) => s.label === "Big table");
		expect(table).toBeDefined();
		expect(table.slots).toBe(4);
		expect(floor.spaces.find((s: any) => s.label === "Couch 1")).toBeDefined();

		// Zones become room spaces with the names and capacities of the file.
		for (const section of features.sections) {
			expect(floor.spaces.find((s: any) => s.label === section.name)).toBeDefined();
		}
	});

	it("can be booked, saved back from the builder unchanged, and edited", async () => {
		await importMap(features);
		const before = await load();
		const desk = before.spaces.find((s: any) => s.template_id && s.is_reservable);
		expect((await bookDesk(desk._id, tomorrow())).status).toBe(201);

		// The builder sends back what it loaded.
		const unchanged = await api(`/api/maps/${tree.floor._id}`, { method: "PUT", body: before });
		expect(unchanged.status).toBe(200);
		const { summary } = await json(unchanged);
		expect(summary.spaces.deleted).toBe(0);
		expect(summary.spaces.created).toBe(0);

		// A move and a rename save like any hand-drawn floor.
		const edited = {
			...before,
			spaces: before.spaces.map((s: any) =>
				s._id === desk._id ? { ...s, label: "Window desk" } : s,
			),
			positions: {
				...before.positions,
				[desk._id]: { ...before.positions[desk._id], x: before.positions[desk._id].x + 10 },
			},
		};
		expect((await api(`/api/maps/${tree.floor._id}`, { method: "PUT", body: edited })).status).toBe(
			200,
		);
		const after = await load();
		expect(after.spaces.find((s: any) => s._id === desk._id).label).toBe("Window desk");
		expect(after.positions[desk._id].x).toBe(before.positions[desk._id].x + 10);
	});

	it("replaces a floor that already had a map, its spaces and their bookings", async () => {
		await importMap(SAMPLE_MAPS[0]?.map);
		const old = await load();
		const desk = old.spaces.find((s: any) => s.template_id && s.is_reservable);
		const booked = await json(await bookDesk(desk._id, tomorrow()));

		expect((await importMap(features)).status).toBe(200);
		const now = await load();
		const oldIds = new Set(old.spaces.map((s: any) => s._id));
		expect(now.spaces.some((s: any) => oldIds.has(s._id))).toBe(false);
		expect(Object.keys(now.positions).some((id) => oldIds.has(id))).toBe(false);
		expect(await db.$count(spaces, isNull(spaces.deletedAt))).toBe(now.spaces.length);

		const [stored] = await db.select().from(reservations).where(eq(reservations.id, booked._id));
		expect(stored?.status).toBe("cancelled");
	});
});
