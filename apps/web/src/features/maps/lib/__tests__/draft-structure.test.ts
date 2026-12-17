import { beforeEach, describe, expect, it } from "vitest";
import { useDoorEditStore } from "../../store/door-edit-store";
import { useDrawnEditStore } from "../../store/drawn-edit-store";
import { useFoundationEditStore } from "../../store/foundation-edit-store";
import { getDraft, useMapDraftStore } from "../../store/map-draft-store";
import { useSelectionStore } from "../../store/selection-store";
import { outlineFromBoundary } from "../../hooks/useSectionFillTool";
import { endBuilderSession } from "../builder-session";
import { redoDraft, undoDraft } from "../draft-history";
import { draftToPayload, summarizeDraftChanges } from "../draft-payload";
import {
	addRect,
	addStair,
	duplicateRect,
	removeRect,
	removeStair,
	removeWallEdges,
	replaceStair,
	rotateMap,
	setIconTier,
	setWallThickness,
	toggleFlip,
	updateDoor,
	updateRect,
} from "../draft-structure";
import { floorMapToDraft } from "../map-draft";
import { DESK_1, ICON_1, OBJECT_1, makeFloor, spaceTypes } from "./floor-fixture";

const base = () => floorMapToDraft(makeFloor(), spaceTypes);
const counter = {
	id: "r1",
	kind: "counter" as const,
	x: 100,
	y: 50,
	width: 200,
	height: 40,
	rotation: 0,
};
const stair = {
	stair_id: "s1",
	kind: "straight" as const,
	up: "n" as const,
	x: 100,
	y: 100,
	width: 64,
	height: 140,
};

describe("draft operations: walls", () => {
	it("sets one wall thickness inside the limits and keeps the other", () => {
		const next = setWallThickness(base(), "interior", 9);
		expect(next.wallThickness).toEqual({ exterior: 12, interior: 9 });
		expect(setWallThickness(base(), "exterior", 9999).wallThickness?.exterior).toBe(64);
		expect(setWallThickness(base(), "exterior", 0).wallThickness?.exterior).toBe(4);
		const draft = base();
		expect(setWallThickness(draft, "exterior", 12)).toBe(draft);
	});

	it("a floor with no stored thickness gets both values on the first change", () => {
		const draft = { ...base(), wallThickness: undefined };
		expect(setWallThickness(draft, "interior", 10).wallThickness).toEqual({
			exterior: 24,
			interior: 10,
		});
	});

	it("removing a wall takes its door, leaves the window on another wall, and drops loose corners", () => {
		const next = removeWallEdges(base(), ["ab"]);
		expect(next.foundation?.edges.map((e) => e.id)).toEqual(["bc", "cd", "da"]);
		expect(next.foundation?.vertices).toHaveLength(4);
		expect(next.doors.size).toBe(0);
		expect(next.windows.size).toBe(1);

		const two = removeWallEdges(base(), ["ab", "bc"]);
		expect(two.foundation?.vertices.map((v) => v.id)).toEqual(["a", "c", "d"]);
		expect(two.windows.size).toBe(0);

		const draft = base();
		expect(removeWallEdges(draft, ["nope"])).toBe(draft);
	});

	it("the payload carries the thickness", () => {
		const payload = draftToPayload(setWallThickness(base(), "exterior", 30));
		expect(payload.trace?.wall_thickness).toEqual({ exterior: 30, interior: 6 });
	});
});

