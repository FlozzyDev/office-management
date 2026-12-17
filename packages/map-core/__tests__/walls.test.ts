/**
 * buildWallPolylines — the renderer contract for walls.
 *
 * These are the geometry rules the renderer draws from: corners live inside one polyline so they miter, a door never
 * costs a closed loop its corner, highlights overlay rather than split, and
 * an interior wall meets an exterior wall at the inner face — trimmed when it
 * arrives at an angle, offset flush when it continues the exterior line.
 */

import { describe, expect, it } from "vitest";
import type { FoundationEdge, FoundationNode, FoundationVertex } from "../foundation/types";
import { type WallStrokeRun, buildWallPolylines } from "../foundation/walls";
import { DEFAULT_MAP_METRICS } from "../metrics";

const EXTERIOR_WALL_PX = DEFAULT_MAP_METRICS.wallThickness.exterior;
const INTERIOR_WALL_PX = DEFAULT_MAP_METRICS.wallThickness.interior;

const DOOR_LEN = 64;

function node(
	vertices: Array<[string, number, number]>,
	edges: Array<[string, string, string, "exterior" | "interior"]>,
): FoundationNode {
	return {
		type: "foundation",
		id: "f",
		strokeColor: "#5A5248",
		vertices: vertices.map(([id, x, y]): FoundationVertex => ({ id, x, y })),
		edges: edges.map(([id, from, to, type]): FoundationEdge => ({ id, from, to, type })),
	};
}

const square = () =>
	node(
		[
			["v0", 0, 0],
			["v1", 400, 0],
			["v2", 400, 200],
			["v3", 0, 200],
		],
		[
			["e0", "v0", "v1", "exterior"],
			["e1", "v1", "v2", "exterior"],
			["e2", "v2", "v3", "exterior"],
			["e3", "v3", "v0", "exterior"],
		],
	);

function runsOf(runs: WallStrokeRun[], type: "exterior" | "interior"): WallStrokeRun[] {
	return runs.filter((r) => r.type === type);
}

function close(a: number, b: number, eps = 0.05): boolean {
	return Math.abs(a - b) <= eps;
}

describe("buildWallPolylines — corners", () => {
	it("a closed exterior loop is one closed polyline (closePath gives the wrap miter)", () => {
		const runs = buildWallPolylines(square(), [], DOOR_LEN);
		expect(runs).toHaveLength(1);
		const [run] = runs;
		expect(run.type).toBe("exterior");
		expect(run.widthPx).toBe(EXTERIOR_WALL_PX);
		expect(run.color).toBe("#5a5248");
		expect(run.polylines).toHaveLength(1);
		expect(run.polylines[0].closed).toBe(true);
	});

	it("a door on a closed loop never leaves the loop's start vertex as two butt caps", () => {
		// Door in the middle of e1 (the right wall). The loop walk starts at v0
		// (top-left) — the corner that used to show the empty square.
		const runs = buildWallPolylines(
			square(),
			[{ id: "d", x: 400, y: 100, wallType: "exterior" }],
			DOOR_LEN,
		);
		expect(runs).toHaveLength(1);
		const { polylines } = runs[0];
		// One open polyline that runs from just past the door, around the whole
		// loop, to just before the door — v0 is interior to it.
		expect(polylines).toHaveLength(1);
		const pts = polylines[0].points;
		expect(polylines[0].closed).toBe(false);
		expect(pts[0]).toEqual({ x: 400, y: 100 + DOOR_LEN / 2 });
		expect(pts[pts.length - 1]).toEqual({ x: 400, y: 100 - DOOR_LEN / 2 });
		const v0Index = pts.findIndex((p) => p.x === 0 && p.y === 0);
		expect(v0Index).toBeGreaterThan(0);
		expect(v0Index).toBeLessThan(pts.length - 1);
		// …and the loop's other corners are all in there too.
		for (const corner of [
			{ x: 400, y: 200 },
			{ x: 0, y: 200 },
			{ x: 400, y: 0 },
		]) {
			expect(pts).toContainEqual(corner);
		}
	});

	it("an open L runs through its corner as one polyline", () => {
		const runs = buildWallPolylines(
			node(
				[
					["a", 0, 0],
					["b", 300, 0],
					["c", 300, 300],
				],
				[
					["e0", "a", "b", "exterior"],
					["e1", "b", "c", "exterior"],
				],
			),
			[],
			DOOR_LEN,
		);
		expect(runs).toHaveLength(1);
		expect(runs[0].polylines).toHaveLength(1);
		expect(runs[0].polylines[0].points).toEqual([
			{ x: 0, y: 0 },
			{ x: 300, y: 0 },
			{ x: 300, y: 300 },
		]);
	});
});

