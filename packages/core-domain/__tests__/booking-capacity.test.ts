import { describe, expect, it } from "vitest";
import { openSlots, peakConcurrency } from "../booking-capacity";

const DAY = { start: Number.NEGATIVE_INFINITY, end: Number.POSITIVE_INFINITY };

describe("peakConcurrency", () => {
	it("is 0 with no intervals", () => {
		expect(peakConcurrency([], { start: 0, end: 10 })).toBe(0);
	});

	it("counts overlapping intervals", () => {
		const intervals = [
			{ start: 0, end: 10 },
			{ start: 5, end: 15 },
			{ start: 8, end: 9 },
		];
		expect(peakConcurrency(intervals, { start: 0, end: 20 })).toBe(3);
	});

	it("does not count touching intervals as overlapping", () => {
		const intervals = [
			{ start: 9, end: 10 },
			{ start: 10, end: 11 },
			{ start: 11, end: 12 },
		];
		expect(peakConcurrency(intervals, { start: 9, end: 12 })).toBe(1);
	});

	it("returns the peak, not the total", () => {
		const intervals = [
			{ start: 9, end: 10 },
			{ start: 9, end: 10 },
			{ start: 10, end: 11 },
			{ start: 13, end: 14 },
		];
		expect(peakConcurrency(intervals, { start: 9, end: 17 })).toBe(2);
	});

	it("ignores intervals outside the window", () => {
		const intervals = [
			{ start: 0, end: 5 },
			{ start: 20, end: 30 },
		];
		expect(peakConcurrency(intervals, { start: 5, end: 20 })).toBe(0);
	});

	it("only counts the part of an interval that lies inside the window", () => {
		const intervals = [
			{ start: 0, end: 6 },
			{ start: 19, end: 30 },
		];
		expect(peakConcurrency(intervals, { start: 5, end: 20 })).toBe(1);
	});

	it("ignores empty and inverted intervals", () => {
		const intervals = [
			{ start: 5, end: 5 },
			{ start: 8, end: 6 },
		];
		expect(peakConcurrency(intervals, { start: 0, end: 10 })).toBe(0);
	});

	it("treats an unbounded interval as covering the whole window", () => {
		const intervals = [DAY, { start: 9, end: 10 }, { start: 10, end: 11 }];
		expect(peakConcurrency(intervals, { start: 9, end: 11 })).toBe(2);
		expect(peakConcurrency(intervals, DAY)).toBe(2);
	});

	it("does not depend on input order", () => {
		const intervals = [
			{ start: 10, end: 11 },
			{ start: 9, end: 10 },
			{ start: 9.5, end: 10.5 },
		];
		expect(peakConcurrency(intervals, { start: 0, end: 24 })).toBe(2);
	});
});

describe("openSlots", () => {
	it("is what is left", () => {
		expect(openSlots(3, 1)).toBe(2);
		expect(openSlots(1, 1)).toBe(0);
	});

	it("never goes below zero when slots were lowered under the bookings held", () => {
		expect(openSlots(2, 5)).toBe(0);
	});
});
