import { afterEach, describe, expect, it } from "vitest";
import { measureFitInsets } from "../fit-insets";

function mark(side: string, rect: { left: number; top: number; right: number; bottom: number }) {
	const el = document.createElement("div");
	el.dataset.fitInset = side;
	el.getBoundingClientRect = () =>
		({
			...rect,
			x: rect.left,
			y: rect.top,
			width: rect.right - rect.left,
			height: rect.bottom - rect.top,
			toJSON: () => ({}),
		}) as DOMRect;
	document.body.appendChild(el);
}

function setWindow(width: number, height: number) {
	Object.defineProperty(window, "innerWidth", { value: width, configurable: true });
	Object.defineProperty(window, "innerHeight", { value: height, configurable: true });
}

describe("measureFitInsets", () => {
	afterEach(() => {
		document.body.innerHTML = "";
	});

	it("is zero on every side with no furniture", () => {
		setWindow(1600, 950);
		expect(measureFitInsets()).toEqual({ top: 0, right: 0, bottom: 0, left: 0 });
	});

	it("takes the lowest top mark, the left rail, the drawer and the right panel", () => {
		setWindow(1600, 950);
		mark("top", { left: 0, top: 0, right: 1600, bottom: 68 });
		mark("top", { left: 654, top: 84, right: 946, bottom: 120 });
		mark("left", { left: 16, top: 84, right: 304, bottom: 370 });
		mark("bottom", { left: 0, top: 820, right: 1600, bottom: 950 });
		mark("right", { left: 1204, top: 84, right: 1584, bottom: 600 });
		expect(measureFitInsets()).toEqual({ top: 120, right: 396, bottom: 130, left: 304 });
	});

	it("measures a floating bottom card from its top edge", () => {
		setWindow(1600, 950);
		mark("bottom", { left: 90, top: 734, right: 1370, bottom: 934 });
		expect(measureFitInsets().bottom).toBe(216);
	});

	it("skips a mark with no size", () => {
		setWindow(1600, 950);
		mark("right", { left: 1204, top: 84, right: 1204, bottom: 84 });
		expect(measureFitInsets().right).toBe(0);
	});

	it("ignores a side panel wider than a third of the window", () => {
		setWindow(1000, 800);
		mark("left", { left: 16, top: 84, right: 304, bottom: 370 });
		mark("right", { left: 604, top: 84, right: 984, bottom: 600 });
		expect(measureFitInsets()).toMatchObject({ left: 304, right: 0 });
	});

	it("ignores a right panel laid out as a full-width sheet", () => {
		setWindow(390, 800);
		mark("right", { left: 0, top: 320, right: 390, bottom: 800 });
		expect(measureFitInsets().right).toBe(0);
	});
});
