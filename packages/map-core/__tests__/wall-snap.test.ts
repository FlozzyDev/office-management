import { describe, expect, it } from "vitest";
import { placeOnWall, snapToNearestWall } from "../wall-snap";

const foundation = {
	vertices: [
		{ id: "a", x: 0, y: 100 },
		{ id: "b", x: 300, y: 100 },
		{ id: "c", x: 300, y: 141 },
	],
	edges: [
		{ id: "ab", from: "a", to: "b", type: "exterior" as const },
		{ id: "bc", from: "b", to: "c", type: "interior" as const },
	],
};

function snapAt(x: number, y: number) {
	const snap = snapToNearestWall({ x, y }, foundation);
	if (!snap) throw new Error("no wall in range");
	return snap;
}

describe("placeOnWall", () => {
	it("is free along the wall, in whole pixels", () => {
		expect(placeOnWall(snapAt(87.4, 108), 30)).toEqual({ x: 87, y: 100, atMidpoint: false });
		expect(placeOnWall(snapAt(211.6, 95), 30)).toEqual({ x: 212, y: 100, atMidpoint: false });
	});

	it("keeps the piece inside both ends of the wall", () => {
		expect(placeOnWall(snapAt(4, 100), 30)).toEqual({ x: 30, y: 100, atMidpoint: false });
		expect(placeOnWall(snapAt(296, 100), 30)).toEqual({ x: 270, y: 100, atMidpoint: false });
	});

	it("snaps to the wall midpoint within the tolerance only", () => {
		expect(placeOnWall(snapAt(156, 100), 30, 8)).toEqual({ x: 150, y: 100, atMidpoint: true });
		expect(placeOnWall(snapAt(160, 100), 30, 8)).toEqual({ x: 160, y: 100, atMidpoint: false });
		expect(placeOnWall(snapAt(156, 100), 30)).toEqual({ x: 156, y: 100, atMidpoint: false });
	});

	it("centres a piece longer than its wall", () => {
		expect(placeOnWall(snapAt(302, 110), 30)).toEqual({ x: 300, y: 120.5, atMidpoint: true });
	});

	it("carries the wall type of the edge it landed on", () => {
		expect(snapAt(120, 104).edgeType).toBe("exterior");
		expect(snapAt(303, 130).edgeType).toBe("interior");
	});
});
