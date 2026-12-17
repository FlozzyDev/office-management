import { describe, expect, it } from "vitest";
import {
	addIcon,
	addLabel,
	addObject,
	addSpace,
	createAreaSpace,
	floorMapToDraft,
	healFoundation,
	newRecordId,
	nextSpaceLabel,
	patchPositions,
	pruneOrphanVertices,
	removeRecords,
	removeSection,
	setZoneTitle,
	setZoneTitleSize,
	updateIcon,
	updateLabel,
	updateObject,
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

const [deskType, roomType] = spaceTypes;
const load = () => floorMapToDraft(makeFloor(), spaceTypes);

describe("newRecordId", () => {
	it("makes 24 lowercase hex characters, different every time", () => {
		const ids = new Set(Array.from({ length: 200 }, newRecordId));
		expect(ids.size).toBe(200);
		for (const id of ids) expect(id).toMatch(/^[0-9a-f]{24}$/);
	});
});

describe("nextSpaceLabel", () => {
	it("starts at 001 on an empty floor", () => {
		expect(nextSpaceLabel([], "D")).toBe("D-001");
	});

	it("continues after the highest number, gaps included", () => {
		expect(nextSpaceLabel([{ label: "D-001" }, { label: "D-007" }], "D")).toBe("D-008");
	});

	it("only counts labels of the same prefix and shape", () => {
		const spaces = [{ label: "MR-004" }, { label: "D-002" }, { label: "D-9x" }, { label: "Desk" }];
		expect(nextSpaceLabel(spaces, "D")).toBe("D-003");
		expect(nextSpaceLabel(spaces, "MR")).toBe("MR-005");
	});

	it("grows past three digits", () => {
		expect(nextSpaceLabel([{ label: "D-999" }], "D")).toBe("D-1000");
	});
});

describe("floorMapToDraft", () => {
	it("loads every slice", () => {
		const draft = load();
		expect(draft.foundation?.vertices).toHaveLength(4);
		expect(draft.floorPolygon).toHaveLength(4);
		expect(draft.floorTextureKey).toBe("planks.oak");
		expect(draft.orientation).toBe(90);
		expect(draft.pictureTransform).toEqual({ x: 10, y: 20, scale: 1.5 });
		expect(draft.pictureVisible).toBe(false);
		expect(draft.doors.get("door1")).toMatchObject({ x: 200, y: 0, wallType: "exterior" });
		expect(draft.doorColor).toBe("#112233");
		expect(draft.windows.size).toBe(1);
		expect(draft.wallThickness).toEqual({ exterior: 12, interior: 6 });
		expect(draft.bounds).toEqual({ x: -20, y: -20, width: 440, height: 340 });
		expect(draft.spaces).toHaveLength(3);
		expect(Object.keys(draft.positions)).toHaveLength(5);
	});

	it("gives an area its space's label, type and capacity", () => {
		const area = load().sections.get("section_room1");
		expect(area).toMatchObject({
			spaceId: ROOM_SPACE,
			spaceLabel: "Boardroom",
			spaceTypeName: "Meeting Room",
			spaceCapacity: 6,
		});
	});

	it("loads a floor with no trace as an empty map", () => {
		const draft = floorMapToDraft({ ...makeFloor(), trace: null }, spaceTypes);
		expect(draft.foundation).toBeNull();
		expect(draft.sections.size).toBe(0);
		expect(draft.floorVisible).toBe(true);
		expect(draft.orientation).toBe(0);
		expect(draft.spaces).toHaveLength(3);
	});
});

describe("walls", () => {
	it("healFoundation merges two vertices on the same spot", () => {
		const healed = healFoundation({
			type: "foundation",
			id: "foundation",
			strokeColor: "#000",
			vertices: [
				{ id: "a", x: 0, y: 0 },
				{ id: "b", x: 100, y: 0 },
				{ id: "b2", x: 100.5, y: 0 },
				{ id: "c", x: 100, y: 100 },
			],
			edges: [
				{ id: "ab", from: "a", to: "b", type: "exterior" },
				{ id: "b2c", from: "b2", to: "c", type: "exterior" },
			],
		});
		expect(healed.vertices.map((v) => v.id)).toEqual(["a", "b", "c"]);
		expect(healed.edges.map((e) => [e.from, e.to])).toEqual([
			["a", "b"],
			["b", "c"],
		]);
	});

	it("pruneOrphanVertices returns the same node when nothing is stray", () => {
		const foundation = load().foundation;
		if (!foundation) throw new Error("fixture has walls");
		expect(pruneOrphanVertices(foundation)).toBe(foundation);
		const withStray = {
			...foundation,
			vertices: [...foundation.vertices, { id: "s", x: 9, y: 9 }],
		};
		expect(pruneOrphanVertices(withStray).vertices).toHaveLength(4);
	});
});

describe("adding records", () => {
	it("a new desk gets the next free D number, capacity 1 and its position", () => {
		const draft = load();
		const next = addSpace(draft, {
			id: "f".repeat(24),
			floorId: FLOOR_ID,
			spaceType: deskType,
			templateId: DESK_TEMPLATE,
			position: { x: 1, y: 2, rotation: 0 },
		});
		const desk = next.spaces[next.spaces.length - 1];
		expect(desk).toMatchObject({
			_id: "f".repeat(24),
			label: "D-008",
			capacity: 1,
			is_reservable: true,
			is_active: true,
			template_id: DESK_TEMPLATE,
			place_id: FLOOR_ID,
		});
		expect(next.positions["f".repeat(24)]).toEqual({ x: 1, y: 2, rotation: 0 });
		expect(next.objects).toBe(draft.objects);
		expect(draft.spaces).toHaveLength(3);
	});

	it("two desks added in a row get consecutive numbers", () => {
		let draft = load();
		for (const id of ["a".repeat(24), "b".repeat(24)]) {
			draft = addSpace(draft, {
				id,
				floorId: FLOOR_ID,
				spaceType: deskType,
				templateId: DESK_TEMPLATE,
			});
		}
		expect(draft.spaces.slice(-2).map((s) => s.label)).toEqual(["D-008", "D-009"]);
	});

	it("adds objects, icons and labels with their positions", () => {
		let draft = load();
		draft = addObject(draft, {
			id: "1".repeat(24),
			floorId: FLOOR_ID,
			templateId: OBJECT_TEMPLATE,
			name: "Plant",
			theme: "grey",
			position: { x: 5, y: 5 },
		});
		draft = addIcon(draft, {
			id: "2".repeat(24),
			floorId: FLOOR_ID,
			templateId: ICON_TEMPLATE,
			name: "Stairs",
			color: "#ff0000",
			position: { x: 6, y: 6 },
		});
		draft = addLabel(draft, {
			id: "3".repeat(24),
			floorId: FLOOR_ID,
			text: "Hi",
			position: { x: 7, y: 7 },
		});
		expect(draft.objects.at(-1)).toEqual({
			_id: "1".repeat(24),
			floor_id: FLOOR_ID,
			template_id: OBJECT_TEMPLATE,
			name: "Plant",
		});
		expect(draft.icons.at(-1)).toMatchObject({ name: "Stairs", color: "#ff0000" });
		expect(draft.labels.at(-1)).toMatchObject({ text: "Hi", hasBackground: true });
		expect(draft.positions["3".repeat(24)]).toEqual({ x: 7, y: 7 });
	});

	it("createAreaSpace turns a drawn polygon into a room with its own label", () => {
		const draft = load();
		const drawn = new Map(draft.sections).set("section_new", {
			id: "section_new",
			rings: [
				[
					{ id: "p", x: 0, y: 0 },
					{ id: "q", x: 10, y: 0 },
					{ id: "r", x: 10, y: 10 },
				],
			],
			fill: "#fff",
			sectionType: "space-area" as const,
			source: "drawn" as const,
			centroid: [7, 3] as [number, number],
		});
		const next = createAreaSpace({ ...draft, sections: drawn }, "section_new", {
			id: "9".repeat(24),
			floorId: FLOOR_ID,
			spaceType: roomType,
		});
		expect(next.spaces.at(-1)).toMatchObject({ label: "MR-001", capacity: 2, template_id: null });
		expect(next.sections.get("section_new")).toMatchObject({
			spaceId: "9".repeat(24),
			spaceLabel: "MR-001",
			spaceTypeCategory: "room",
			label: { x: 7, y: 3, fontSize: 16 },
		});
		expect(next.positions).toBe(draft.positions);
	});
});

describe("changing records", () => {
	it("updateSpace keeps an area's label and capacity in step", () => {
		const next = updateSpace(load(), ROOM_SPACE, { label: "Atrium", capacity: 12 });
		expect(next.spaces.find((s) => s._id === ROOM_SPACE)).toMatchObject({
			label: "Atrium",
			capacity: 12,
		});
		expect(next.sections.get("section_room1")).toMatchObject({
			spaceLabel: "Atrium",
			spaceCapacity: 12,
		});
	});

	it("setZoneTitle keeps the name on one line and the drawn lines beside it", () => {
		const base = load();
		const broken = setZoneTitle(base, ROOM_SPACE, "Board\nroom");
		expect(broken.spaces.find((s) => s._id === ROOM_SPACE)).toMatchObject({
			label: "Board room",
			label_lines: ["Board", "room"],
		});
		expect(broken.sections.get("section_room1")).toMatchObject({
			spaceLabel: "Board room",
			spaceLabelLines: ["Board", "room"],
		});

		const joined = setZoneTitle(broken, ROOM_SPACE, "Board room");
		const space = joined.spaces.find((s) => s._id === ROOM_SPACE);
		expect(space?.label).toBe("Board room");
		expect(space?.label_lines).toBeUndefined();
		expect(joined.sections.get("section_room1")?.spaceLabelLines).toBeUndefined();
	});

	it("setZoneTitle trims, drops empty lines and holds three lines", () => {
		const base = load();
		const next = setZoneTitle(base, ROOM_SPACE, "  North \n\n wing\nroom\nfour ");
		expect(next.spaces.find((s) => s._id === ROOM_SPACE)).toMatchObject({
			label: "North wing room four",
			label_lines: ["North", "wing", "room four"],
		});
	});

	it("setZoneTitle changes nothing for empty text or the title it already has", () => {
		const base = load();
		expect(setZoneTitle(base, ROOM_SPACE, " \n ")).toBe(base);
		expect(setZoneTitle(base, ROOM_SPACE, "Boardroom")).toBe(base);
		expect(setZoneTitle(base, ROOM_SPACE, "Boardroom\n")).toBe(base);
		const broken = setZoneTitle(base, ROOM_SPACE, "Board\nroom");
		expect(setZoneTitle(broken, ROOM_SPACE, "Board\nroom ")).toBe(broken);
		expect(setZoneTitle(base, "nope", "X")).toBe(base);
	});

	it("loads a broken title onto the area", () => {
		const floor = makeFloor();
		const room = floor.spaces.find((s) => s._id === ROOM_SPACE);
		if (!room) throw new Error("no room");
		room.label = "Board room";
		room.label_lines = ["Board", "room"];
		const draft = floorMapToDraft(floor, spaceTypes);
		expect(draft.sections.get("section_room1")?.spaceLabelLines).toEqual(["Board", "room"]);
	});

	it("setZoneTitleSize sets a size inside the limits and hands it back to auto", () => {
		const limits = { min: 8, max: 84 };
		const base = load();
		const set = setZoneTitleSize(base, "section_room1", 30.4, limits);
		expect(set.sections.get("section_room1")?.label).toEqual({
			x: 100,
			y: 75,
			fontSize: 30,
			sizeOverride: true,
		});
		expect(set.spaces).toBe(base.spaces);
		expect(setZoneTitleSize(set, "section_room1", 30, limits)).toBe(set);
		expect(
			setZoneTitleSize(set, "section_room1", 2, limits).sections.get("section_room1")?.label,
		).toMatchObject({ fontSize: 8, sizeOverride: true });
		expect(
			setZoneTitleSize(set, "section_room1", 900, limits).sections.get("section_room1")?.label,
		).toMatchObject({ fontSize: 84, sizeOverride: true });

		const auto = setZoneTitleSize(set, "section_room1", null, limits);
		expect(auto.sections.get("section_room1")?.label).toEqual({ x: 100, y: 75, fontSize: 16 });
		expect(setZoneTitleSize(base, "section_room1", null, limits)).toBe(base);
		expect(setZoneTitleSize(base, "nope", 30, limits)).toBe(base);
	});

	it("setZoneTitleSize leaves a dragged label where it is", () => {
		const base = load();
		const sections = new Map(base.sections);
		const room = sections.get("section_room1");
		if (!room?.label) throw new Error("no label");
		sections.set("section_room1", {
			...room,
			label: { ...room.label, x: 40, y: 50, positionOverride: true },
		});
		const set = setZoneTitleSize({ ...base, sections }, "section_room1", 22, { min: 8, max: 84 });
		expect(set.sections.get("section_room1")?.label).toEqual({
			x: 40,
			y: 50,
			positionOverride: true,
			fontSize: 22,
			sizeOverride: true,
		});
	});

	it("updateSpace on a desk leaves the sections untouched", () => {
		const draft = load();
		const next = updateSpace(draft, DESK_1, { label: "Front desk" });
		expect(next.sections).toBe(draft.sections);
		expect(next.spaces[0].label).toBe("Front desk");
	});

	it("updates objects, icons and labels", () => {
		let draft = load();
		draft = updateObject(draft, OBJECT_1, { theme: "walnut", name: "Sofa" });
		draft = updateIcon(draft, ICON_1, { name: "Way out", color: "#00ff00", show_label: false });
		draft = updateLabel(draft, LABEL_1, { text: "South wing", fontSize: 24 });
		expect(draft.objects[0]).toMatchObject({ theme: "walnut", name: "Sofa" });
		expect(draft.icons[0]).toMatchObject({ name: "Way out", color: "#00ff00", show_label: false });
		expect(draft.labels[0]).toMatchObject({ text: "South wing", fontSize: 24 });
	});

	it("an update for an unknown id returns the same draft", () => {
		const draft = load();
		expect(updateObject(draft, "nope", { name: "x" })).toBe(draft);
		expect(updateSpace(draft, "nope", { label: "x" })).toBe(draft);
	});

	it("patchPositions merges fields and skips ids with no position", () => {
		const draft = load();
		const next = patchPositions(draft, {
			[DESK_2]: { rotation: 180 },
			[ROOM_SPACE]: { x: 1 },
		});
		expect(next.positions[DESK_2]).toEqual({
			x: 120,
			y: 200,
			rotation: 180,
			labelOffset: { dx: 2, dy: 3 },
		});
		expect(next.positions[ROOM_SPACE]).toBeUndefined();
		expect(patchPositions(draft, { [ROOM_SPACE]: { x: 1 } })).toBe(draft);
	});
});

describe("removing records", () => {
	it("removes a desk and its position", () => {
		const next = removeRecords(load(), "space", [DESK_1]);
		expect(next.spaces.map((s) => s._id)).toEqual([DESK_2, ROOM_SPACE]);
		expect(next.positions[DESK_1]).toBeUndefined();
		expect(next.sections.size).toBe(2);
	});

	it("removing an area's space removes the area", () => {
		const next = removeRecords(load(), "space", [ROOM_SPACE]);
		expect(next.sections.has("section_room1")).toBe(false);
		expect(next.sections.has("section_fill1")).toBe(true);
	});

	it("removes several of a kind in one go", () => {
		const next = removeRecords(load(), "space", [DESK_1, DESK_2]);
		expect(next.spaces).toHaveLength(1);
		expect(Object.keys(next.positions)).toHaveLength(3);
	});

	it("removes objects, icons and labels", () => {
		let draft = load();
		draft = removeRecords(draft, "object", [OBJECT_1]);
		draft = removeRecords(draft, "icon", [ICON_1]);
		draft = removeRecords(draft, "label", [LABEL_1]);
		expect(draft.objects).toHaveLength(0);
		expect(draft.icons).toHaveLength(0);
		expect(draft.labels).toHaveLength(0);
		expect(Object.keys(draft.positions).sort()).toEqual([DESK_1, DESK_2].sort());
	});

	it("an object takes the space that made it bookable with it", () => {
		const draft = load();
		const linked = { ...draft, objects: [{ ...draft.objects[0], linked_space_id: DESK_1 }] };
		const next = removeRecords(linked, "object", [OBJECT_1]);
		expect(next.spaces.some((s) => s._id === DESK_1)).toBe(false);
		expect(next.positions[DESK_1]).toBeUndefined();
	});

	it("removing a space unlinks the object that pointed at it", () => {
		const draft = load();
		const linked = { ...draft, objects: [{ ...draft.objects[0], linked_space_id: DESK_1 }] };
		const next = removeRecords(linked, "space", [DESK_1]);
		expect(next.objects[0].linked_space_id).toBeUndefined();
	});

	it("removeSection drops a filler alone and an area with its space", () => {
		const draft = load();
		const noFiller = removeSection(draft, "section_fill1");
		expect(noFiller.sections.size).toBe(1);
		expect(noFiller.spaces).toBe(draft.spaces);
		const noRoom = removeSection(draft, "section_room1");
		expect(noRoom.sections.has("section_room1")).toBe(false);
		expect(noRoom.spaces.some((s) => s._id === ROOM_SPACE)).toBe(false);
	});
});