describe("draft operations: doors", () => {
	it("sets length inside the limits, double, and kind", () => {
		let draft = updateDoor(base(), "door1", { length: 72, double: true });
		expect(draft.doors.get("door1")).toMatchObject({ length: 72, double: true });
		draft = updateDoor(draft, "door1", { length: 5 });
		expect(draft.doors.get("door1")?.length).toBe(20);
		expect(updateDoor(draft, "door1", { length: 9999 }).doors.get("door1")?.length).toBe(400);
		const short = {
			...draft,
			foundation: draft.foundation && {
				...draft.foundation,
				vertices: draft.foundation.vertices.map((v) => (v.id === "b" ? { ...v, x: 250 } : v)),
			},
		};
		expect(updateDoor(short, "door1", { length: 9999 }).doors.get("door1")?.length).toBe(250);
		draft = updateDoor(draft, "door1", { kind: "opening" });
		expect(draft.doors.get("door1")).toMatchObject({ kind: "opening", double: false });
		expect(updateDoor(draft, "door1", { kind: "opening" })).toBe(draft);
		expect(updateDoor(draft, "missing", { length: 50 })).toBe(draft);
	});

	it("saves length, double and kind", () => {
		const draft = updateDoor(base(), "door1", { length: 90, double: true, kind: "door" });
		expect(draftToPayload(draft).trace?.doors?.[0]).toMatchObject({
			door_id: "door1",
			length: 90,
			double: true,
			kind: "door",
		});
	});
});

describe("draft operations: counters and stairs", () => {
	it("adds, edits, duplicates and removes a rectangle", () => {
		let draft = addRect(base(), counter);
		draft = updateRect(draft, "r1", { kind: "cabinet", width: 99999, rotation: 450 });
		expect(draft.rects[0]).toMatchObject({ kind: "cabinet", width: 4000, rotation: 90, x: 100 });
		expect(updateRect(draft, "r1", { width: 4000 })).toBe(draft);
		draft = duplicateRect(draft, "r1", "r2", { x: 16, y: 16 });
		expect(draft.rects[1]).toMatchObject({ id: "r2", x: 116, y: 66, kind: "cabinet" });
		expect(duplicateRect(draft, "missing", "r3", { x: 0, y: 0 })).toBe(draft);
		draft = removeRect(draft, "r1");
		expect(draft.rects.map((r) => r.id)).toEqual(["r2"]);
		expect(removeRect(draft, "r1")).toBe(draft);
		expect(draftToPayload(draft).trace?.rects).toEqual(draft.rects);
	});

	it("adds, replaces and removes a stair", () => {
		let draft = addStair(base(), { ...stair, width: 1 });
		expect(draft.stairs[0].width).toBe(28);
		draft = replaceStair(draft, { ...draft.stairs[0], up: "e", height: 200 });
		expect(draft.stairs[0]).toMatchObject({ up: "e", height: 200 });
		expect(replaceStair(draft, draft.stairs[0])).toBe(draft);
		expect(draftToPayload(draft).trace?.stairs).toEqual(draft.stairs);
		draft = removeStair(draft, "s1");
		expect(draft.stairs).toEqual([]);
	});
});

describe("draft operations: flip and icon tiers", () => {
	it("flips and flips back", () => {
		const flipped = toggleFlip(base(), [DESK_1, OBJECT_1, "missing"]);
		expect(flipped.positions[DESK_1].flip).toBe(true);
		expect(flipped.positions[OBJECT_1].flip).toBe(true);
		expect(toggleFlip(flipped, [DESK_1]).positions[DESK_1].flip).toBe(false);
		expect(draftToPayload(flipped).positions?.[DESK_1]).toMatchObject({ flip: true });
	});

	it("a tier sets the stored tier and the long side", () => {
		const square = { width: 48, height: 48 };
		const room = setIconTier(base(), ICON_1, "room", square);
		expect(room.icons.find((i) => i._id === ICON_1)?.size_tier).toBe("room");
		expect(room.positions[ICON_1]).toMatchObject({ width: 64, height: 64, x: 350, y: 250 });
		const wide = setIconTier(base(), ICON_1, "large", { width: 48, height: 24 });
		expect(wide.positions[ICON_1]).toMatchObject({ width: 96, height: 48 });
		expect(setIconTier(base(), ICON_1, "item", square).positions[ICON_1].width).toBe(40);
	});
});

