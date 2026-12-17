import { describe, expect, it } from "vitest";
import { resolveFootprint, rotatedBoundsSize } from "../footprint";

describe("resolveFootprint", () => {
	const template = { width: 80, height: 56 };

	it("is the template's pixel size when the position carries none", () => {
		expect(resolveFootprint({}, template)).toEqual({ width: 80, height: 56 });
		expect(resolveFootprint(undefined, template)).toEqual({ width: 80, height: 56 });
		expect(resolveFootprint(null, template)).toEqual({ width: 80, height: 56 });
	});

	it("keeps fractional template sizes as they are", () => {
		expect(resolveFootprint({}, { width: 110, height: 44.5 })).toEqual({
			width: 110,
			height: 44.5,
		});
	});

	it("prefers the position's own pixel size", () => {
		expect(resolveFootprint({ width: 76, height: 53 }, template)).toEqual({
			width: 76,
			height: 53,
		});
	});

	it("resolves each axis independently", () => {
		expect(resolveFootprint({ width: 112 }, template)).toEqual({ width: 112, height: 56 });
		expect(resolveFootprint({ width: null, height: 60 }, template)).toEqual({
			width: 80,
			height: 60,
		});
	});
});

describe("rotatedBoundsSize", () => {
	it("is the piece's own size at 0 and 180 degrees", () => {
		expect(rotatedBoundsSize(80, 56, 0)).toEqual({ width: 80, height: 56 });
		expect(rotatedBoundsSize(80, 56, 180)).toEqual({ width: 80, height: 56 });
		expect(rotatedBoundsSize(80, 56, 360)).toEqual({ width: 80, height: 56 });
	});

	it("swaps the sides exactly at quarter turns", () => {
		expect(rotatedBoundsSize(80, 56, 90)).toEqual({ width: 56, height: 80 });
		expect(rotatedBoundsSize(80, 56, 270)).toEqual({ width: 56, height: 80 });
		expect(rotatedBoundsSize(80, 56, -90)).toEqual({ width: 56, height: 80 });
	});

	it("grows to enclose a piece at any other angle", () => {
		const box = rotatedBoundsSize(100, 100, 45);
		expect(box.width).toBeCloseTo(100 * Math.SQRT2, 6);
		expect(box.height).toBeCloseTo(100 * Math.SQRT2, 6);
		const thirty = rotatedBoundsSize(80, 40, 30);
		expect(thirty.width).toBeCloseTo(80 * Math.cos(Math.PI / 6) + 40 * 0.5, 6);
		expect(thirty.height).toBeCloseTo(80 * 0.5 + 40 * Math.cos(Math.PI / 6), 6);
	});
});
