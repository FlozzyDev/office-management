import { eq } from "drizzle-orm";
import { beforeEach, describe, expect, it } from "vitest";
import { newId } from "../src/db/ids";
import {
	auditLogs,
	floorObjects,
	iconTemplates,
	objectTemplates,
	reservations,
	spaceVisualObjects,
	spaces,
	traces,
} from "../src/db/schema";
import { floorMapRepository } from "../src/repos/floor-map";
import { commitFloorMap } from "../src/services/floor-map";
import {
	DESK_TYPE,
	MEMBER,
	ROOM_TYPE,
	type Tree,
	seedLibrary,
	seedTree,
	seedUser,
} from "./fixtures";
import { api, db, json } from "./helpers";

let tree: Tree;
let deskTemplate: string;
let objectTemplate: string;
let iconTemplate: string;

beforeEach(async () => {
	await seedLibrary();
	tree = await seedTree();
	deskTemplate = (await db.select().from(spaceVisualObjects).limit(1))[0]?.id as string;
	objectTemplate = (await db.select().from(objectTemplates).limit(1))[0]?.id as string;
	iconTemplate = (await db.select().from(iconTemplates).limit(1))[0]?.id as string;
});

const trace = (roomId?: string) => ({
	foundation: {
		vertices: [
			{ id: "v1", x: 0, y: 0 },
			{ id: "v2", x: 400, y: 0 },
			{ id: "v3", x: 400, y: 300 },
		],
		edges: [
			{ id: "e1", from: "v1", to: "v2", type: "exterior" },
			{ id: "e2", from: "v2", to: "v3", type: "exterior" },
		],
		strokeColor: "#333333",
	},
	wall_thickness: { exterior: 8, interior: 4 },
	sections: roomId
		? [
				{
					section_id: "s1",
					type: "space-area",
					polygon_coordinates: [
						[0, 0],
						[100, 0],
						[100, 100],
					],
					linked_space_id: roomId,
					name: "Board Room",
				},
			]
		: [],
	doors: [{ door_id: "d1", x: 10, y: 0, wall_type: "exterior", length: 30 }],
	orientation: 90,
});

function draft() {
	const desk = newId();
	const room = newId();
	const objects = [newId(), newId(), newId()];
	const icon = newId();
	const label = newId();
	return {
		ids: { desk, room, objects, icon, label },
		body: {
			trace: trace(room),
			positions: {
				[desk]: { x: 50, y: 60, rotation: 90 },
				[objects[0] as string]: { x: 1, y: 2 },
				[icon]: { x: 5, y: 6, width: 24, height: 24 },
				[label]: { x: 7, y: 8 },
				"0123456789abcdef01234567": { x: 9, y: 9 },
			},
			spaces: [
				{ _id: desk, space_type_id: DESK_TYPE, label: "D-1", template_id: deskTemplate },
				{ _id: room, space_type_id: ROOM_TYPE, label: "Board Room", capacity: 8 },
			],
			objects: objects.map((id, i) => ({
				_id: id,
				template_id: objectTemplate,
				name: `Object ${i}`,
				...(i === 0 && { theme: "oak" }),
			})),
			icons: [{ _id: icon, template_id: iconTemplate, name: "Lift", size_tier: "room" }],
			labels: [{ _id: label, text: "North wing" }],
		} as any,
	};
}

const save = (body: unknown, as?: string) =>
	api(`/api/maps/${tree.floor._id}`, { method: "PUT", body, as });
const load = async () => json(await api(`/api/maps/${tree.floor._id}`));