describe("draft operations: map rotation", () => {
	/** One of everything a rotation could disturb: walls, doors, windows, areas, stairs, counters, a flipped desk, label offsets. */
	const full = () =>
		toggleFlip(addStair(addRect(base(), { ...counter, rotation: 30 }), stair), [DESK_1]);

	it("turns the view a quarter and leaves every coordinate alone", () => {
		const start = { ...full(), orientation: 0 as const };
		const turned = rotateMap(start, 90);
		expect(turned.orientation).toBe(90);
		for (const key of Object.keys(start) as Array<keyof typeof start>) {
			if (key !== "orientation") expect(turned[key], key).toBe(start[key]);
		}
		expect(start.stairs).toHaveLength(1);
		expect(start.rects).toHaveLength(1);
		expect(start.doors.size).toBe(1);
		expect(start.windows.size).toBe(1);
		expect(start.sections.get("section_room1")?.label).toMatchObject({ x: 100, y: 75 });
		expect(start.positions[DESK_1].flip).toBe(true);
	});

	it("four turns either way return the draft to its start exactly", () => {
		const start = full();
		let right = start;
		let left = start;
		const seen: number[] = [];
		for (let i = 0; i < 4; i++) {
			right = rotateMap(right, 90);
			left = rotateMap(left, 270);
			seen.push(right.orientation, left.orientation);
		}
		expect(seen).toEqual([180, 0, 270, 270, 0, 180, 90, 90]);
		expect(right).toEqual(start);
		expect(left).toEqual(start);
		expect(rotateMap(rotateMap(start, 90), 270)).toEqual(start);
		expect(draftToPayload(right)).toEqual(draftToPayload(start));
	});

	it("each turn is one undo step, and four leave nothing to save", () => {
		endBuilderSession();
		const draftStore = () => useMapDraftStore.getState();
		draftStore().load(makeFloor(), spaceTypes);
		const start = getDraft();
		for (let i = 1; i <= 4; i++) {
			draftStore().edit((doc) => rotateMap(doc, 90));
			expect(draftStore().past).toHaveLength(i);
		}
		expect(getDraft()).toEqual(start);
		expect(summarizeDraftChanges(draftStore().base, getDraft()).total).toBe(0);
		undoDraft();
		expect(getDraft().orientation).toBe((start.orientation + 270) % 360);
		expect(getDraft().foundation).toBe(start.foundation);
	});
});

describe("fill tool outline", () => {
	it("lands every corner on a whole pixel", () => {
		const outline = outlineFromBoundary([
			{ x: 10.4, y: 10.6 },
			{ x: 210.3, y: 10.2 },
			{ x: 210.7, y: 160.5 },
			{ x: 10.1, y: 160.9 },
		]);
		expect(outline.length).toBeGreaterThanOrEqual(4);
		for (const v of outline) {
			expect(Number.isInteger(v.x)).toBe(true);
			expect(Number.isInteger(v.y)).toBe(true);
		}
	});
});

