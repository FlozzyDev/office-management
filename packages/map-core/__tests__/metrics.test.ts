import { describe, expect, it } from "vitest";
import {
	DEFAULT_MAP_METRICS,
	buildMapMetrics,
	clampSize,
	clampSizeByHeight,
	getWidthRange,
	resolveDoorLength,
	widthFromCornerDrag,
} from "../metrics";

const M = DEFAULT_MAP_METRICS;

describe("buildMapMetrics", () => {
	it("takes wall thickness from the trace", () => {
		const metrics = buildMapMetrics({ wall_thickness: { exterior: 22, interior: 10 } });
		expect(metrics.wallThickness).toEqual({ exterior: 22, interior: 10 });
		expect(metrics.doorLength).toEqual(M.doorLength);
		expect(metrics.sizeLimits).toEqual(M.sizeLimits);
	});

	it("falls back to the defaults per wall type", () => {
		expect(buildMapMetrics().wallThickness).toEqual(M.wallThickness);
		expect(buildMapMetrics(null).wallThickness).toEqual(M.wallThickness);
		expect(buildMapMetrics({ wall_thickness: { exterior: 30 } }).wallThickness).toEqual({
			exterior: 30,
			interior: M.wallThickness.interior,
		});
		expect(
			buildMapMetrics({ wall_thickness: { exterior: 0, interior: null } }).wallThickness,
		).toEqual(M.wallThickness);
	});

	it("does not change the defaults object", () => {
		buildMapMetrics({ wall_thickness: { exterior: 47, interior: 21 } });
		expect(DEFAULT_MAP_METRICS.wallThickness).toEqual({ exterior: 24, interior: 12 });
	});

	it("defaults to the kit's wall, door and node sizes", () => {
		expect(DEFAULT_MAP_METRICS.doorLength).toEqual({
			default: 60,
			small: 48,
			medium: 60,
			large: 72,
		});
		expect(DEFAULT_MAP_METRICS.seatNodeSize).toBe(37);
	});
});

describe("resolveDoorLength", () => {
	it("uses the door's own length", () => {
		expect(resolveDoorLength(M, { length: 120 })).toBe(120);
	});

	it("uses the default for a door with no length", () => {
		expect(resolveDoorLength(M, {})).toBe(M.doorLength.default);
		expect(resolveDoorLength(M, { length: null })).toBe(M.doorLength.default);
		expect(resolveDoorLength(M, { length: 0 })).toBe(M.doorLength.default);
		expect(resolveDoorLength(M, undefined)).toBe(M.doorLength.default);
	});
});

describe("getWidthRange", () => {
	it("scales desks and objects against the template", () => {
		expect(getWidthRange(M, "desk", { width: 80, height: 56 })).toEqual({ min: 40, max: 200 });
		expect(getWidthRange(M, "object", { width: 176, height: 64 })).toEqual({ min: 88, max: 440 });
	});

	it("rounds inward so both ends stay inside the limits", () => {
		expect(getWidthRange(M, "object", { width: 45, height: 30 })).toEqual({ min: 23, max: 112 });
	});

	it("limits an icon by its long side", () => {
		expect(getWidthRange(M, "icon", { width: 40, height: 40 })).toEqual({ min: 24, max: 160 });
		// Tall icon: the height is the long side, so the width range is narrower.
		expect(getWidthRange(M, "icon", { width: 32, height: 64 })).toEqual({ min: 12, max: 80 });
	});
});

describe("clampSize", () => {
	const desk = { width: 80, height: 56 };

	it("keeps a width inside the limits and follows the aspect ratio", () => {
		expect(clampSize(M, "desk", desk, 120)).toEqual({ width: 120, height: 84 });
		expect(clampSize(M, "desk", desk, 80)).toEqual(desk);
	});

	it("clamps to the smallest size", () => {
		expect(clampSize(M, "desk", desk, 1)).toEqual({ width: 40, height: 28 });
		expect(clampSize(M, "desk", desk, -50)).toEqual({ width: 40, height: 28 });
	});

	it("clamps to the largest size", () => {
		expect(clampSize(M, "desk", desk, 9999)).toEqual({ width: 200, height: 140 });
	});

	it("returns whole pixels", () => {
		expect(clampSize(M, "object", { width: 176, height: 64 }, 100.4)).toEqual({
			width: 100,
			height: 36,
		});
	});

	it("clamps icons in pixels, whatever the template size", () => {
		const icon = { width: 40, height: 40 };
		expect(clampSize(M, "icon", icon, 10)).toEqual({ width: 24, height: 24 });
		expect(clampSize(M, "icon", icon, 500)).toEqual({ width: 160, height: 160 });
		expect(clampSize(M, "icon", icon, 64)).toEqual({ width: 64, height: 64 });
	});

	it("treats a value that is not a number as the template width", () => {
		expect(clampSize(M, "desk", desk, Number.NaN)).toEqual(desk);
	});

	it("leaves a template with no area alone", () => {
		expect(clampSize(M, "object", { width: 0, height: 10 }, 50)).toEqual({ width: 0, height: 10 });
	});
});

describe("clampSizeByHeight", () => {
	const desk = { width: 80, height: 56 };

	it("derives the width from a typed height", () => {
		expect(clampSizeByHeight(M, "desk", desk, 84)).toEqual({ width: 120, height: 84 });
	});

	it("clamps at both ends", () => {
		expect(clampSizeByHeight(M, "desk", desk, 5)).toEqual({ width: 40, height: 28 });
		expect(clampSizeByHeight(M, "desk", desk, 5000)).toEqual({ width: 200, height: 140 });
	});
});

describe("widthFromCornerDrag", () => {
	const start = { width: 60, height: 80 };

	it("does not move without a drag", () => {
		expect(widthFromCornerDrag(start, 0)).toBe(60);
	});

	it("doubles when the corner is dragged out by half the diagonal", () => {
		expect(widthFromCornerDrag(start, 50)).toBeCloseTo(120);
	});

	it("shrinks when dragged toward the centre and stops at zero", () => {
		expect(widthFromCornerDrag(start, -25)).toBeCloseTo(30);
		expect(widthFromCornerDrag(start, -500)).toBe(0);
	});

	it("feeds the clamp: a drag past either limit lands on the limit", () => {
		const desk = { width: 80, height: 56 };
		expect(clampSize(M, "desk", desk, widthFromCornerDrag(desk, -1000))).toEqual({
			width: 40,
			height: 28,
		});
		expect(clampSize(M, "desk", desk, widthFromCornerDrag(desk, 1000))).toEqual({
			width: 200,
			height: 140,
		});
	});
});