describe("map load and save", () => {
	it("loads an empty floor", async () => {
		expect(await load()).toEqual({
			floor_id: tree.floor._id,
			trace: null,
			positions: {},
			spaces: [],
			objects: [],
			icons: [],
			labels: [],
		});
		expect((await api(`/api/maps/${tree.building._id}`)).status).toBe(404);
		expect((await api("/api/maps/nope")).status).toBe(404);
	});

	it("returns what was saved", async () => {
		const { ids, body } = draft();
		const res = await save(body);
		expect(res.status).toBe(200);
		const saved = await json(res);
		expect(saved.summary).toMatchObject({
			spaces: { created: 2, updated: 0, deleted: 0 },
			objects: { created: 3, updated: 0, deleted: 0 },
			icons: { created: 1, updated: 0, deleted: 0 },
			labels: { created: 1, updated: 0, deleted: 0 },
			cancelledReservations: 0,
		});

		const floor = await load();
		expect(floor).toEqual(saved.floor);
		expect(floor.trace.place_id).toBe(tree.floor._id);
		expect(floor.trace.foundation).toEqual(body.trace.foundation);
		expect(floor.trace.orientation).toBe(90);
		expect(floor.trace.sections[0]).toMatchObject({ section_id: "s1", linked_space_id: ids.room });
		expect(floor.trace.sections[0].created_at).toBeTruthy();
		expect(floor.trace.doors).toHaveLength(1);
		// A position for an id that is not in the save is dropped.
		expect(Object.keys(floor.positions).sort()).toEqual(
			[ids.desk, ids.objects[0], ids.icon, ids.label].sort(),
		);
		expect(floor.positions[ids.desk]).toEqual({ x: 50, y: 60, rotation: 90 });

		const desk = floor.spaces.find((s: any) => s._id === ids.desk);
		expect(desk).toMatchObject({
			place_id: tree.floor._id,
			space_type_id: DESK_TYPE,
			label: "D-1",
			template_id: deskTemplate,
			capacity: null,
			slots: 1,
			is_reservable: true,
			is_active: true,
			amenity_ids: [],
			assignments: [],
		});
		expect(desk.orderKey).toBeTruthy();
		expect(floor.spaces.find((s: any) => s._id === ids.room).capacity).toBe(8);
		expect(floor.objects[0]).toMatchObject({ _id: ids.objects[0], theme: "oak", name: "Object 0" });
		expect(floor.icons[0]).toMatchObject({ _id: ids.icon, name: "Lift", size_tier: "room" });
		expect(floor.labels[0]).toMatchObject({ _id: ids.label, text: "North wing", fontSize: 16 });

		const [entry] = await db.select().from(auditLogs).where(eq(auditLogs.action, "map.saved"));
		expect(entry?.resourceId).toBe(tree.floor._id);
	});

	it("creates, updates and deletes records in one save", async () => {
		const { ids, body } = draft();
		await save(body);
		const newDesk = newId();
		const newObject = newId();
		const next = {
			...body,
			spaces: [
				{ ...body.spaces[0], label: "D-100", is_active: false },
				{ _id: newDesk, space_type_id: DESK_TYPE, label: "D-2", template_id: deskTemplate },
			],
			trace: trace(),
			objects: [
				{ ...body.objects[0], name: "Renamed", theme: undefined },
				body.objects[2],
				{ _id: newObject, template_id: objectTemplate, name: "New" },
			],
			icons: [],
			labels: [{ ...body.labels[0], text: "South wing", color: "#ff0000" }],
			positions: { [ids.desk]: { x: 1, y: 1 }, [newDesk]: { x: 2, y: 2 } },
		};
		const res = await save(next);
		expect(res.status).toBe(200);
		const { summary, floor } = await json(res);
		expect(summary).toMatchObject({
			spaces: { created: 1, updated: 1, deleted: 1 },
			objects: { created: 1, updated: 1, deleted: 1 },
			icons: { created: 0, updated: 0, deleted: 1 },
			labels: { created: 0, updated: 1, deleted: 0 },
		});
		expect(floor.spaces.map((s: any) => s.label).sort()).toEqual(["D-100", "D-2"]);
		expect(floor.spaces.find((s: any) => s._id === ids.desk).is_active).toBe(false);
		expect(floor.objects.map((o: any) => o.name)).toEqual(["Renamed", "Object 2", "New"]);
		expect(floor.objects[0].theme).toBeUndefined();
		expect(floor.icons).toEqual([]);
		expect(floor.labels[0]).toMatchObject({ text: "South wing", color: "#ff0000" });
		expect(floor.trace.sections).toEqual([]);
		expect(Object.keys(floor.positions).sort()).toEqual([ids.desk, newDesk].sort());

		// The room is soft deleted, not removed.
		const [room] = await db.select().from(spaces).where(eq(spaces.id, ids.room));
		expect(room?.deletedAt).toBeInstanceOf(Date);
		expect(room?.deletionReason).toBe("admin");
		expect(room?.deletedBy).toMatch(/^[0-9a-f]{24}$/);
	});

	it("keeps the draw order the client sent", async () => {
		const { ids, body } = draft();
		await save(body);
		expect((await load()).objects.map((o: any) => o._id)).toEqual(ids.objects);

		const reversed = [...body.objects].reverse();
		const res = await json(await save({ ...body, objects: reversed }));
		expect(res.summary.objects).toEqual({ created: 0, updated: 0, deleted: 0 });
		expect(res.floor.objects.map((o: any) => o._id)).toEqual([...ids.objects].reverse());

		// Dropping the first and adding one at the front keeps the rest in order.
		const front = newId();
		const mixed = [
			{ _id: front, template_id: objectTemplate, name: "Front" },
			...reversed.slice(1),
		];
		await save({ ...body, objects: mixed });
		const floor = await load();
		expect(floor.objects.map((o: any) => o._id)).toEqual(mixed.map((o) => o._id));
		expect(floor.objects.map((o: any) => o.draw_order)).toEqual([0, 1, 2]);
		expect(
			(await json(await api(`/api/floor-objects/by-floor/${tree.floor._id}`))).map(
				(o: any) => o._id,
			),
		).toEqual(mixed.map((o) => o._id));
	});

	it("writes nothing when the save is invalid", async () => {
		const { body } = draft();
		const cases: [string, any][] = [
			["unknown_template", { ...body, icons: [{ ...body.icons[0], template_id: newId() }] }],
			[
				"unknown_space_type",
				{ ...body, spaces: [{ ...body.spaces[0], space_type_id: newId() }, body.spaces[1]] },
			],
			["malformed_id", { ...body, labels: [{ _id: "abc", text: "x" }] }],
			["duplicate_id", { ...body, labels: [...body.labels, ...body.labels] }],
			["unknown_linked_space", { ...body, spaces: [body.spaces[0]] }],
			["invalid_body", { ...body, objects: [{ ...body.objects[0], name: "" }] }],
		];
		for (const [code, bad] of cases) {
			const res = await save(bad);
			expect(res.status).toBe(400);
			const { error } = await json(res);
			expect(error.code).toBe("invalid_map");
			expect(error.details.map((d: any) => d.code)).toContain(code);
		}
		expect(await db.$count(spaces)).toBe(0);
		expect(await db.$count(floorObjects)).toBe(0);
		expect(await db.$count(traces)).toBe(0);

		await save(body);
		const before = await load();
		expect((await save({ ...body, trace: null })).status).toBe(400);
		expect(
			(await save({ ...body, spaces: [], icons: [{ ...body.icons[0], template_id: newId() }] }))
				.status,
		).toBe(400);
		expect(await load()).toEqual(before);
	});

	it("refuses an id that belongs to another floor", async () => {
		const { body } = draft();
		await save(body);
		const other = await json(
			await api("/api/places", {
				body: { name: "2", type: "Floor", parent_id: tree.building._id },
			}),
		);
		const res = await api(`/api/maps/${other._id}`, {
			method: "PUT",
			body: { ...body, trace: trace(body.spaces[1]._id) },
		});
		expect(res.status).toBe(400);
		const codes = (await json(res)).error.details.map((d: any) => d.code);
		expect(new Set(codes)).toEqual(new Set(["id_in_use"]));
		expect((await json(await api(`/api/maps/${other._id}`))).spaces).toEqual([]);
	});

	it("rolls the whole batch back when one statement fails", async () => {
		const stored = await floorMapRepository.load(db, tree.floor._id);
		expect(stored).not.toBeNull();
		const space = {
			_id: newId(),
			space_type_id: DESK_TYPE,
			label: "D-1",
			capacity: null,
			slots: 1,
			is_reservable: true,
			is_active: true,
		};
		const object = { _id: newId(), template_id: objectTemplate, name: null as unknown as string };
		const none = { create: [], update: [], delete: [], write: [] };
		await expect(
			floorMapRepository.write(db, tree.floor._id, {
				plan: {
					spaces: { create: [space], update: [], delete: [] },
					objects: { ...none, create: [object], write: [{ object, drawOrder: 0 }] },
					icons: none,
					labels: none,
					trace: null,
					positions: { [space._id]: { x: 1, y: 1, rotation: 0 } },
				},
				lastOrderKeys: new Map(),
				savedBy: "test",
				now: new Date(),
			}),
		).rejects.toThrow();
		expect(await db.$count(spaces)).toBe(0);
		expect((await load()).positions).toEqual({});
	});

	it("skips the trace and positions when nothing changed", async () => {
		const { body } = draft();
		const user = await seedUser("owner@example.com");
		const first = await commitFloorMap(db, tree.floor._id, body, user._id);
		expect(first).toMatchObject({ status: "saved", statements: 6 });
		const again = await commitFloorMap(db, tree.floor._id, body, user._id);
		expect(again).toMatchObject({ status: "saved", statements: 0 });

		const moved = {
			...body,
			positions: { ...body.positions, [body.spaces[0]._id]: { x: 0, y: 0 } },
		};
		expect(await commitFloorMap(db, tree.floor._id, moved, user._id)).toMatchObject({
			statements: 1,
		});
		const renamed = { ...moved, spaces: [{ ...body.spaces[0], label: "D-9" }, body.spaces[1]] };
		expect(await commitFloorMap(db, tree.floor._id, renamed, user._id)).toMatchObject({
			statements: 1,
		});
	});

	it("gives a space a new order key when its type changes and never reuses keys", async () => {
		const { ids, body } = draft();
		await save(body);
		const second = newId();
		const withSecond = {
			...body,
			spaces: [...body.spaces, { _id: second, space_type_id: ROOM_TYPE, label: "R-2" }],
		};
		await save(withSecond);
		const moved = {
			...withSecond,
			spaces: withSecond.spaces.map((s: any) =>
				s._id === ids.desk ? { ...s, space_type_id: ROOM_TYPE, template_id: undefined } : s,
			),
		};
		expect((await save(moved)).status).toBe(200);
		const rooms = (await load()).spaces.filter((s: any) => s.space_type_id === ROOM_TYPE);
		expect(rooms.map((s: any) => s._id)).toEqual([ids.room, second, ids.desk]);
		expect(new Set(rooms.map((s: any) => s.orderKey)).size).toBe(3);

		// Delete the last room, then add one: the deleted key is not handed out again.
		await save({ ...moved, spaces: moved.spaces.filter((s: any) => s._id !== ids.desk) });
		const third = newId();
		const res = await save({
			...moved,
			spaces: [
				...moved.spaces.filter((s: any) => s._id !== ids.desk),
				{ _id: third, space_type_id: ROOM_TYPE, label: "R-3" },
			],
		});
		expect(res.status).toBe(200);
	});

	it("cancels the future reservations of a deleted space", async () => {
		const { ids, body } = draft();
		await save(body);
		const member = await seedUser(MEMBER);
		const reservation = (date: string, end: Date, spaceId: string) => ({
			icalUid: newId(),
			spaceId,
			spaceTypeId: DESK_TYPE,
			placeId: tree.floor._id,
			createdBy: member._id,
			title: "Desk",
			isAllDay: false,
			date,
			startDatetime: new Date(end.getTime() - 3600_000),
			endDatetime: end,
			status: "confirmed" as const,
			organizerUserId: member._id,
			organizerEmail: member.email,
			checkInRequired: false,
			checkInStatus: "not_required",
		});
		const tomorrow = new Date(Date.now() + 86_400_000);
		const lastWeek = new Date(Date.now() - 7 * 86_400_000);
		const day = (d: Date) => d.toISOString().slice(0, 10);
		await db
			.insert(reservations)
			.values([
				reservation(day(tomorrow), tomorrow, ids.desk),
				reservation(day(lastWeek), lastWeek, ids.desk),
				reservation(day(tomorrow), tomorrow, ids.room),
			]);

		const impact = await json(
			await api(`/api/maps/${tree.floor._id}/deletion-impact`, {
				body: { space_ids: [ids.desk, "000000000000000000000000"] },
			}),
		);
		expect(impact.totals).toMatchObject({ spaces: 1, activeReservations: 1, affectedUsers: 1 });
		expect(impact.notFound).toEqual(["000000000000000000000000"]);

		const { desk: _gone, ...positions } = { desk: 0, ...body.positions };
		const res = await json(await save({ ...body, positions, spaces: [body.spaces[1]] }));
		expect(res.summary).toMatchObject({
			spaces: { created: 0, updated: 0, deleted: 1 },
			cancelledReservations: 1,
			affectedUsers: 1,
		});
		const rows = await db.select().from(reservations);
		const status = (spaceId: string, date: string) =>
			rows.find((r) => r.spaceId === spaceId && r.date === date);
		expect(status(ids.desk, day(tomorrow))).toMatchObject({
			status: "cancelled",
			cancellationReason: "space_deleted",
		});
		expect(status(ids.desk, day(lastWeek))?.status).toBe("confirmed");
		expect(status(ids.room, day(tomorrow))?.status).toBe("confirmed");
	});

	it("never makes an area of interest reservable", async () => {
		const id = newId();
		await save({
			trace: null,
			positions: {},
			spaces: [
				{
					_id: id,
					space_type_id: "000000000000000000000006",
					label: "Kitchen",
					is_reservable: true,
				},
			],
			objects: [],
			icons: [],
			labels: [],
		});
		expect((await load()).spaces[0].is_reservable).toBe(false);
	});
});