describe("buildWallPolylines — floor metrics", () => {
	const withInterior = () =>
		node(
			[
				["v0", 0, 0],
				["vm", 200, 0],
				["v1", 400, 0],
				["vi", 200, 300],
			],
			[
				["e0", "v0", "vm", "exterior"],
				["e1", "vm", "v1", "exterior"],
				["i0", "vm", "vi", "interior"],
			],
		);

	it("strokes each wall type at the given thickness", () => {
		const runs = buildWallPolylines(withInterior(), [], DOOR_LEN, {
			wallThickness: { exterior: 22, interior: 10 },
		});
		expect(runsOf(runs, "exterior").every((r) => r.widthPx === 22)).toBe(true);
		expect(runsOf(runs, "interior").every((r) => r.widthPx === 10)).toBe(true);
	});

	it("cuts a door gap at the door's own length", () => {
		const runs = buildWallPolylines(
			square(),
			[{ id: "d", x: 400, y: 100, wallType: "exterior", length: 120 }],
			DOOR_LEN,
		);
		const pts = runs[0].polylines[0].points;
		expect(pts[0]).toEqual({ x: 400, y: 160 });
		expect(pts[pts.length - 1]).toEqual({ x: 400, y: 40 });
	});
});

describe("buildWallPolylines — junction caps", () => {
	const h = EXTERIOR_WALL_PX / 2;
	const dist = (p: { x: number; y: number }) => Math.hypot(p.x, p.y);

	it("fills the pie-shaped notch where three walls meet in a Y", () => {
		// Owner screenshot: a wall from above meets two walls heading down-left
		// and down-right. Chains end at the node with butt caps; the wedge
		// between the two lower caps is the notch the cap polygon must fill.
		const runs = buildWallPolylines(
			node(
				[
					["n", 0, 0],
					["up", 0, -300],
					["dl", -300, 300],
					["dr", 300, 300],
				],
				[
					["e0", "n", "up", "exterior"],
					["e1", "n", "dl", "exterior"],
					["e2", "n", "dr", "exterior"],
				],
			),
			[],
			DOOR_LEN,
		);
		const capRun = runs.find((r) => r.fills?.length);
		expect(capRun).toBeDefined();
		expect(capRun?.type).toBe("exterior");
		expect(capRun?.polylines).toEqual([]);
		// The run with the caps comes AFTER that type's stroked chains.
		expect(runs.indexOf(capRun as WallStrokeRun)).toBe(runs.length - 1);
		const [cap] = capRun?.fills ?? [];
		// The miter point below the node: the two lower walls are 90° apart,
		// so it sits h / sin(45°) straight down — the tip of the filled wedge.
		const tip = cap.reduce((a, b) => (b.y > a.y ? b : a));
		expect(close(tip.x, 0)).toBe(true);
		expect(close(tip.y, h / Math.SQRT1_2)).toBe(true);
		// Nothing in the polygon spikes away from the node.
		for (const p of cap) expect(dist(p)).toBeLessThanOrEqual(h / Math.SQRT1_2 + 0.05);
	});

	it("a T-junction's flat side gets no spike, only the two face points at the node", () => {
		const runs = buildWallPolylines(
			node(
				[
					["n", 0, 0],
					["l", -300, 0],
					["r", 300, 0],
					["d", 0, 300],
				],
				[
					["e0", "n", "l", "exterior"],
					["e1", "n", "r", "exterior"],
					["e2", "n", "d", "exterior"],
				],
			),
			[],
			DOOR_LEN,
		);
		const [cap] = runs.find((r) => r.fills?.length)?.fills ?? [];
		expect(cap).toBeDefined();
		// Two 90° gaps → two miter points at h·√2; the 180° gap → the point(s)
		// on the flat face at the node. Never farther than the miter points.
		for (const p of cap) expect(dist(p)).toBeLessThanOrEqual(h * Math.SQRT2 + 0.05);
		expect(cap).toContainEqual(
			expect.objectContaining({ y: expect.closeTo(-h, 2) }) as unknown as { x: number; y: number },
		);
	});

	it("a very sharp gap is beveled instead of spiking", () => {
		const runs = buildWallPolylines(
			node(
				[
					["n", 0, 0],
					["a", 300, 0],
					["b", 300, 30],
					["c", -300, 0],
				],
				[
					["e0", "n", "a", "exterior"],
					["e1", "n", "b", "exterior"],
					["e2", "n", "c", "exterior"],
				],
			),
			[],
			DOOR_LEN,
		);
		const [cap] = runs.find((r) => r.fills?.length)?.fills ?? [];
		for (const p of cap) expect(dist(p)).toBeLessThanOrEqual(h * 4 + 0.05);
	});

	it("degree-2 vertices and interior/exterior mixed nodes get no cap", () => {
		const runs = buildWallPolylines(
			node(
				[
					["v0", 0, 0],
					["vm", 200, 0],
					["v1", 400, 0],
					["vi", 200, 300],
				],
				[
					["e0", "v0", "vm", "exterior"],
					["e1", "vm", "v1", "exterior"],
					["i0", "vm", "vi", "interior"],
				],
			),
			[],
			DOOR_LEN,
		);
		expect(runs.some((r) => r.fills?.length)).toBe(false);
	});

	it("interior junction caps sit on the displaced (flush-offset) node", () => {
		const runs = buildWallPolylines(
			node(
				[
					["v0", 0, 0],
					["v1", 400, 0],
					["v2", 400, 200],
					["t", 400, 300],
					["end", 400, 400],
					["h1", 200, 300],
					["h2", 600, 300],
				],
				[
					["e0", "v0", "v1", "exterior"],
					["e1", "v1", "v2", "exterior"],
					["i0", "v2", "t", "interior"],
					["i1", "t", "end", "interior"],
					["left", "h1", "t", "interior"],
					["right", "h2", "t", "interior"],
				],
			),
			[],
			DOOR_LEN,
			{
				floorPolygon: [
					{ x: 0, y: 0 },
					{ x: 400, y: 0 },
					{ x: 400, y: 800 },
					{ x: 0, y: 800 },
				],
			},
		);
		const cap = runs.find((r) => r.type === "interior" && r.fills?.length)?.fills?.[0];
		expect(cap).toBeDefined();
		const cx = (cap ?? []).reduce((s, p) => s + p.x, 0) / (cap?.length ?? 1);
		expect(close(cx, 400 - (EXTERIOR_WALL_PX - INTERIOR_WALL_PX) / 2, 0.5)).toBe(true);
	});
});

