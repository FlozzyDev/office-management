/**
 * Stairs, counters, door details and their editing maths: what the generic
 * shapes renderer is handed, and how the builder picks and resizes them.
 */

import { describe, expect, it } from "vitest";
import {
	buildRectEditShapes,
	buildStairEditShapes,
	buildWallSelectionShapes,
	hitTestHandles,
} from "../edit-shapes";
import type { DoorInstance, WindowInstance } from "../foundation/types";
import { collectDoorGaps } from "../foundation/walls";
import {
	DEFAULT_MAP_METRICS,
	clampDoorLength,
	clampWallThickness,
	doorLengthPreset,
	iconLabelFontSize,
	iconTierForSize,
} from "../metrics";
import {
	type RectInstance,
	buildRectShapes,
	clampRect,
	hitTestRects,
	rectFromDrag,
	rectHandles,
	resizeRect,
	rotationFromHandle,
} from "../rects";
import type { Shape } from "../shapes";
import {
	type StairInstance,
	type StairKind,
	buildStairShapes,
	changeStairKind,
	clampStair,
	createStair,
	dragStairHandle,
	hitTestStairs,
	moveStair,
	stairHandles,
} from "../stairs";
import {
	buildDoorDetailShapes,
	doorAnchor,
	hitTestDoors,
	hitTestWindows,
	reconcileWallItems,
	windowAnchor,
} from "../wall-items";
import { anchorZoneLabels } from "../zone-labels";

const M = DEFAULT_MAP_METRICS;
const count = (shapes: Shape[], kind: Shape["kind"]) =>
	shapes.filter((s) => s.kind === kind).length;
const texts = (shapes: Shape[]) => shapes.flatMap((s) => (s.kind === "text" ? [s] : []));

describe("stair shapes", () => {
	const at = { x: 500, y: 400 };
	const kinds: StairKind[] = ["switchback", "straight", "curved", "spiral"];

	it.each(kinds)("a %s stair has a body, treads, an arrow and one UP label", (kind) => {
		const shapes = buildStairShapes(createStair("s", kind, at));
		expect(shapes[0]).toMatchObject({ kind: "polygon", fill: { color: "#EFEBE2" } });
		expect(count(shapes, "polyline")).toBeGreaterThanOrEqual(5);
		expect(texts(shapes)).toHaveLength(1);
		expect(texts(shapes)[0]).toMatchObject({ text: "UP", size: 13, weight: "800" });
	});

	it("draws a tread every 14 px of a straight run", () => {
		const shapes = buildStairShapes({ ...createStair("s", "straight", at), height: 140 });
		const treads = shapes.filter((s) => s.kind === "polyline" && s.stroke.color === "#B3AC9E");
		expect(treads).toHaveLength(11);
	});

	it("puts the UP label at the foot: below for north, above for south", () => {
		const north = createStair("s", "straight", at);
		expect(texts(buildStairShapes(north))[0].y).toBeGreaterThan(at.y + 70);
		expect(texts(buildStairShapes({ ...north, up: "s" }))[0].y).toBeLessThan(at.y - 70);
	});

	it("turns the run sideways for east and west", () => {
		const east = { ...createStair("s", "straight", at), up: "e" as const, width: 140, height: 64 };
		const label = texts(buildStairShapes(east))[0];
		expect(label.x).toBeLessThan(at.x - 70);
		expect(label.y).toBeCloseTo(at.y);
	});

	it("a switchback has a middle rail and starts on the chosen flight", () => {
		const right = createStair("s", "switchback", at);
		const shapes = buildStairShapes(right);
		expect(shapes.some((s) => s.kind === "polygon" && s.fill?.color === "#D8D2C7")).toBe(true);
		expect(texts(shapes)[0].x).toBeGreaterThan(at.x);
		expect(texts(buildStairShapes({ ...right, start: "left" }))[0].x).toBeLessThan(at.x);
	});

	it("a spiral has a centre post; a curved stair does not", () => {
		expect(count(buildStairShapes(createStair("s", "spiral", at)), "circle")).toBe(1);
		expect(count(buildStairShapes(createStair("s", "curved", at)), "circle")).toBe(0);
	});

	it("the arrow of a round stair ends at the top of the chosen turn", () => {
		const cw = createStair("s", "curved", at);
		const tipOf = (stair: StairInstance) => {
			const head = buildStairShapes(stair)
				.filter((s) => s.kind === "polyline" && s.points.length === 3)
				.at(-1);
			return head?.kind === "polyline" ? head.points[1] : null;
		};
		const clockwise = tipOf(cw);
		const anticlockwise = tipOf({ ...cw, up: "ccw" });
		// 180° to 270°: clockwise climbs toward the top (270°), the other way toward the left (180°)
		expect(clockwise?.y).toBeLessThan(anticlockwise?.y ?? 0);
	});
});