describe("trace, layout and floor record reads", () => {
	it("answers a floor without a trace the way the viewer expects", async () => {
		const res = await api(`/api/traces/by-place/${tree.floor._id}`, { as: MEMBER });
		expect(res.status).toBe(200);
		expect(await json(res)).toEqual({ error: "Trace not found" });
	});

	it("reads the trace, default layout, objects, icons and labels of a floor", async () => {
		const { ids, body } = draft();
		await save(body);
		const id = tree.floor._id;
		const read = async (path: string) => json(await api(path, { as: MEMBER }));
		expect((await read(`/api/traces/by-place/${id}`)).orientation).toBe(90);
		const layout = await read(`/api/layouts/by-floor/${id}/default`);
		expect(layout).toMatchObject({ floor_id: id, is_default: true, name: "Default" });
		expect(layout.positions[ids.desk]).toEqual({ x: 50, y: 60, rotation: 90 });
		expect(await read(`/api/floor-objects/by-floor/${id}`)).toHaveLength(3);
		expect(await read(`/api/floor-icons/by-floor/${id}`)).toHaveLength(1);
		expect(await read(`/api/floor-labels/by-floor/${id}`)).toHaveLength(1);
	});

	it("creates the default layout on first read", async () => {
		const path = `/api/layouts/by-floor/${tree.floor._id}/default`;
		const first = await json(await api(path));
		expect(first.positions).toEqual({});
		expect((await json(await api(path)))._id).toBe(first._id);
		expect((await api("/api/layouts/by-floor/000000000000000000000000/default")).status).toBe(404);
	});
});