describe("buildWallPolylines — highlights are overlays", () => {
	it("a highlighted edge is an extra run on top; the base loop stays closed", () => {
		const runs = buildWallPolylines(square(), [], DOOR_LEN, {
			edgeColor: (edgeId) => (edgeId === "e1" ? "#FF0000" : "#5A5248"),
		});
		expect(runs).toHaveLength(2);
		const [base, overlay] = runs;
		expect(base.color).toBe("#5a5248");
		expect(base.polylines[0].closed).toBe(true);
		expect(overlay.color).toBe("#ff0000");
		expect(overlay.polylines).toEqual([
			{
				points: [
					{ x: 400, y: 0 },
					{ x: 400, y: 200 },
				],
				closed: false,
			},
		]);
	});

	it("consecutive highlighted edges form one overlay polyline", () => {
		const runs = buildWallPolylines(square(), [], DOOR_LEN, {
			edgeColor: (edgeId) => (edgeId === "e1" || edgeId === "e2" ? "#ff0000" : "#5a5248"),
		});
		expect(runs).toHaveLength(2);
		expect(runs[1].polylines).toHaveLength(1);
		expect(runs[1].polylines[0].points).toEqual([
			{ x: 400, y: 0 },
			{ x: 400, y: 200 },
			{ x: 0, y: 200 },
		]);
	});
});