describe("stair picking and resizing", () => {
	const box = createStair("box", "straight", { x: 100, y: 100 });
	const curved = createStair("curved", "curved", { x: 600, y: 600 });

	it("picks a box stair inside its box and a curved stair inside its sweep only", () => {
		expect(hitTestStairs({ x: 110, y: 150 }, [box, curved])).toBe("box");
		expect(hitTestStairs({ x: 540, y: 540 }, [box, curved])).toBe("curved");
		expect(hitTestStairs({ x: 660, y: 660 }, [box, curved])).toBeNull();
		expect(hitTestStairs({ x: 590, y: 590 }, [box, curved])).toBeNull();
	});

	it("moves either form", () => {
		expect(moveStair(box, 5, -3)).toMatchObject({ x: 105, y: 97 });
		expect(moveStair(curved, 5, -3).centre).toEqual([605, 597]);
	});

	it("a corner drag keeps the opposite corner and the side limits", () => {
		const dragged = dragStairHandle(M, box, "se", { x: 232, y: 270 });
		expect(dragged).toMatchObject({ width: 164, height: 240, x: 150, y: 150 });
		const tiny = dragStairHandle(M, box, "se", { x: 0, y: 0 });
		expect(tiny.width).toBe(M.stairLimits.side.min);
		expect(tiny.height).toBe(M.stairLimits.side.min);
		const huge = dragStairHandle(M, box, "se", { x: 99999, y: 99999 });
		expect(huge.width).toBe(M.stairLimits.side.max);
	});

	it("radius and angle drags stay inside the limits", () => {
		const outer = dragStairHandle(M, curved, "outer", { x: 600, y: 100 });
		expect(outer.r).toEqual([48, 500]);
		const pinched = dragStairHandle(M, curved, "outer", { x: 600, y: 590 });
		expect(pinched.r?.[1]).toBe(48 + M.stairLimits.minRun);
		const inner = dragStairHandle(M, curved, "inner", { x: 600, y: 600 });
		expect(inner.r?.[0]).toBe(M.stairLimits.radius.min);
		const swept = dragStairHandle(M, curved, "to", { x: 700, y: 600 });
		expect(swept.angles).toEqual([180, 360]);
		const closed = dragStairHandle(M, curved, "to", { x: 500, y: 599 });
		expect(Math.abs((closed.angles?.[1] ?? 0) - 180)).toBe(M.stairLimits.sweep.min);
	});

	it("clamps typed sizes", () => {
		expect(clampStair(M, { ...box, width: 1, height: 99999 })).toMatchObject({
			width: M.stairLimits.side.min,
			height: M.stairLimits.side.max,
		});
		expect(clampStair(M, { ...curved, angles: [0, 1000] }).angles).toEqual([0, 350]);
	});

	it("changing kind keeps the place", () => {
		expect(changeStairKind(box, "switchback")).toMatchObject({ x: 100, y: 100, start: "right" });
		expect(changeStairKind(box, "spiral").centre).toEqual([100, 100]);
		expect(changeStairKind(curved, "straight")).toMatchObject({ x: 600, y: 600, width: 64 });
	});

	it("has four handles of the right sort", () => {
		expect(stairHandles(box).map((h) => h.id)).toEqual(["nw", "ne", "se", "sw"]);
		expect(stairHandles(curved).map((h) => h.id)).toEqual(["inner", "outer", "from", "to"]);
		expect(buildStairEditShapes(curved).filter((s) => s.kind === "circle")).toHaveLength(5);
	});
});