function png(width: number, height: number): File {
	const bytes = new Uint8Array(33);
	bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
	new DataView(bytes.buffer).setUint32(16, width);
	new DataView(bytes.buffer).setUint32(20, height);
	return new File([bytes], "plan.png", { type: "image/png" });
}

describe("floor plan picture", () => {
	const path = () => `/api/traces/by-place/${tree.floor._id}/floorplan`;
	const upload = (file: File, extra: Record<string, string> = {}, as?: string) => {
		const form = new FormData();
		form.append("file", file);
		for (const [k, v] of Object.entries(extra)) form.append(k, v);
		return api(path(), { body: form, as });
	};

	it("stores the picture with its size and serves it", async () => {
		const res = await upload(png(800, 600));
		expect(res.status).toBe(200);
		const { url, naturalWidth, naturalHeight } = await json(res);
		expect([naturalWidth, naturalHeight]).toEqual([800, 600]);
		const stored = await json(await api(`/api/traces/by-place/${tree.floor._id}`));
		expect(stored).toMatchObject({
			background_image_url: url,
			background_image_natural_width: 800,
			background_image_natural_height: 600,
		});
		expect((await api(url)).status).toBe(200);
	});

	it("prefers the size the browser sent and survives a map save", async () => {
		const sized = await json(
			await upload(png(8, 6), { naturalWidth: "1600", naturalHeight: "1200" }),
		);
		expect(sized.naturalWidth).toBe(1600);
		const { body } = draft();
		await save(body);
		const floor = await load();
		expect(floor.trace.background_image_url).toBe(sized.url);
		expect(floor.trace.background_image_natural_height).toBe(1200);
	});

	it("deletes the picture", async () => {
		const { url } = await json(await upload(png(8, 6)));
		expect((await api(path(), { method: "DELETE" })).status).toBe(200);
		expect((await api(url)).status).toBe(404);
		const stored = await json(await api(`/api/traces/by-place/${tree.floor._id}`));
		expect(stored.background_image_url).toBeUndefined();
		expect(stored.background_image_natural_width).toBeUndefined();
		expect((await api(path(), { method: "DELETE" })).status).toBe(404);
	});

	it("rejects a file that is not an image and an unknown floor", async () => {
		const fake = new File([new Uint8Array([1, 2, 3, 4])], "x.png", { type: "image/png" });
		expect((await upload(fake)).status).toBe(400);
		const form = new FormData();
		form.append("file", png(8, 6));
		expect(
			(await api("/api/traces/by-place/000000000000000000000000/floorplan", { body: form })).status,
		).toBe(404);
	});
});

