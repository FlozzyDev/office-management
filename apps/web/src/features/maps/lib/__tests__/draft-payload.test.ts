import { ApiError } from "@/lib/api/client";
import { describe, expect, it } from "vitest";
import {
	describeDraftChanges,
	describeSaveError,
	draftToPayload,
	summarizeDraftChanges,
} from "../draft-payload";
import {
	addIcon,
	addLabel,
	addObject,
	addSpace,
	floorMapToDraft,
	patchPositions,
	removeRecords,
	removeSection,
	setZoneTitle,
	setZoneTitleSize,
	updateSpace,
} from "../map-draft";
import {
	DESK_1,
	DESK_2,
	DESK_TEMPLATE,
	FLOOR_ID,
	ICON_1,
	ICON_TEMPLATE,
	LABEL_1,
	OBJECT_1,
	OBJECT_TEMPLATE,
	ROOM_SPACE,
	makeFloor,
	spaceTypes,
} from "./floor-fixture";

const load = () => floorMapToDraft(makeFloor(), spaceTypes);
const newId = (c: string) => c.repeat(24);

describe("draftToPayload", () => {
	it("sends back the floor it was loaded from", () => {
		const floor = makeFloor();
		const payload = draftToPayload(load());
		const trace = floor.trace as NonNullable<typeof floor.trace>;

		expect(payload.positions).toEqual(floor.positions);
		expect(payload.spaces.map((s) => [s._id, s.label, s.space_type_id, s.capacity])).toEqual(
			floor.spaces.map((s) => [s._id, s.label, s.space_type_id, s.capacity]),
		);
		expect(payload.objects).toEqual([
			{
				_id: OBJECT_1,
				template_id: OBJECT_TEMPLATE,
				name: "Couch",
				theme: "oak",
				description: undefined,
				linked_space_id: undefined,
			},
		]);
		expect(payload.icons[0]).toMatchObject({
			_id: ICON_1,
			template_id: ICON_TEMPLATE,
			name: "Exit",
		});
		expect(payload.labels[0]).toMatchObject({ _id: LABEL_1, text: "North wing", fontSize: 16 });

		expect(payload.trace).toMatchObject({
			foundation: trace.foundation,
			wall_thickness: trace.wall_thickness,
			floor_polygon: trace.floor_polygon,
			floor_texture_key: "planks.oak",
			floor_visible: true,
			door_color: "#112233",
			background_image_transform: { x: 10, y: 20, scale: 1.5 },
			background_image_visible: false,
			bounds: trace.bounds,
			orientation: 90,
		});
		expect(payload.trace?.doors).toEqual([
			expect.objectContaining({ door_id: "door1", x: 200, y: 0, wall_type: "exterior" }),
		]);
		expect(payload.trace?.windows).toEqual([
			{ window_id: "win1", x1: 400, y1: 100, x2: 400, y2: 200, wall_type: "exterior" },
		]);
		expect(payload.trace?.sections?.map((s) => [s.section_id, s.type, s.linked_space_id])).toEqual([
			["room1", "space-area", ROOM_SPACE],
			["fill1", "wall-filler", undefined],
		]);
		expect(payload.trace?.sections?.[0].polygon_coordinates).toEqual(
			trace.sections?.[0].polygon_coordinates,
		);
	});

	it("is stable: a payload loaded again gives the same payload", () => {
		const first = draftToPayload(load());
		const again = draftToPayload(
			floorMapToDraft(
				{
					...makeFloor(),
					trace: { ...makeFloor().trace, ...first.trace } as never,
					positions: first.positions,
				},
				spaceTypes,
			),
		);
		expect(again).toEqual(first);
	});

	it("leaves out positions of things that are gone and the transient scale", () => {
		const draft = patchPositions(removeRecords(load(), "space", [DESK_1]), {
			[DESK_2]: { scale: 1.2 },
		});
		const payload = draftToPayload({
			...draft,
			positions: { ...draft.positions, stale: { x: 1, y: 1 } },
		});
		expect(payload.positions[DESK_1]).toBeUndefined();
		expect(payload.positions.stale).toBeUndefined();
		expect(payload.positions[DESK_2]).not.toHaveProperty("scale");
	});

	it("never sends a stray vertex", () => {
		const draft = load();
		const foundation = draft.foundation as NonNullable<typeof draft.foundation>;
		const payload = draftToPayload({
			...draft,
			foundation: { ...foundation, vertices: [...foundation.vertices, { id: "s", x: 9, y: 9 }] },
		});
		expect(payload.trace?.foundation?.vertices).toHaveLength(4);
	});

	it("sends no trace when asked, and other bounds when given", () => {
		expect(draftToPayload(load(), { omitTrace: true }).trace).toBeNull();
		const bounds = { x: 1, y: 2, width: 3, height: 4 };
		expect(draftToPayload(load(), { bounds }).trace?.bounds).toEqual(bounds);
	});

	it("sends label lines only when there are some", () => {
		const base = load();
		expect(draftToPayload(base).spaces[0].label_lines).toBeUndefined();
		const two = updateSpace(base, DESK_1, { label_lines: ["Front", "desk"] });
		expect(draftToPayload(two).spaces[0].label_lines).toEqual(["Front", "desk"]);
		const none = updateSpace(two, DESK_1, { label_lines: [] });
		expect(draftToPayload(none).spaces[0].label_lines).toBeUndefined();
	});
});