describe("rectangles", () => {
	const rect = (
		id: string,
		x: number,
		y: number,
		w: number,
		h: number,
		rotation = 0,
	): RectInstance => ({
		id,
		kind: "counter",
		x,
		y,
		width: w,
		height: h,
		rotation,
	});

	it("draws every outline before any fill, so touching pieces merge", () => {
		const shapes = buildRectShapes([
			rect("a", 100, 20, 200, 40),
			{ ...rect("b", 20, 100, 40, 200), kind: "cabinet" },
		]);
		expect(shapes).toHaveLength(4);
		expect(shapes.slice(0, 2).every((s) => s.kind === "polygon" && s.stroke && !s.fill)).toBe(true);
		expect(shapes.slice(2).every((s) => s.kind === "polygon" && s.fill && !s.stroke)).toBe(true);
		expect(shapes[0]).toMatchObject({ stroke: { color: "#B3AC9E", width: 8 } });
		expect(shapes[3]).toMatchObject({ fill: { color: "#B3AC9E" } });
	});

	it("picks the top rectangle, with rotation", () => {
		const turned = rect("t", 0, 0, 200, 20, 90);
		expect(hitTestRects({ x: 0, y: 90 }, [turned])).toBe("t");
		expect(hitTestRects({ x: 90, y: 0 }, [turned])).toBeNull();
		expect(hitTestRects({ x: 0, y: 0 }, [rect("under", 0, 0, 50, 50), turned])).toBe("t");
	});

	it("resizing keeps the opposite side in place", () => {
		const base = rect("r", 100, 100, 100, 40);
		const wider = resizeRect(M, base, "e", { x: 250, y: 0 });
		expect(wider).toMatchObject({ width: 200, x: 150, y: 100, height: 40 });
		const corner = resizeRect(M, base, "nw", { x: 30, y: 60 });
		expect(corner).toMatchObject({ width: 120, height: 60, x: 90, y: 90 });
		expect(resizeRect(M, base, "e", { x: -999, y: 0 }).width).toBe(M.rectLimits.min);
		expect(resizeRect(M, base, "s", { x: 0, y: 99999 }).height).toBe(M.rectLimits.max);
	});

	it("resizes a rotated rectangle along its own axes", () => {
		const turned = rect("r", 0, 0, 100, 40, 90);
		const longer = resizeRect(M, turned, "e", { x: 0, y: 150 });
		expect(longer.width).toBe(200);
		expect(longer.x).toBeCloseTo(0);
		expect(longer.y).toBeCloseTo(50);
	});

	it("the rotate handle snaps to 15° steps, or to whole degrees", () => {
		const base = rect("r", 0, 0, 100, 40);
		expect(rotationFromHandle(base, { x: 0, y: -50 })).toBe(0);
		expect(rotationFromHandle(base, { x: 50, y: 0 })).toBe(90);
		expect(rotationFromHandle(base, { x: -50, y: 0 })).toBe(270);
		expect(rotationFromHandle(base, { x: 10, y: -50 })).toBe(15);
		expect(rotationFromHandle(base, { x: 10, y: -50 }, 0)).toBe(11);
	});

	it("a drag makes a rectangle between the two points, inside the limits", () => {
		expect(rectFromDrag(M, "n", "panel", { x: 200, y: 50 }, { x: 100, y: 10 })).toEqual({
			id: "n",
			kind: "panel",
			x: 150,
			y: 30,
			width: 100,
			height: 40,
			rotation: 0,
		});
		expect(rectFromDrag(M, "n", "panel", { x: 0, y: 0 }, { x: 1, y: 1 }).width).toBe(
			M.rectLimits.min,
		);
	});

	it("clamps typed values", () => {
		expect(clampRect(M, rect("r", 0, 0, 0, 99999, 450))).toMatchObject({
			width: M.rectLimits.min,
			height: M.rectLimits.max,
			rotation: 90,
		});
	});

	it("has eight resize handles and a rotate handle that can be picked", () => {
		const base = rect("r", 100, 100, 100, 40);
		const handles = rectHandles(base);
		expect(handles).toHaveLength(9);
		expect(hitTestHandles({ x: 151, y: 99 }, handles, 6)).toBe("e");
		expect(hitTestHandles({ x: 100, y: 56 }, handles, 6)).toBe("rotate");
		expect(hitTestHandles({ x: 100, y: 100 }, handles, 6)).toBeNull();
		expect(buildRectEditShapes(base).filter((s) => s.kind === "circle")).toHaveLength(9);
	});
});