describe("map permissions", () => {
	it("lets a member read and refuses every write", async () => {
		const { body } = draft();
		await save(body);
		const id = tree.floor._id;
		for (const path of [
			`/api/maps/${id}`,
			`/api/traces/by-place/${id}`,
			`/api/layouts/by-floor/${id}/default`,
			`/api/floor-objects/by-floor/${id}`,
			`/api/floor-icons/by-floor/${id}`,
			`/api/floor-labels/by-floor/${id}`,
			"/api/space-visual-objects",
			"/api/object-templates",
			"/api/icon-templates",
		]) {
			expect((await api(path, { as: MEMBER })).status, path).toBe(200);
			expect((await api(path, { as: null })).status, path).toBe(503);
		}

		const form = new FormData();
		form.append("file", png(8, 6));
		const writes: [string, string, unknown][] = [
			["PUT", `/api/maps/${id}`, body],
			["POST", `/api/maps/${id}/deletion-impact`, { space_ids: [] }],
			["POST", `/api/maps/${id}/import`, { format: "x" }],
			["POST", `/api/traces/by-place/${id}/floorplan`, form],
			["DELETE", `/api/traces/by-place/${id}/floorplan`, undefined],
			["POST", "/api/setup/sync-library", undefined],
			["POST", "/api/setup/demo", undefined],
		];
		const before = await load();
		for (const [method, path, payload] of writes) {
			const res = await api(path, { method, body: payload, as: MEMBER });
			expect(res.status, `${method} ${path}`).toBe(403);
		}
		expect(await load()).toEqual(before);
	});
});