describe("summarizeDraftChanges", () => {
	it("an untouched draft has nothing to save", () => {
		const base = load();
		const summary = summarizeDraftChanges(base, base);
		expect(summary.total).toBe(0);
		expect(summary.traceChanged).toBe(false);
		expect(describeDraftChanges(summary)).toEqual([]);
	});

	it("a draft edited back to where it started has nothing to save", () => {
		const base = load();
		const there = updateSpace(base, DESK_1, { label: "X" });
		const back = updateSpace(there, DESK_1, { label: "D-001" });
		expect(back).not.toBe(base);
		expect(summarizeDraftChanges(base, back).total).toBe(0);
	});

	it("counts added, changed and removed records per kind", () => {
		const base = load();
		let draft = base;
		for (const c of ["a", "b"]) {
			draft = addSpace(draft, {
				id: newId(c),
				floorId: FLOOR_ID,
				spaceType: spaceTypes[0],
				templateId: DESK_TEMPLATE,
				position: { x: 0, y: 0 },
			});
		}
		draft = updateSpace(draft, DESK_1, { label: "Front" });
		draft = removeRecords(draft, "space", [DESK_2]);
		draft = addObject(draft, {
			id: newId("c"),
			floorId: FLOOR_ID,
			templateId: OBJECT_TEMPLATE,
			name: "Plant",
			position: { x: 0, y: 0 },
		});
		draft = patchPositions(draft, { [OBJECT_1]: { rotation: 90 } });
		draft = addIcon(draft, {
			id: newId("d"),
			floorId: FLOOR_ID,
			templateId: ICON_TEMPLATE,
			name: "Lift",
			position: { x: 0, y: 0 },
		});
		draft = removeRecords(draft, "icon", [ICON_1]);
		draft = addLabel(draft, {
			id: newId("e"),
			floorId: FLOOR_ID,
			text: "Hi",
			position: { x: 0, y: 0 },
		});

		const summary = summarizeDraftChanges(base, draft);
		expect(summary.kinds.spaces).toEqual({ created: 2, changed: 1, deleted: 1 });
		expect(summary.kinds.objects).toEqual({ created: 1, changed: 1, deleted: 0 });
		expect(summary.kinds.icons).toEqual({ created: 1, changed: 0, deleted: 1 });
		expect(summary.kinds.labels).toEqual({ created: 1, changed: 0, deleted: 0 });
		expect(summary.deletedSpaceIds).toEqual([DESK_2]);
		expect(summary.traceChanged).toBe(false);
		expect(summary.total).toBe(9);
		expect(describeDraftChanges(summary)).toEqual([
			"Spaces: 2 added, 1 changed, 1 removed",
			"Objects: 1 added, 1 changed",
			"Icons: 1 added, 1 removed",
			"Labels: 1 added",
		]);
	});

	it("a record added and removed again is not counted, and is not a stored deletion", () => {
		const base = load();
		const added = addSpace(base, {
			id: newId("a"),
			floorId: FLOOR_ID,
			spaceType: spaceTypes[0],
			templateId: DESK_TEMPLATE,
		});
		const summary = summarizeDraftChanges(base, removeRecords(added, "space", [newId("a")]));
		expect(summary.total).toBe(0);
		expect(summary.deletedSpaceIds).toEqual([]);
	});

	it("counts a room as an area, not as a space", () => {
		const base = load();
		const renamed = summarizeDraftChanges(base, updateSpace(base, ROOM_SPACE, { label: "Atrium" }));
		expect(renamed.kinds.areas).toEqual({ created: 0, changed: 1, deleted: 0 });
		expect(renamed.kinds.spaces).toEqual({ created: 0, changed: 0, deleted: 0 });

		const removed = summarizeDraftChanges(base, removeSection(base, "section_room1"));
		expect(removed.kinds.areas.deleted).toBe(1);
		expect(removed.deletedSpaceIds).toEqual([ROOM_SPACE]);
		expect(removed.traceChanged).toBe(true);
	});

	it("sends a room's broken title as its lines and its one-line name", () => {
		const draft = setZoneTitle(load(), ROOM_SPACE, "Board\nroom");
		const room = draftToPayload(draft).spaces.find((s) => s._id === ROOM_SPACE);
		expect(room).toMatchObject({ label: "Board room", label_lines: ["Board", "room"] });
	});

	it("sends a set title size on the area's label, and none for auto", () => {
		const limits = { min: 8, max: 84 };
		const base = load();
		const labelOf = (draft: typeof base) =>
			draftToPayload(draft).trace?.sections?.find((s) => s.section_id === "room1")?.label;
		expect(labelOf(base)).toEqual({ x: 100, y: 75, fontSize: 16 });
		const set = setZoneTitleSize(base, "section_room1", 40, limits);
		expect(labelOf(set)).toEqual({ x: 100, y: 75, fontSize: 40, sizeOverride: true });
		expect(
			JSON.parse(JSON.stringify(labelOf(setZoneTitleSize(set, "section_room1", null, limits)))),
		).toEqual({ x: 100, y: 75, fontSize: 16 });
	});

	it("counts a title or title size change as one changed area", () => {
		const limits = { min: 8, max: 84 };
		const base = load();
		const broken = setZoneTitle(base, ROOM_SPACE, "Board\nroom");
		const sized = setZoneTitleSize(broken, "section_room1", 40, limits);
		for (const draft of [broken, sized, setZoneTitleSize(base, "section_room1", 40, limits)]) {
			const summary = summarizeDraftChanges(base, draft);
			expect(summary.kinds.areas).toEqual({ created: 0, changed: 1, deleted: 0 });
			expect(summary.kinds.spaces).toEqual({ created: 0, changed: 0, deleted: 0 });
			expect(describeDraftChanges(summary)).toEqual(["Areas: 1 changed"]);
			expect(summary.traceChanged).toBe(true);
		}
	});

	it("a title broken, sized and put back has nothing to save", () => {
		const limits = { min: 8, max: 84 };
		const base = load();
		let draft = setZoneTitle(base, ROOM_SPACE, "Board\nroom");
		draft = setZoneTitleSize(draft, "section_room1", 40, limits);
		draft = setZoneTitleSize(draft, "section_room1", null, limits);
		draft = setZoneTitle(draft, ROOM_SPACE, "Boardroom");
		expect(draft).not.toBe(base);
		expect(summarizeDraftChanges(base, draft).total).toBe(0);
	});

	it("counts doors, windows and fillers", () => {
		const base = load();
		const doors = new Map(base.doors);
		doors.set("door2", { id: "door2", x: 0, y: 150, wallType: "exterior" });
		const door1 = doors.get("door1");
		if (door1) doors.set("door1", { ...door1, x: 210 });
		const draft = removeSection({ ...base, doors, windows: new Map() }, "section_fill1");

		const summary = summarizeDraftChanges(base, draft);
		expect(summary.kinds.doors).toEqual({ created: 1, changed: 1, deleted: 0 });
		expect(summary.kinds.windows).toEqual({ created: 0, changed: 0, deleted: 1 });
		expect(summary.kinds.fillers).toEqual({ created: 0, changed: 0, deleted: 1 });
		expect(summary.wallsChanged).toBe(false);
		expect(summary.traceChanged).toBe(true);
	});

	it("reports walls and floor settings as one line each", () => {
		const base = load();
		const foundation = base.foundation as NonNullable<typeof base.foundation>;
		const draft = {
			...base,
			foundation: {
				...foundation,
				vertices: foundation.vertices.map((v) => (v.id === "c" ? { ...v, x: 450 } : v)),
			},
			floorTextureKey: "porcelain.cream",
			orientation: 180 as const,
			doorColor: "#000000",
		};
		const summary = summarizeDraftChanges(base, draft);
		expect(summary.wallsChanged).toBe(true);
		expect(summary.floorChanged).toBe(true);
		expect(summary.total).toBe(2);
		expect(describeDraftChanges(summary)).toEqual(["Walls changed", "Floor settings changed"]);
	});

	it("ignores bounds", () => {
		const base = load();
		const moved = { ...base, bounds: { x: 0, y: 0, width: 1, height: 1 } };
		expect(summarizeDraftChanges(base, moved).total).toBe(0);
	});
});

describe("describeSaveError", () => {
	const apiError = (status: number, body: unknown) =>
		new ApiError(status, "Request failed", body as Record<string, unknown>);

	it("lists what the server refused", () => {
		const text = describeSaveError(
			apiError(400, {
				error: {
					code: "invalid_map",
					details: [
						{ message: "Two spaces are named D-001" },
						{ message: "A door is not on a wall" },
					],
				},
			}),
		);
		expect(text.message).toMatch(/not saved/);
		expect(text.details).toEqual(["Two spaces are named D-001", "A door is not on a wall"]);
	});

	it("names the step a save stopped at", () => {
		const text = describeSaveError(
			apiError(500, {
				error: { code: "map_save_failed", details: { step: "spaces", completedSteps: ["trace"] } },
			}),
		);
		expect(text.message).toContain('"spaces"');
		expect(text.message).toMatch(/still here/);
		expect(text.details).toEqual([]);
	});

	it("has a plain message for anything else", () => {
		expect(describeSaveError(new Error("offline")).message).toMatch(/could not be saved/);
		expect(describeSaveError(apiError(403, { error: "Forbidden" })).details).toEqual([]);
	});
});