describe("wall items", () => {
	const foundation = {
		vertices: [
			{ id: "a", x: 0, y: 0 },
			{ id: "b", x: 400, y: 0 },
			{ id: "c", x: 400, y: 300 },
		],
		edges: [
			{ id: "top", from: "a", to: "b", type: "exterior" as const },
			{ id: "side", from: "b", to: "c", type: "interior" as const },
		],
	};
	const door = (
		id: string,
		x: number,
		y: number,
		extra: Partial<DoorInstance> = {},
	): DoorInstance => ({
		id,
		x,
		y,
		wallType: "exterior",
		...extra,
	});

	it("a wall loses as much as the door's own length, else the default", () => {
		const seg = { x1: 0, y1: 0, x2: 400, y2: 0 };
		const gap = (d: DoorInstance) => {
			const [[from, to]] = collectDoorGaps(seg, [d], M.doorLength.default);
			return Math.round((to - from) * 400);
		};
		expect(gap(door("d", 200, 0))).toBe(60);
		expect(gap(door("d", 200, 0, { length: M.doorLength.small }))).toBe(48);
		expect(gap(door("d", 200, 0, { length: M.doorLength.large }))).toBe(72);
		expect(gap(door("d", 200, 0, { length: 150, double: true }))).toBe(150);
		expect(gap(door("d", 200, 0, { length: 90, kind: "opening" }))).toBe(90);
	});

	it("a double door gets one line across its middle, as long as the wall is thick", () => {
		const shapes = buildDoorDetailShapes([door("d", 200, 0, { double: true })], foundation, M);
		expect(shapes).toHaveLength(1);
		expect(shapes[0]).toMatchObject({ kind: "polyline", stroke: { color: "#FBF9F4", width: 3 } });
		if (shapes[0].kind !== "polyline") throw new Error("not a line");
		const [from, to] = shapes[0].points;
		expect(from.x).toBeCloseTo(200);
		expect(to.x).toBeCloseTo(200);
		expect(Math.abs(to.y - from.y)).toBeCloseTo(M.wallThickness.exterior);
	});

	it("follows the wall's direction", () => {
		const shapes = buildDoorDetailShapes(
			[door("d", 400, 150, { double: true, wallType: "interior" })],
			foundation,
			M,
		);
		if (shapes[0].kind !== "polyline") throw new Error("not a line");
		const [from, to] = shapes[0].points;
		expect(from.y).toBeCloseTo(150);
		expect(Math.abs(to.x - from.x)).toBeCloseTo(M.wallThickness.interior);
	});

	it("an opening is drawn only while editing, as an outline of its gap", () => {
		const opening = door("o", 200, 0, { kind: "opening", length: 100 });
		expect(buildDoorDetailShapes([opening], foundation, M)).toEqual([]);
		const [outline] = buildDoorDetailShapes([opening], foundation, M, { outlineOpenings: true });
		if (outline.kind !== "polygon") throw new Error("not an outline");
		expect(outline.fill).toBeUndefined();
		const xs = outline.points.map((p) => Math.round(p.x));
		expect(Math.max(...xs) - Math.min(...xs)).toBe(100);
	});

	it("a plain single door has nothing extra", () => {
		expect(
			buildDoorDetailShapes([door("d", 200, 0)], foundation, M, { outlineOpenings: true }),
		).toEqual([]);
	});

	it("picks doors by their own length and windows by their ends", () => {
		const wide = door("wide", 200, 0, { length: 200 });
		expect(hitTestDoors({ x: 290, y: 0 }, [wide], foundation, M)).toBe("wide");
		expect(hitTestDoors({ x: 290, y: 0 }, [door("std", 200, 0)], foundation, M)).toBeNull();
		const window: WindowInstance = {
			id: "w",
			x1: 400,
			y1: 100,
			x2: 400,
			y2: 200,
			wallType: "interior",
		};
		expect(hitTestWindows({ x: 402, y: 150 }, [window], M)).toBe("w");
		expect(hitTestWindows({ x: 402, y: 250 }, [window], M)).toBeNull();
	});

	it("after a wall edit, items off any wall go and items on the other wall type switch", () => {
		const doors = new Map([
			["kept", door("kept", 100, 0)],
			["moved", door("moved", 400, 100)],
			["lost", door("lost", 100, 200)],
		]);
		const next = reconcileWallItems(doors, foundation, doorAnchor);
		expect([...next.keys()]).toEqual(["kept", "moved"]);
		expect(next.get("moved")?.wallType).toBe("interior");
		expect(next.get("kept")).toBe(doors.get("kept"));

		const windows = new Map<string, WindowInstance>([
			["w", { id: "w", x1: 100, y1: 0, x2: 200, y2: 0, wallType: "exterior" }],
		]);
		expect(reconcileWallItems(windows, foundation, windowAnchor)).toBe(windows);
		const noTop = { ...foundation, edges: [foundation.edges[1]] };
		expect(reconcileWallItems(windows, noTop, windowAnchor).size).toBe(0);
	});

	it("highlights a selected wall at its thickness", () => {
		const full = { ...foundation, edges: foundation.edges };
		const shapes = buildWallSelectionShapes(full, new Set(["side"]), M);
		expect(shapes).toHaveLength(1);
		expect(shapes[0]).toMatchObject({
			kind: "polyline",
			stroke: { width: M.wallThickness.interior },
		});
	});
});