describe("buildWallPolylines — line caps", () => {
	it("wall bodies and junction-cap runs get round caps; highlight overlays get butt caps", () => {
		const n = node(
			[
				["v0", 0, 0],
				["v1", 200, 0],
				["v2", 200, 200],
				["v3", 300, 0],
			],
			[
				["e0", "v0", "v1", "exterior"],
				["e1", "v1", "v2", "exterior"],
				["e2", "v1", "v3", "exterior"],
			],
		);
		const runs = buildWallPolylines(n, [], DOOR_LEN, {
			edgeColor: (edgeId) => (edgeId === "e1" ? "#ff0000" : "#5a5248"),
		});
		const bodies = runs.filter((r) => r.color === "#5a5248" && r.polylines.length > 0);
		const caps = runs.filter((r) => r.fills?.length);
		const overlays = runs.filter((r) => r.color === "#ff0000");
		expect(bodies.length).toBeGreaterThan(0);
		expect(caps).toHaveLength(1);
		expect(overlays).toHaveLength(1);
		for (const r of [...bodies, ...caps]) expect(r.lineCap).toBe("round");
		expect(overlays[0].lineCap).toBe("butt");
	});
});

describe("buildWallPolylines — interior walls meeting exterior walls", () => {
	const ext = EXTERIOR_WALL_PX;
	const int = INTERIOR_WALL_PX;

	it("emits interior runs before exterior runs", () => {
		const runs = buildWallPolylines(
			node(
				[
					["v0", 0, 0],
					["vm", 200, 0],
					["v1", 400, 0],
					["vi", 200, 300],
				],
				[
					["e0", "v0", "vm", "exterior"],
					["e1", "vm", "v1", "exterior"],
					["i0", "vm", "vi", "interior"],
				],
			),
			[],
			DOOR_LEN,
		);
		expect(runs.map((r) => r.type)).toEqual(["interior", "exterior"]);
		expect(runs[0].widthPx).toBe(int);
	});

	it("a perpendicular T ends at the exterior inner face", () => {
		const runs = buildWallPolylines(
			node(
				[
					["v0", 0, 0],
					["vm", 200, 0],
					["v1", 400, 0],
					["vi", 200, 300],
				],
				[
					["e0", "v0", "vm", "exterior"],
					["e1", "vm", "v1", "exterior"],
					["i0", "vm", "vi", "interior"],
				],
			),
			[],
			DOOR_LEN,
		);
		const [interior] = runsOf(runs, "interior");
		expect(interior.polylines[0].points).toEqual([
			{ x: 200, y: ext / 2 },
			{ x: 200, y: 300 },
		]);
	});

	it("an angled arrival keeps its whole butt end inside the exterior body", () => {
		// 45° into a straight wall: reach = (ext/2 − (int/2)·cos45) / sin45.
		const runs = buildWallPolylines(
			node(
				[
					["v0", 0, 0],
					["vm", 200, 0],
					["v1", 400, 0],
					["vi", 400, 200],
				],
				[
					["e0", "v0", "vm", "exterior"],
					["e1", "vm", "v1", "exterior"],
					["i0", "vm", "vi", "interior"],
				],
			),
			[],
			DOOR_LEN,
		);
		const [interior] = runsOf(runs, "interior");
		const c = Math.SQRT1_2;
		const reach = (ext / 2 - (int / 2) * c) / c;
		const start = interior.polylines[0].points[0];
		expect(close(start.x, 200 + reach * c)).toBe(true);
		expect(close(start.y, reach * c)).toBe(true);
		// The far corner of the butt end sits exactly on the inner face (y = ext/2).
		expect(close(start.y + (int / 2) * c, ext / 2)).toBe(true);
	});

	it("arriving diagonally at an exterior corner node trims against both faces", () => {
		const runs = buildWallPolylines(
			node(
				[
					["c", 0, 0],
					["a", 300, 0],
					["b", 0, 300],
					["vi", 150, 150],
				],
				[
					["e0", "c", "a", "exterior"],
					["e1", "c", "b", "exterior"],
					["i0", "c", "vi", "interior"],
				],
			),
			[],
			DOOR_LEN,
		);
		const [interior] = runsOf(runs, "interior");
		const c = Math.SQRT1_2;
		const reach = (ext / 2 - (int / 2) * c) / c;
		const start = interior.polylines[0].points[0];
		expect(close(start.x, reach * c)).toBe(true);
		expect(close(start.y, reach * c)).toBe(true);
	});

	it("never trims past the interior wall's own far vertex", () => {
		const runs = buildWallPolylines(
			node(
				[
					["v0", 0, 0],
					["vm", 200, 0],
					["v1", 400, 0],
					["vi", 200, 10],
				],
				[
					["e0", "v0", "vm", "exterior"],
					["e1", "vm", "v1", "exterior"],
					["i0", "vm", "vi", "interior"],
				],
			),
			[],
			DOOR_LEN,
		);
		const [interior] = runsOf(runs, "interior");
		expect(interior.polylines[0].points[0].y).toBe(9);
	});

	it("an interior wall running along an exterior edge is left alone (exterior paints over it)", () => {
		const runs = buildWallPolylines(
			node(
				[
					["v0", 0, 0],
					["v1", 400, 0],
					["vi", 200, 0],
				],
				[
					["e0", "v0", "v1", "exterior"],
					["i0", "v0", "vi", "interior"],
				],
			),
			[],
			DOOR_LEN,
		);
		const [interior] = runsOf(runs, "interior");
		expect(interior.polylines[0].points).toEqual([
			{ x: 0, y: 0 },
			{ x: 200, y: 0 },
		]);
	});

	describe("collinear continuation sits flush with the exterior INNER face", () => {
		// Exterior L: top wall then right wall, ending at v2. The interior
		// continues straight down from v2 along the same line.
		const lShape = (
			extraInterior: Array<[string, number, number]> = [],
			extraEdges: Array<[string, string, string, "exterior" | "interior"]> = [],
		) =>
			node(
				[["v0", 0, 0], ["v1", 400, 0], ["v2", 400, 200], ["v3", 400, 400], ...extraInterior],
				[
					["e0", "v0", "v1", "exterior"],
					["e1", "v1", "v2", "exterior"],
					["i0", "v2", "v3", "interior"],
					...extraEdges,
				],
			);
		const offset = (ext - int) / 2;

		it("uses the floor polygon to find the inside", () => {
			const insideIsLeft = [
				{ x: 0, y: 0 },
				{ x: 400, y: 0 },
				{ x: 400, y: 400 },
				{ x: 0, y: 400 },
			];
			const runs = buildWallPolylines(lShape(), [], DOOR_LEN, { floorPolygon: insideIsLeft });
			const [interior] = runsOf(runs, "interior");
			expect(interior.polylines[0].points).toEqual([
				{ x: 400 - offset, y: 200 },
				{ x: 400 - offset, y: 400 },
			]);

			const insideIsRight = insideIsLeft.map((p) => ({ x: p.x + 400, y: p.y }));
			const mirrored = buildWallPolylines(lShape(), [], DOOR_LEN, { floorPolygon: insideIsRight });
			expect(runsOf(mirrored, "interior")[0].polylines[0].points[0]).toEqual({
				x: 400 + offset,
				y: 200,
			});
		});

		it("falls back to the exterior centroid when there is no polygon and no closed loop", () => {
			const runs = buildWallPolylines(lShape(), [], DOOR_LEN);
			const [interior] = runsOf(runs, "interior");
			// Exterior vertices centre on x ≈ 267 — the inside is to the left.
			expect(interior.polylines[0].points[0]).toEqual({ x: 400 - offset, y: 200 });
		});

		it("probes beside the exterior edge, not the vertex, so a junction with rooms on both sides still picks the exterior's inner face", () => {
			// Owner's screenshot 2, left side: the exterior comes down the left
			// wall to a junction J where another exterior wall heads left; the
			// interior continues straight down from J with rooms on BOTH sides.
			// At J both sides are "inside"; mid-wall on the left wall only the
			// right side is. The interior must sit flush with that right face.
			const runs = buildWallPolylines(
				node(
					[
						["top", 100, 0],
						["j", 100, 200],
						["left", 0, 200],
						["bottom", 100, 400],
					],
					[
						["e0", "top", "j", "exterior"],
						["e1", "j", "left", "exterior"],
						["i0", "j", "bottom", "interior"],
					],
				),
				[],
				DOOR_LEN,
				{
					// Building interior: everything right of x=100 above the
					// junction, and the full width below it.
					floorPolygon: [
						{ x: 100, y: 0 },
						{ x: 800, y: 0 },
						{ x: 800, y: 400 },
						{ x: 0, y: 400 },
						{ x: 0, y: 200 },
						{ x: 100, y: 200 },
					],
				},
			);
			const [interior] = runsOf(runs, "interior");
			expect(interior.polylines[0].points).toEqual([
				{ x: 100 + offset, y: 200 },
				{ x: 100 + offset, y: 400 },
			]);
		});

		it("moves the whole collinear stretch and leaves the perpendicular neighbour in place", () => {
			const runs = buildWallPolylines(
				lShape([["v4", 200, 400]], [["i1", "v3", "v4", "interior"]]),
				[],
				DOOR_LEN,
			);
			const [interior] = runsOf(runs, "interior");
			expect(interior.polylines[0].points).toEqual([
				{ x: 400 - offset, y: 200 },
				{ x: 400 - offset, y: 400 },
				{ x: 200, y: 400 },
			]);
		});

		it("shifts the WHOLE line through every T-junction, and walls joining it meet the shifted line (no jog)", () => {
			// Owner screenshot 3: a straight interior wall continues down from
			// an exterior vertex, with horizontal interior walls T-ing into it on
			// the way. The line is cut into separate chains at each T; every
			// piece must carry the same offset, and each horizontal wall must end
			// on the shifted line.
			const runs = buildWallPolylines(
				node(
					[
						["v0", 0, 0],
						["v1", 400, 0],
						["v2", 400, 200],
						["t1", 400, 300],
						["t2", 400, 350],
						["end", 400, 400],
						["h1", 200, 300],
						["h2", 600, 350],
					],
					[
						["e0", "v0", "v1", "exterior"],
						["e1", "v1", "v2", "exterior"],
						["i0", "v2", "t1", "interior"],
						["i1", "t1", "t2", "interior"],
						["i2", "t2", "end", "interior"],
						["left", "h1", "t1", "interior"],
						["right", "h2", "t2", "interior"],
					],
				),
				[],
				DOOR_LEN,
				{
					floorPolygon: [
						{ x: 0, y: 0 },
						{ x: 400, y: 0 },
						{ x: 400, y: 800 },
						{ x: 0, y: 800 },
					],
				},
			);
			const x = 400 - offset;
			const interior = runsOf(runs, "interior");
			const allPoints = interior.flatMap((r) => r.polylines.flatMap((p) => p.points));
			// Every point on the vertical line sits at the shifted x.
			for (const y of [200, 300, 350, 400]) {
				expect(allPoints).toContainEqual({ x, y });
			}
			expect(allPoints.some((p) => p.x === 400 && p.y >= 200)).toBe(false);
			// The side walls end ON the shifted line.
			expect(allPoints).toContainEqual({ x: 200, y: 300 });
			expect(allPoints).toContainEqual({ x: 600, y: 350 });
			expect(allPoints.filter((p) => p.x === x && p.y === 300).length).toBeGreaterThanOrEqual(2);
			expect(allPoints.filter((p) => p.x === x && p.y === 350).length).toBeGreaterThanOrEqual(2);
		});

		it("a perpendicular wall that forms one chain with the continuation corners at the displaced vertex", () => {
			// Exterior L down to v2; one interior continues the line (shifted
			// left), another leaves v2 perpendicular. Interior degree 2 at v2 →
			// one chain through it: the corner is mitered at the displaced
			// vertex, 8px inside the exterior body (hidden by the exterior).
			const inside = [
				{ x: 0, y: 0 },
				{ x: 400, y: 0 },
				{ x: 400, y: 400 },
				{ x: 0, y: 400 },
			];
			const runs = buildWallPolylines(
				lShape([["w", 200, 200]], [["i1", "v2", "w", "interior"]]),
				[],
				DOOR_LEN,
				{ floorPolygon: inside },
			);
			const [interior] = runsOf(runs, "interior");
			expect(interior.polylines).toHaveLength(1);
			const pts = interior.polylines[0].points;
			expect(pts).toHaveLength(3);
			// The corner (middle point) is the displaced vertex; the chain may
			// start from either leaf.
			expect(pts[1]).toEqual({ x: 400 - offset, y: 200 });
			expect([pts[0], pts[2]]).toContainEqual({ x: 200, y: 200 });
			expect([pts[0], pts[2]]).toContainEqual({ x: 400 - offset, y: 400 });
		});

		it("a perpendicular wall ending at a displaced exterior vertex (degree ≥3) is trimmed from the ORIGINAL vertex to the inner face", () => {
			const inside = [
				{ x: 0, y: 0 },
				{ x: 400, y: 0 },
				{ x: 400, y: 400 },
				{ x: 0, y: 400 },
			];
			const runs = buildWallPolylines(
				lShape(
					[
						["w", 200, 200],
						["w2", 200, 300],
					],
					[
						["i1", "v2", "w", "interior"],
						["i2", "v2", "w2", "interior"],
					],
				),
				[],
				DOOR_LEN,
				{ floorPolygon: inside },
			);
			const interior = runsOf(runs, "interior");
			const allPoints = interior.flatMap((r) => r.polylines.flatMap((p) => p.points));
			// The perpendicular wall starts exactly at the exterior inner face —
			// not 8px short of it, which measuring from the displaced vertex
			// would give.
			expect(allPoints).toContainEqual({ x: 400 - ext / 2, y: 200 });
			expect(allPoints).toContainEqual({ x: 200, y: 200 });
			// The continuing wall is flush (shifted) and untouched by the trim.
			expect(allPoints).toContainEqual({ x: 400 - offset, y: 200 });
			expect(allPoints).toContainEqual({ x: 400 - offset, y: 400 });
		});

		it("shifts a straight interior wall only once when both ends continue exterior walls", () => {
			// Two exterior stubs pointing at each other, joined by one interior wall.
			const runs = buildWallPolylines(
				node(
					[
						["a0", 0, 0],
						["a1", 100, 0],
						["b1", 300, 0],
						["b0", 400, 0],
					],
					[
						["e0", "a0", "a1", "exterior"],
						["e1", "b1", "b0", "exterior"],
						["i0", "a1", "b1", "interior"],
					],
				),
				[],
				DOOR_LEN,
				{
					floorPolygon: [
						{ x: 0, y: 0 },
						{ x: 400, y: 0 },
						{ x: 400, y: 400 },
						{ x: 0, y: 400 },
					],
				},
			);
			const [interior] = runsOf(runs, "interior");
			expect(interior.polylines[0].points).toEqual([
				{ x: 100, y: offset },
				{ x: 300, y: offset },
			]);
		});
	});
});
