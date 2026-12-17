import { describe, expect, it } from "vitest";
import {
	BACKGROUND_OFFSET_LIMIT,
	BACKGROUND_SCALE_MAX,
	BACKGROUND_SCALE_MIN,
	clampBackgroundOffset,
	clampBackgroundScale,
	isBackgroundScaleInRange,
} from "../background-scale";

describe("clampBackgroundScale", () => {
	it("keeps values inside the range", () => {
		expect(clampBackgroundScale(1)).toBe(1);
		expect(clampBackgroundScale(0.5)).toBe(0.5);
		expect(clampBackgroundScale(BACKGROUND_SCALE_MIN)).toBe(BACKGROUND_SCALE_MIN);
		expect(clampBackgroundScale(BACKGROUND_SCALE_MAX)).toBe(BACKGROUND_SCALE_MAX);
	});

	it("clamps values outside the range", () => {
		expect(clampBackgroundScale(0)).toBe(BACKGROUND_SCALE_MIN);
		expect(clampBackgroundScale(-3)).toBe(BACKGROUND_SCALE_MIN);
		expect(clampBackgroundScale(0.049)).toBe(BACKGROUND_SCALE_MIN);
		expect(clampBackgroundScale(25)).toBe(BACKGROUND_SCALE_MAX);
	});

	it("rounds to two decimals", () => {
		expect(clampBackgroundScale(1.234)).toBe(1.23);
		expect(clampBackgroundScale(1.235)).toBe(1.24);
		expect(clampBackgroundScale(0.4375)).toBe(0.44);
		expect(clampBackgroundScale(0.1 + 0.2)).toBe(0.3);
	});

	it("returns the fallback for values that are not finite numbers", () => {
		expect(clampBackgroundScale(Number.NaN)).toBe(1);
		expect(clampBackgroundScale(Number.NaN, 2.5)).toBe(2.5);
		expect(clampBackgroundScale(Number.POSITIVE_INFINITY, 0.75)).toBe(0.75);
	});
});

describe("isBackgroundScaleInRange", () => {
	it("accepts the limits and everything between", () => {
		expect(isBackgroundScaleInRange(BACKGROUND_SCALE_MIN)).toBe(true);
		expect(isBackgroundScaleInRange(3)).toBe(true);
		expect(isBackgroundScaleInRange(BACKGROUND_SCALE_MAX)).toBe(true);
	});

	it("rejects values outside the limits and non-numbers", () => {
		expect(isBackgroundScaleInRange(0)).toBe(false);
		expect(isBackgroundScaleInRange(10.01)).toBe(false);
		expect(isBackgroundScaleInRange(Number.NaN)).toBe(false);
	});
});

describe("clampBackgroundOffset", () => {
	it("keeps whole values inside the range, negative included", () => {
		expect(clampBackgroundOffset(0)).toBe(0);
		expect(clampBackgroundOffset(240)).toBe(240);
		expect(clampBackgroundOffset(-1200)).toBe(-1200);
		expect(clampBackgroundOffset(BACKGROUND_OFFSET_LIMIT)).toBe(BACKGROUND_OFFSET_LIMIT);
		expect(clampBackgroundOffset(-BACKGROUND_OFFSET_LIMIT)).toBe(-BACKGROUND_OFFSET_LIMIT);
	});

	it("clamps values outside the range", () => {
		expect(clampBackgroundOffset(BACKGROUND_OFFSET_LIMIT + 1)).toBe(BACKGROUND_OFFSET_LIMIT);
		expect(clampBackgroundOffset(-9e9)).toBe(-BACKGROUND_OFFSET_LIMIT);
		expect(clampBackgroundOffset(Number.POSITIVE_INFINITY)).toBe(0);
	});

	it("rounds to a whole pixel and never returns negative zero", () => {
		expect(clampBackgroundOffset(12.4)).toBe(12);
		expect(clampBackgroundOffset(12.5)).toBe(13);
		expect(clampBackgroundOffset(-12.6)).toBe(-13);
		expect(Object.is(clampBackgroundOffset(-0.2), 0)).toBe(true);
	});

	it("returns the fallback for non-numbers", () => {
		expect(clampBackgroundOffset(Number.NaN)).toBe(0);
		expect(clampBackgroundOffset(Number.NaN, 64)).toBe(64);
		expect(clampBackgroundOffset(Number.parseFloat(""), -8)).toBe(-8);
	});
});