describe("limits and tiers", () => {
	it("holds wall thickness and door length inside their limits", () => {
		expect(clampWallThickness(M, "exterior", 1)).toBe(M.wallThicknessLimits.min);
		expect(clampWallThickness(M, "interior", 500)).toBe(M.wallThicknessLimits.max);
		expect(clampWallThickness(M, "interior", 17.6)).toBe(18);
		expect(clampWallThickness(M, "interior", Number.NaN)).toBe(M.wallThickness.interior);
		expect(clampDoorLength(M, 5)).toBe(M.doorLengthLimits.min);
		expect(clampDoorLength(M, 5000)).toBe(M.doorLengthLimits.max);
		expect(clampDoorLength(M, Number.NaN)).toBe(M.doorLength.default);
	});

	it("names a door length that is a preset", () => {
		expect(doorLengthPreset(M, 48)).toBe("small");
		expect(doorLengthPreset(M, 60)).toBe("medium");
		expect(doorLengthPreset(M, 72)).toBe("large");
		expect(doorLengthPreset(M, 61)).toBeNull();
	});

	it("names an icon size that is a tier, and sizes the name to the icon", () => {
		expect(iconTierForSize(M, 40)).toBe("item");
		expect(iconTierForSize(M, 64)).toBe("room");
		expect(iconTierForSize(M, 96)).toBe("large");
		expect(iconTierForSize(M, 70)).toBeNull();
		expect(iconLabelFontSize(40)).toBe(14);
		expect(iconLabelFontSize(64)).toBe(22);
		expect(iconLabelFontSize(96)).toBe(33);
		expect(iconLabelFontSize(10)).toBe(9);
	});
});

describe("zone labels and icons", () => {
	const square = (x: number, y: number, size: number) => [
		{ x, y },
		{ x: x + size, y },
		{ x: x + size, y: y + size },
		{ x, y: y + size },
	];
	const kitchen = { id: "z1", name: "Kitchen", polygon: square(0, 0, 300) };
	const icon = { id: "i1", name: "Kitchen", x: 150, y: 100, height: 64 };

	it("puts the zone's label under an icon of the same name inside it", () => {
		const anchors = anchorZoneLabels([kitchen], [icon]);
		expect(anchors.get("z1")).toMatchObject({ iconId: "i1", x: 150 });
		expect(anchors.get("z1")?.y).toBeGreaterThan(100 + 32);
	});

	it("needs a shared word of more than two letters and the icon inside the zone", () => {
		expect(anchorZoneLabels([kitchen], [{ ...icon, name: "Restroom" }]).size).toBe(0);
		expect(anchorZoneLabels([kitchen], [{ ...icon, x: 900 }]).size).toBe(0);
		expect(
			anchorZoneLabels([{ ...kitchen, name: "Room of IT" }], [{ ...icon, name: "IT of" }]).size,
		).toBe(0);
		expect(
			anchorZoneLabels([{ ...kitchen, name: "Server Room" }], [{ ...icon, name: "Server\nRack" }])
				.size,
		).toBe(1);
	});

	it("an icon stands for one zone only, and a taller label sits lower", () => {
		const twin = { ...kitchen, id: "z2" };
		const anchors = anchorZoneLabels([kitchen, twin], [icon]);
		expect([...anchors.keys()]).toEqual(["z1"]);
		const withCapacity = anchorZoneLabels([{ ...kitchen, capacity: 4 }], [icon]);
		expect(withCapacity.get("z1")?.y).toBeGreaterThan(anchors.get("z1")?.y ?? 0);
		expect(anchors.get("z1")?.iconSize).toBe(64);
	});
});
