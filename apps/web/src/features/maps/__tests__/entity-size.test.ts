import { afterEach, describe, expect, it } from "vitest";
import {
	beginResize,
	clearAllSizeOverrides,
	endResize,
	entitySize,
	getAllSizeOverrides,
	isResizing,
	setSizeOverride,
} from "../components/canvas/pixi/entity-size";

describe("entitySize", () => {
	afterEach(() => clearAllSizeOverrides());

	const template = { width: 80, height: 56 };

	it("uses the template size for a position with no stored size", () => {
		expect(entitySize("a", { x: 0, y: 0 }, template)).toEqual({ width: 80, height: 56 });
	});

	it("uses the stored size over the template", () => {
		expect(entitySize("a", { width: 120, height: 84 }, template)).toEqual({
			width: 120,
			height: 84,
		});
	});

	it("uses an unsaved resize over the stored size", () => {
		setSizeOverride("a", { width: 40, height: 28 });
		expect(entitySize("a", { width: 120, height: 84 }, template)).toEqual({
			width: 40,
			height: 28,
		});
		expect(entitySize("b", { width: 120, height: 84 }, template)).toEqual({
			width: 120,
			height: 84,
		});
	});

	it("still answers without a template", () => {
		const size = entitySize("a", null, null);
		expect(size.width).toBeGreaterThan(0);
		expect(size.height).toBeGreaterThan(0);
	});

	it("hands Save one map for every kind and forgets it when cleared", () => {
		setSizeOverride("desk", { width: 100, height: 70 });
		setSizeOverride("icon", { width: 48, height: 48 });
		expect([...getAllSizeOverrides().keys()]).toEqual(["desk", "icon"]);
		clearAllSizeOverrides();
		expect(getAllSizeOverrides().size).toBe(0);
	});

	it("tracks the pieces of a running handle drag", () => {
		beginResize(["a", "b"]);
		expect(isResizing("a")).toBe(true);
		expect(isResizing("c")).toBe(false);
		endResize();
		expect(isResizing("a")).toBe(false);
	});
});