describe("stores: one undo step per edit", () => {
	const draftStore = () => useMapDraftStore.getState();

	beforeEach(() => {
		endBuilderSession();
		draftStore().load(makeFloor(), spaceTypes);
	});

	it("door panel edits", () => {
		const doors = useDoorEditStore.getState();
		doors.updateDoor("door1", { length: 72 });
		doors.updateDoor("door1", { double: true });
		expect(draftStore().past).toHaveLength(2);
		undoDraft();
		expect(getDraft().doors.get("door1")).toMatchObject({ length: 72 });
		expect(getDraft().doors.get("door1")?.double).toBeFalsy();
		undoDraft();
		expect(getDraft().doors.get("door1")?.length).toBeUndefined();
		redoDraft();
		expect(getDraft().doors.get("door1")?.length).toBe(72);
	});

	it("a new door takes the default length; the opening variant places an opening", () => {
		const doors = useDoorEditStore.getState();
		const doorId = doors.addDoor(100, 300, "exterior");
		expect(getDraft().doors.get(doorId)?.length).toBeUndefined();
		expect(getDraft().doors.get(doorId)?.kind).toBeUndefined();
		doors.setPlaceKind("opening");
		const openingId = useDoorEditStore.getState().addDoor(300, 300, "exterior");
		expect(getDraft().doors.get(openingId)?.kind).toBe("opening");
	});

	it("deleting a selected wall is one step that also takes its door", () => {
		const walls = useFoundationEditStore.getState();
		walls.selectEdge("ab");
		useFoundationEditStore.getState().deleteSelectedEdges();
		expect(getDraft().foundation?.edges).toHaveLength(3);
		expect(getDraft().doors.size).toBe(0);
		expect(useFoundationEditStore.getState().selectedEdgeIds.size).toBe(0);
		expect(draftStore().past).toHaveLength(1);
		undoDraft();
		expect(getDraft().foundation?.edges).toHaveLength(4);
		expect(getDraft().doors.size).toBe(1);
	});

	it("selecting a corner drops the wall selection, and undo drops a stale one", () => {
		const walls = () => useFoundationEditStore.getState();
		walls().selectEdge("ab");
		walls().selectVertex("a");
		expect(walls().selectedEdgeIds.size).toBe(0);
		walls().addVertex(500, 500, false);
		const added = getDraft().foundation?.vertices.at(-1)?.id ?? "";
		walls().addEdge("a", added, "interior");
		const edgeId = getDraft().foundation?.edges.at(-1)?.id ?? "";
		walls().selectEdge(edgeId);
		undoDraft();
		expect(walls().selectedEdgeIds.size).toBe(0);
	});

	it("counters: add selects it, nudges merge, delete clears the selection, undo restores", () => {
		const drawn = useDrawnEditStore.getState();
		const id = drawn.addRect({
			kind: "counter",
			x: 100,
			y: 50,
			width: 200,
			height: 40,
			rotation: 0,
		});
		expect(useSelectionStore.getState().selection).toEqual({ type: "drawn", kind: "rect", id });
		drawn.nudge("rect", id, 1, 0);
		drawn.nudge("rect", id, 1, 0);
		expect(getDraft().rects[0].x).toBe(102);
		expect(draftStore().past).toHaveLength(2);
		const copy = drawn.duplicateRect(id);
		expect(getDraft().rects).toHaveLength(2);
		expect(useSelectionStore.getState().selection).toMatchObject({ id: copy });
		drawn.remove("rect", copy ?? "");
		expect(useSelectionStore.getState().selection.type).toBe("none");
		undoDraft();
		expect(getDraft().rects).toHaveLength(2);
		undoDraft();
		undoDraft();
		undoDraft();
		expect(getDraft().rects).toHaveLength(0);
	});

	it("stairs: place, change kind, undo drops the selection of a stair that is gone", () => {
		const drawn = useDrawnEditStore.getState();
		drawn.setStairKind("spiral");
		const id = useDrawnEditStore.getState().placeStair({ x: 200.4, y: 150.6 });
		expect(getDraft().stairs[0]).toMatchObject({ kind: "spiral", centre: [200, 151] });
		drawn.setStairKindOf(id, "straight");
		expect(getDraft().stairs[0]).toMatchObject({ kind: "straight", x: 200, y: 151 });
		drawn.nudge("stair", id, 0, 10);
		expect(getDraft().stairs[0].y).toBe(161);
		undoDraft();
		undoDraft();
		undoDraft();
		expect(getDraft().stairs).toHaveLength(0);
		expect(useSelectionStore.getState().selection.type).toBe("none");
	});

	it("ending the session resets the drawn tool", () => {
		useDrawnEditStore.getState().setMode("rect");
		useDrawnEditStore.getState().setRectKind("panel");
		endBuilderSession();
		expect(useDrawnEditStore.getState()).toMatchObject({ mode: null, rectKind: "counter" });
	});
});
