import { describe, expect, it } from "vitest";
import {
	SEAT_NODE_SIZE,
	computePortraitPosition,
	getEffectiveLayout,
	getLabelPositionForRotation,
	getPortraitCenteringOffsets,
} from "../desk-layouts";
import { parseSpacesWithPosition } from "../spaces";

describe("getEffectiveLayout", () => {
	const wideDesk = { width: 80, height: 56, seat_anchor: { x: 0, y: -19 } };

	it("puts a fixed-size node on the seat anchor", () => {
		const layout = getEffectiveLayout(wideDesk);
		expect(layout.seat).toEqual({ x: 0, y: -19 });
		expect(layout.portrait.width).toBe(SEAT_NODE_SIZE);
		expect(layout.portrait.x + layout.portrait.width / 2).toBe(40);
		expect(layout.portrait.y + layout.portrait.height / 2).toBe(28 - 19);
		expect(layout.baseRect).toMatchObject({ x: 0, y: 0, width: 80, height: 56 });
	});

	it("keeps the node size whatever the piece size", () => {
		const big = getEffectiveLayout({ width: 176, height: 64, seat_anchor: { x: 0, y: -20 } });
		expect(big.portrait.width).toBe(SEAT_NODE_SIZE);
		expect(big.portrait.rx).toBe(SEAT_NODE_SIZE / 2);
	});

	it("uses the drawn size for the box and moves the seat in proportion", () => {
		const layout = getEffectiveLayout(wideDesk, { size: { width: 160, height: 112 } });
		expect(layout.width).toBe(160);
		expect(layout.height).toBe(112);
		expect(layout.baseRect).toMatchObject({ x: 0, y: 0, width: 160, height: 112 });
		expect(layout.seat).toEqual({ x: 0, y: -38 });
	});

	it("keeps the node and the label text one size on a resized piece", () => {
		const small = getEffectiveLayout(wideDesk, { size: { width: 40, height: 28 } });
		const large = getEffectiveLayout(wideDesk, { size: { width: 200, height: 140 } });
		for (const layout of [small, large]) {
			expect(layout.portrait.width).toBe(SEAT_NODE_SIZE);
			expect(layout.portrait.height).toBe(SEAT_NODE_SIZE);
			expect(layout.label.fontSize).toBe(getEffectiveLayout(wideDesk).label.fontSize);
		}
		// The node stays centred on the scaled seat anchor.
		expect(large.portrait.y + large.portrait.height / 2).toBe(70 - 47.5);
	});

	it("mirrors the scaled seat when flipped", () => {
		const corner = { width: 80, height: 56, seat_anchor: { x: 20, y: -10 } };
		const layout = getEffectiveLayout(corner, { flip: true, size: { width: 160, height: 112 } });
		expect(layout.seat).toEqual({ x: -40, y: -20 });
	});

	it("takes the node size from the caller", () => {
		const layout = getEffectiveLayout(wideDesk, { nodeSize: 30 });
		expect(layout.portrait.width).toBe(30);
		expect(layout.portrait.rx).toBe(15);
	});

	it("defaults the seat to the centre", () => {
		const layout = getEffectiveLayout({ width: 48, height: 48 });
		expect(layout.seat).toEqual({ x: 0, y: 0 });
	});

	it("mirrors the seat when flipped", () => {
		const cubicle = { width: 92, height: 72, seat_anchor: { x: -6, y: -4 } };
		expect(getEffectiveLayout(cubicle).seat).toEqual({ x: -6, y: -4 });
		expect(getEffectiveLayout(cubicle, { flip: true }).seat).toEqual({ x: 6, y: -4 });
	});

	it("scales the seat position with the drawn size, not the node", () => {
		const layout = getEffectiveLayout(wideDesk);
		expect(computePortraitPosition(layout, 2, 2)).toEqual({ x: 0, y: -38 });
		const offsets = getPortraitCenteringOffsets(layout);
		expect(layout.portrait.x + layout.portrait.width / 2 + offsets.offsetX).toBe(0);
		expect(layout.portrait.y + layout.portrait.height / 2 + offsets.offsetY).toBe(0);
	});

	it("puts the label on the side away from the seat", () => {
		const top = getEffectiveLayout(wideDesk);
		const topLabel = getLabelPositionForRotation(top, 0);
		expect(topLabel.y).toBeGreaterThan(28);
		expect(topLabel.y).toBeLessThan(56);
		expect(Object.keys(top.labelPositions)).toEqual(["1", "2", "3"]);

		const parking = getEffectiveLayout({ width: 64, height: 128, seat_anchor: { x: 0, y: 40 } });
		expect(getLabelPositionForRotation(parking, 0).y).toBeLessThan(64);
	});

	it("hangs the label under a piece the node covers", () => {
		const spot = getEffectiveLayout({ width: 32, height: 32, seat_anchor: { x: 0, y: 0 } });
		expect(getLabelPositionForRotation(spot, 0).y).toBeGreaterThan(32);
	});

	it("counter-rotates the label and picks the end slot when sideways", () => {
		const layout = getEffectiveLayout(wideDesk);
		expect(getLabelPositionForRotation(layout, 90).counterRotation).toBe(-90);
		expect(getLabelPositionForRotation(layout, 90).x).toBeGreaterThan(40);
		expect(getLabelPositionForRotation(layout, 270).x).toBeLessThan(40);
	});
});

describe("parseSpacesWithPosition", () => {
	const spaces = [
		{ _id: "a", label: "D-001", template_id: "t1" },
		{ _id: "b", label: "D-002", template_id: "t1" },
		{ _id: "c", label: "Room", template_id: null },
	];

	it("draws a space only when it has a template and a layout position", () => {
		const visuals = parseSpacesWithPosition(spaces, {
			a: { x: 10, y: 20, rotation: 90, width: 76, height: 53, flip: true },
			c: { x: 1, y: 1 },
		});
		expect(visuals).toHaveLength(1);
		expect(visuals[0]).toMatchObject({
			spaceId: "a",
			templateId: "t1",
			x: 10,
			y: 20,
			rotation: 90,
			width: 76,
			height: 53,
			flip: true,
			label: "D-001",
		});
	});

	it("returns nothing without a layout", () => {
		expect(parseSpacesWithPosition(spaces)).toEqual([]);
	});
});
