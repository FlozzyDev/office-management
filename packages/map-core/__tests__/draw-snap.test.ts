import { describe, expect, it } from "vitest";
import { alignToVertices, constrainSegmentAngle, snapDrawPoint } from "../draw-snap";

describe("constrainSegmentAngle", () => {
	const from = { x: 100, y: 100 };

	it("flattens a nearly horizontal or vertical segment", () => {
		expect(constrainSegmentAngle(from, { x: 240.4, y: 109 })).toEqual({ x: 240, y: 100 });
		expect(constrainSegmentAngle(from, { x: 20, y: 96 })).toEqual({ x: 20, y: 100 });
		expect(constrainSegmentAngle(from, { x: 91, y: 300.6 })).toEqual({ x: 100, y: 301 });
		expect(constrainSegmentAngle(from, { x: 104, y: -50 })).toEqual({ x: 100, y: -50 });
	});

	it("holds a diagonal to exactly 45 degrees", () => {
		expect(constrainSegmentAngle(from, { x: 160, y: 150 })).toEqual({ x: 155, y: 155 });
		expect(constrainSegmentAngle(from, { x: 40, y: 150 })).toEqual({ x: 45, y: 155 });
		expect(constrainSegmentAngle(from, { x: 40, y: 50 })).toEqual({ x: 45, y: 45 });
		expect(constrainSegmentAngle(from, { x: 163, y: 44 })).toEqual({ x: 160, y: 40 });
	});

	it("switches ray at 22.5 degrees", () => {
		expect(constrainSegmentAngle(from, { x: 200, y: 140 })).toEqual({ x: 200, y: 100 });
		expect(constrainSegmentAngle(from, { x: 200, y: 143 })).toEqual({ x: 172, y: 172 });
	});

	it("returns the start for a zero-length segment", () => {
		expect(constrainSegmentAngle(from, { x: 100, y: 100 })).toEqual(from);
	});
});

describe("alignToVertices", () => {
	const vertices = [
		{ x: 100, y: 100 },
		{ x: 400, y: 300 },
	];

	it("rounds to whole pixels when nothing is in reach", () => {
		expect(alignToVertices({ x: 250.4, y: 199.6 }, vertices, 6)).toEqual({
			x: 250,
			y: 200,
			guides: [],
		});
	});

	it("takes x from one vertex and y from another", () => {
		const r = alignToVertices({ x: 396, y: 104 }, vertices, 6);
		expect(r.x).toBe(400);
		expect(r.y).toBe(100);
		expect(r.guides).toEqual([
			{ axis: "x", value: 400, from: vertices[1] },
			{ axis: "y", value: 100, from: vertices[0] },
		]);
	});

	it("prefers the nearest vertex on an axis", () => {
		const r = alignToVertices(
			{ x: 104, y: 500 },
			[
				{ x: 100, y: 0 },
				{ x: 103, y: 0 },
			],
			6,
		);
		expect(r.x).toBe(103);
	});

	it("ignores vertices beyond the tolerance", () => {
		expect(alignToVertices({ x: 107, y: 500 }, vertices, 6).guides).toEqual([]);
	});
});

describe("snapDrawPoint", () => {
	it("keeps the segment square and stops level with another vertex", () => {
		// Third corner of a room: going down from (500,100), level with (100,400).
		const r = snapDrawPoint(
			{ x: 507, y: 396 },
			{
				anchor: { x: 500, y: 100 },
				vertices: [
					{ x: 100, y: 100 },
					{ x: 100, y: 400 },
				],
				tolerance: 8,
			},
		);
		expect(r).toEqual({
			x: 500,
			y: 400,
			guides: [{ axis: "y", value: 400, from: { x: 100, y: 400 } }],
		});
	});

	it("closes a four-sided room square from rough clicks", () => {
		const clicks = [
			{ x: 100, y: 100 },
			{ x: 503, y: 108 },
			{ x: 495, y: 402 },
			{ x: 104, y: 396 },
		];
		const placed: Array<{ x: number; y: number }> = [];
		for (const click of clicks) {
			const r = snapDrawPoint(click, {
				anchor: placed[placed.length - 1] ?? null,
				vertices: placed,
				tolerance: 8,
			});
			placed.push({ x: r.x, y: r.y });
		}
		expect(placed).toEqual([
			{ x: 100, y: 100 },
			{ x: 503, y: 100 },
			{ x: 503, y: 402 },
			{ x: 100, y: 402 },
		]);
	});

	it("slides along a diagonal to meet a vertex's x", () => {
		const r = snapDrawPoint(
			{ x: 197, y: 203 },
			{ anchor: { x: 100, y: 100 }, vertices: [{ x: 204, y: 0 }], tolerance: 8 },
		);
		expect(r.x).toBe(204);
		expect(r.y).toBe(204);
		expect(r.guides).toEqual([{ axis: "x", value: 204, from: { x: 204, y: 0 } }]);
	});

	it("does not align across the fixed axis of the ray", () => {
		// Horizontal ray: a vertex with a close y cannot move the point off the ray.
		const r = snapDrawPoint(
			{ x: 300, y: 103 },
			{ anchor: { x: 100, y: 100 }, vertices: [{ x: 900, y: 104 }], tolerance: 8 },
		);
		expect(r).toEqual({ x: 300, y: 100, guides: [] });
	});

	it("never snaps back onto or behind the anchor", () => {
		const r = snapDrawPoint(
			{ x: 105, y: 100 },
			{ anchor: { x: 100, y: 100 }, vertices: [{ x: 100, y: 300 }], tolerance: 8 },
		);
		expect(r).toEqual({ x: 105, y: 100, guides: [] });
	});

	it("aligns both axes freely when the angle is not constrained", () => {
		const r = snapDrawPoint(
			{ x: 303, y: 207 },
			{
				anchor: { x: 100, y: 100 },
				vertices: [{ x: 300, y: 50 }],
				tolerance: 8,
				constrainAngle: false,
			},
		);
		expect(r.x).toBe(300);
		expect(r.y).toBe(207);
	});

	it("aligns the first point of a path, which has no anchor", () => {
		const r = snapDrawPoint({ x: 98.6, y: 251.2 }, { vertices: [{ x: 100, y: 0 }], tolerance: 8 });
		expect(r.x).toBe(100);
		expect(r.y).toBe(251);
	});
});
