import { describe, expect, it } from "vitest";
import {
	MIN_WINDOW_LENGTH_PX,
	hitTestWindowEnd,
	moveWindowOnSegment,
	resizeWindowEnd,
	setWindowLength,
	snapPointToSegment,
	windowLength,
} from "../window-geometry";

/** A horizontal wall from x=0 to x=320 at y=100. */
const wall = { from: { x: 0, y: 100 }, to: { x: 320, y: 100 } };
/** A window on that wall spanning x=64..128. */
const win = { x1: 64, y1: 100, x2: 128, y2: 100 };

describe("hitTestWindowEnd", () => {
	it("returns the nearer end inside the radius and null outside it", () => {
		expect(hitTestWindowEnd({ x: 66, y: 103 }, win, 8)).toBe("start");
		expect(hitTestWindowEnd({ x: 125, y: 98 }, win, 8)).toBe("end");
		expect(hitTestWindowEnd({ x: 96, y: 100 }, win, 8)).toBeNull();
	});
});

describe("snapPointToSegment", () => {
	it("projects onto the wall at a whole pixel and stays between its ends", () => {
		expect(snapPointToSegment(wall, { x: 173.4, y: 131 })).toEqual({ x: 173, y: 100 });
		expect(snapPointToSegment(wall, { x: -40, y: 90 })).toEqual({ x: 0, y: 100 });
		expect(snapPointToSegment(wall, { x: 999, y: 90 })).toEqual({ x: 320, y: 100 });
	});
});

describe("resizeWindowEnd", () => {
	it("moves the dragged end to the pointer's pixel and keeps the other end fixed", () => {
		const r = resizeWindowEnd(win, "end", { x: 173.4, y: 120 }, wall);
		expect(r).toEqual({ x1: 64, y1: 100, x2: 173, y2: 100 });
		const l = resizeWindowEnd(win, "start", { x: 38.7, y: 90 }, wall);
		expect(l).toEqual({ x1: 39, y1: 100, x2: 128, y2: 100 });
	});

	it("never lets the dragged end cross or come closer than the minimum to the fixed end", () => {
		const r = resizeWindowEnd(win, "end", { x: 10, y: 100 }, wall);
		expect(r).toEqual({ x1: 64, y1: 100, x2: 64 + MIN_WINDOW_LENGTH_PX, y2: 100 });
		const l = resizeWindowEnd(win, "start", { x: 300, y: 100 }, wall);
		expect(l).toEqual({ x1: 128 - MIN_WINDOW_LENGTH_PX, y1: 100, x2: 128, y2: 100 });
	});

	it("clamps the dragged end to the wall's own ends", () => {
		const r = resizeWindowEnd(win, "end", { x: 999, y: 100 }, wall);
		expect(r).toEqual({ x1: 64, y1: 100, x2: 320, y2: 100 });
		const l = resizeWindowEnd(win, "start", { x: -999, y: 100 }, wall);
		expect(l).toEqual({ x1: 0, y1: 100, x2: 128, y2: 100 });
	});

	it("a minimum-length window at the wall's end dragged outward stays pinned", () => {
		const flush = { x1: 320 - MIN_WINDOW_LENGTH_PX, y1: 100, x2: 320, y2: 100 };
		expect(resizeWindowEnd(flush, "start", { x: 330, y: 100 }, wall)).toEqual(flush);
	});

	it("returns null when the fixed end leaves no room for the minimum", () => {
		const tight = { x1: 314, y1: 100, x2: 320, y2: 100 };
		expect(resizeWindowEnd(tight, "end", { x: 400, y: 100 }, wall)).toBeNull();
	});

	it("works on a vertical wall", () => {
		const vWall = { from: { x: 50, y: 0 }, to: { x: 50, y: 200 } };
		const vWin = { x1: 50, y1: 32, x2: 50, y2: 64 };
		expect(resizeWindowEnd(vWin, "end", { x: 70, y: 103 }, vWall)).toEqual({
			x1: 50,
			y1: 32,
			x2: 50,
			y2: 103,
		});
	});
});

describe("moveWindowOnSegment", () => {
	it("keeps the length and follows the pointer in whole pixels", () => {
		const m = moveWindowOnSegment(wall, { x: 203.3, y: 100 }, 64);
		expect(m).toEqual({ x1: 171, y1: 100, x2: 235, y2: 100 });
		expect(m && windowLength(m)).toBe(64);
	});

	it("keeps the whole window inside the wall at either end", () => {
		expect(moveWindowOnSegment(wall, { x: -50, y: 100 }, 64)).toEqual({
			x1: 0,
			y1: 100,
			x2: 64,
			y2: 100,
		});
		expect(moveWindowOnSegment(wall, { x: 900, y: 100 }, 64)).toEqual({
			x1: 256,
			y1: 100,
			x2: 320,
			y2: 100,
		});
	});

	it("centres on the wall's midpoint within the tolerance", () => {
		expect(moveWindowOnSegment(wall, { x: 166, y: 100 }, 64, 8)).toEqual({
			x1: 128,
			y1: 100,
			x2: 192,
			y2: 100,
		});
		expect(moveWindowOnSegment(wall, { x: 170, y: 100 }, 64, 8)).toEqual({
			x1: 138,
			y1: 100,
			x2: 202,
			y2: 100,
		});
	});

	it("refuses a wall shorter than the window", () => {
		const short = { from: { x: 0, y: 0 }, to: { x: 40, y: 0 } };
		expect(moveWindowOnSegment(short, { x: 20, y: 0 }, 64)).toBeNull();
	});
});

describe("setWindowLength", () => {
	it("resizes about the centre in whole pixels", () => {
		expect(setWindowLength(win, wall, 100)).toEqual({ x1: 46, y1: 100, x2: 146, y2: 100 });
	});

	it("holds the minimum and the wall's own length", () => {
		const small = setWindowLength(win, wall, 3);
		expect(small && windowLength(small)).toBe(MIN_WINDOW_LENGTH_PX);
		expect(setWindowLength(win, wall, 5000)).toEqual({ x1: 0, y1: 100, x2: 320, y2: 100 });
	});

	it("shifts along the wall rather than passing an end", () => {
		const nearEnd = { x1: 280, y1: 100, x2: 310, y2: 100 };
		expect(setWindowLength(nearEnd, wall, 80)).toEqual({ x1: 240, y1: 100, x2: 320, y2: 100 });
	});

	it("keeps the direction of a window stored end to start", () => {
		const reversed = { x1: 128, y1: 100, x2: 64, y2: 100 };
		expect(setWindowLength(reversed, wall, 100)).toEqual({ x1: 146, y1: 100, x2: 46, y2: 100 });
	});

	it("stays on whole pixels when the wall and the window differ in parity", () => {
		const odd = { from: { x: 0, y: 0 }, to: { x: 305, y: 0 } };
		const centred = { x1: 122, y1: 0, x2: 183, y2: 0 };
		expect(setWindowLength(centred, odd, 16)).toEqual({ x1: 145, y1: 0, x2: 161, y2: 0 });
	});

	it("returns null on a wall shorter than the minimum", () => {
		const stub = { from: { x: 0, y: 0 }, to: { x: 10, y: 0 } };
		expect(setWindowLength({ x1: 0, y1: 0, x2: 10, y2: 0 }, stub, 40)).toBeNull();
	});
});
