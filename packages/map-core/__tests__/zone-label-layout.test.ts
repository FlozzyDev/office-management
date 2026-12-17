import { describe, expect, it } from "vitest";
import {
	ZONE_LABEL_NAME_SIZE_LIMITS,
	anchorZoneLabels,
	extentOnScreen,
	holdLabelInZone,
	layoutZoneLabel,
	polygonExtent,
	zoneLabelCentreUnderIcon,
	zoneLabelNameSize,
	zoneLabelRoom,
	zoneNameLines,
	zoneTitleLines,
	zoneTitleName,
} from "../zone-labels";

const room = { name: "Nova", typeName: "Meeting Room", capacity: 6 };

describe("layoutZoneLabel", () => {
	it("orders the lines type, name, capacity, with the name largest and bold", () => {
		const layout = layoutZoneLabel({ ...room, width: 400, height: 300 });
		expect(layout?.lines.map((line) => line.role)).toEqual(["type", "name", "capacity"]);
		expect(layout?.lines.map((line) => line.text)).toEqual(["Meeting Room", "Nova", "Capacity: 6"]);
		expect(layout?.lines.map((line) => line.bold)).toEqual([false, true, false]);
		const [type, name, capacity] = layout?.lines ?? [];
		expect(name.fontSize).toBeGreaterThan(type.fontSize);
		expect(type.fontSize).toBe(capacity.fontSize);
	});

	it("fits the zone: no wider than 80% of it and well inside its height", () => {
		for (const [width, height] of [
			[400, 300],
			[160, 400],
			[600, 90],
			[120, 120],
		]) {
			const layout = layoutZoneLabel({ ...room, name: "Conference Room", width, height });
			expect(layout).not.toBeNull();
			expect(layout?.width ?? 0).toBeLessThanOrEqual(width * 0.8 + 0.001);
			expect(layout?.height ?? 0).toBeLessThanOrEqual(height * 0.7);
		}
	});

	it("shrinks with the zone and stops growing in a large one", () => {
		const small = layoutZoneLabel({ ...room, width: 200, height: 150 });
		const medium = layoutZoneLabel({ ...room, width: 400, height: 300 });
		const huge = layoutZoneLabel({ ...room, width: 4000, height: 3000 });
		const larger = layoutZoneLabel({ ...room, width: 8000, height: 6000 });
		expect(small?.scale ?? 0).toBeLessThan(medium?.scale ?? 0);
		expect(huge?.scale).toBe(2.2);
		expect(larger?.lines[1].fontSize).toBe(huge?.lines[1].fontSize);
	});

	it("does not blow a short name up to fill the zone", () => {
		const short = layoutZoneLabel({ name: "A1", width: 300, height: 600 });
		expect(short?.width ?? 0).toBeLessThan(300 * 0.2);
	});

	it("shows the name alone in a zone too small for the small lines, and nothing below that", () => {
		const tight = layoutZoneLabel({ ...room, width: 70, height: 50 });
		expect(tight?.lines.map((line) => line.role)).toEqual(["name"]);
		expect(tight?.lines[0].fontSize).toBeGreaterThanOrEqual(8);
		expect(tight?.width ?? 0).toBeLessThanOrEqual(70 * 0.8);
		expect(layoutZoneLabel({ ...room, width: 12, height: 12 })).toBeNull();
		expect(layoutZoneLabel({ ...room, name: "", width: 400, height: 300 })).toBeNull();
	});

	it("leaves the capacity line out when no capacity is given (an area of interest)", () => {
		const layout = layoutZoneLabel({
			name: "Lobby",
			typeName: "Area of Interest",
			width: 400,
			height: 300,
		});
		expect(layout?.lines.map((line) => line.role)).toEqual(["type", "name"]);
	});

	it("drops the status, then the booking title, before the type and capacity", () => {
		const extra = { ...room, title: "Sprint review", status: "Booked all day" };
		const all = layoutZoneLabel({ ...extra, width: 500, height: 400 });
		expect(all?.lines.map((line) => line.role)).toEqual([
			"type",
			"name",
			"title",
			"capacity",
			"status",
		]);
		const lower = layoutZoneLabel({ ...extra, width: 500, height: 62 });
		expect(lower?.lines.map((line) => line.role)).toEqual(["type", "name", "capacity"]);
	});

	it("carries a light halo that thins with a small label", () => {
		const big = layoutZoneLabel({ ...room, width: 800, height: 600 });
		const small = layoutZoneLabel({ ...room, width: 160, height: 120 });
		expect(big?.halo).toEqual({ color: 0xfbf9f4, alpha: 0.7, width: 5 });
		expect(small?.halo.width ?? 0).toBeLessThan(5);
		expect(small?.halo.width ?? 0).toBeGreaterThanOrEqual(1.5);
	});

	it("under an icon shows the name and capacity only, held small", () => {
		const free = layoutZoneLabel({ ...room, width: 800, height: 600 });
		const under = layoutZoneLabel({ ...room, width: 800, height: 600, underIconSize: 64 });
		const underLarge = layoutZoneLabel({ ...room, width: 800, height: 600, underIconSize: 96 });
		expect(under?.lines.map((line) => line.role)).toEqual(["name", "capacity"]);
		expect(under?.scale).toBe(0.7);
		expect(underLarge?.scale).toBe(0.9);
		expect(free?.scale ?? 0).toBeGreaterThan(0.9);
	});

	it("uses the caller's text measure", () => {
		const wide = layoutZoneLabel({
			...room,
			width: 400,
			height: 300,
			measure: (text, fontSize) => text.length * fontSize,
		});
		const narrow = layoutZoneLabel({ ...room, width: 400, height: 300 });
		expect(wide?.scale ?? 0).toBeLessThan(narrow?.scale ?? 0);
	});
});

describe("a name on several lines", () => {
	const twoLines = { ...room, name: "Conference Room", nameLines: ["Conference", "Room"] };

	it("draws one bold line per name line, between the type and the capacity", () => {
		const layout = layoutZoneLabel({ ...twoLines, width: 400, height: 300 });
		expect(layout?.lines.map((line) => [line.role, line.text, line.bold])).toEqual([
			["type", "Meeting Room", false],
			["name", "Conference", true],
			["name", "Room", true],
			["capacity", "Capacity: 6", false],
		]);
		const [, first, second] = layout?.lines ?? [];
		expect(first.fontSize).toBe(second.fontSize);
	});

	it("is fitted by its widest line, so a broken name can be larger in a narrow zone", () => {
		const narrow = { width: 220, height: 400 };
		const oneLine = layoutZoneLabel({ ...room, name: "Conference Room", ...narrow });
		const broken = layoutZoneLabel({ ...twoLines, ...narrow });
		expect(broken?.scale ?? 0).toBeGreaterThan(oneLine?.scale ?? 0);
		expect(broken?.width ?? 0).toBeLessThanOrEqual(220 * 0.8 + 0.001);
	});

	it("counts every line in the height, so it is smaller in a low zone", () => {
		const low = { width: 900, height: 120 };
		const oneLine = layoutZoneLabel({ ...room, name: "Conference Room", ...low });
		const broken = layoutZoneLabel({ ...twoLines, ...low });
		expect(broken?.scale ?? 0).toBeLessThan(oneLine?.scale ?? 0);
		const sizes = (broken?.lines ?? []).reduce((sum, line) => sum + line.fontSize, 0);
		expect(broken?.height).toBeCloseTo(sizes + 3 * (broken?.lineGap ?? 0));
		expect(broken?.height ?? 0).toBeLessThanOrEqual(120 * 0.7);
	});

	it("keeps the lines when only the name fits, and shows nothing below that", () => {
		const tight = layoutZoneLabel({ ...twoLines, width: 70, height: 60 });
		expect(tight?.lines.map((line) => line.text)).toEqual(["Conference", "Room"]);
		expect(tight?.height ?? 0).toBeLessThanOrEqual(30 + 0.001);
		expect(layoutZoneLabel({ ...twoLines, width: 20, height: 20 })).toBeNull();
	});

	it("hangs under an icon with every line", () => {
		const under = layoutZoneLabel({ ...twoLines, width: 800, height: 600, underIconSize: 64 });
		expect(under?.lines.map((line) => line.text)).toEqual(["Conference", "Room", "Capacity: 6"]);
		expect(under?.scale).toBe(0.7);
		if (!under) throw new Error("no layout");
		const centre = zoneLabelCentreUnderIcon(100, 64, under);
		expect(centre - under.height / 2).toBeGreaterThan(100 + 32);
	});
});

describe("a name size the user set", () => {
	const big = { width: 400, height: 300 };

	it("draws the name at that size and the other lines in proportion", () => {
		const auto = layoutZoneLabel({ ...room, ...big });
		const set = layoutZoneLabel({ ...room, ...big, nameFontSize: 19 });
		expect(set?.lines.map((line) => line.role)).toEqual(["type", "name", "capacity"]);
		expect(set?.lines[1].fontSize).toBe(19);
		expect(set?.scale).toBe(0.5);
		expect(set?.lines[0].fontSize).toBe(13);
		expect(set?.lineGap).toBe(4);
		expect((set?.lines[0].fontSize ?? 0) / 19).toBeCloseTo(
			(auto?.lines[0].fontSize ?? 0) / (auto?.lines[1].fontSize ?? 1),
		);
	});

	it("is not fitted to the zone: it may be larger than the zone would give", () => {
		const auto = layoutZoneLabel({ ...room, width: 200, height: 150 });
		const set = layoutZoneLabel({ ...room, width: 200, height: 150, nameFontSize: 60 });
		expect(set?.lines[1].fontSize).toBe(60);
		expect(set?.lines[1].fontSize ?? 0).toBeGreaterThan(auto?.lines[1].fontSize ?? 0);
	});

	it("is held between the smallest and the largest name", () => {
		expect(ZONE_LABEL_NAME_SIZE_LIMITS).toEqual({ min: 8, max: 84 });
		const most = layoutZoneLabel({ ...room, ...big, nameFontSize: 500 });
		expect(most?.lines[1].fontSize).toBe(84);
		const least = layoutZoneLabel({ ...room, ...big, nameFontSize: 2 });
		expect(least?.lines.map((line) => [line.role, line.fontSize])).toEqual([["name", 8]]);
	});

	it("shows the name alone when the small lines would be unreadable", () => {
		const small = layoutZoneLabel({ ...room, ...big, nameFontSize: 12 });
		expect(small?.lines.map((line) => line.role)).toEqual(["name"]);
		const readable = layoutZoneLabel({ ...room, ...big, nameFontSize: 13 });
		expect(readable?.lines.map((line) => line.role)).toEqual(["type", "name", "capacity"]);
	});

	it("is the same at every map rotation", () => {
		const wide = { width: 600, height: 120 };
		const label = { ...room, name: "Conference Room", nameFontSize: 30 };
		const level = layoutZoneLabel({ ...label, ...wide });
		const turned = layoutZoneLabel({ ...label, ...extentOnScreen(wide, 90) });
		expect(turned).toEqual(level);
		const fitted = layoutZoneLabel({
			...room,
			name: "Conference Room",
			...extentOnScreen(wide, 90),
		});
		expect(fitted?.lines.find((line) => line.bold)?.fontSize ?? 30).toBeLessThan(30);
	});

	it("holds under an icon, past the size an icon label is otherwise kept to", () => {
		const under = layoutZoneLabel({ ...room, ...big, underIconSize: 64, nameFontSize: 38 });
		expect(under?.lines.map((line) => [line.role, line.fontSize])).toEqual([
			["name", 38],
			["capacity", 26],
		]);
	});

	it("applies to every line of a broken name", () => {
		const layout = layoutZoneLabel({
			...room,
			name: "Conference Room",
			nameLines: ["Conference", "Room"],
			...big,
			nameFontSize: 24,
		});
		expect(layout?.lines.filter((line) => line.role === "name").map((l) => l.fontSize)).toEqual([
			24, 24,
		]);
	});

	it("lets the booking lines go first when the block would outgrow the zone", () => {
		const extra = { ...room, title: "Sprint review", status: "Booked all day", nameFontSize: 38 };
		const roomy = layoutZoneLabel({ ...extra, width: 500, height: 400 });
		expect(roomy?.lines.map((line) => line.role)).toEqual([
			"type",
			"name",
			"title",
			"capacity",
			"status",
		]);
		const low = layoutZoneLabel({ ...extra, width: 500, height: 180 });
		expect(low?.lines.map((line) => line.role)).toEqual(["type", "name", "capacity"]);
	});
});

describe("zoneLabelNameSize", () => {
	it("reads the size only from a label that has its own", () => {
		expect(zoneLabelNameSize({ fontSize: 30, sizeOverride: true })).toBe(30);
		expect(zoneLabelNameSize({ fontSize: 16 })).toBeUndefined();
		expect(zoneLabelNameSize({ fontSize: 30, sizeOverride: false })).toBeUndefined();
		expect(zoneLabelNameSize(undefined)).toBeUndefined();
		expect(zoneLabelNameSize({ sizeOverride: true })).toBeUndefined();
	});

	it("holds it inside the limits", () => {
		expect(zoneLabelNameSize({ fontSize: 3, sizeOverride: true })).toBe(8);
		expect(zoneLabelNameSize({ fontSize: 300, sizeOverride: true })).toBe(84);
	});
});

describe("zone title text", () => {
	it("splits typed text into trimmed lines and drops empty ones", () => {
		expect(zoneTitleLines("Conference\nRoom")).toEqual(["Conference", "Room"]);
		expect(zoneTitleLines("  Conference  \n\n  Room \n")).toEqual(["Conference", "Room"]);
		expect(zoneTitleLines("Board   room")).toEqual(["Board room"]);
		expect(zoneTitleLines(" \n ")).toEqual([]);
	});

	it("folds anything past the third line into it", () => {
		expect(zoneTitleLines("a\nb\nc\nd\ne")).toEqual(["a", "b", "c d e"]);
	});

	it("names the zone with the lines on one", () => {
		expect(zoneTitleName(["Conference", "Room"])).toBe("Conference Room");
	});

	it("draws stored lines only while they still spell the name", () => {
		expect(zoneNameLines("Conference Room", ["Conference", "Room"])).toEqual([
			"Conference",
			"Room",
		]);
		expect(zoneNameLines("Board Room", ["Conference", "Room"])).toEqual(["Board Room"]);
		expect(zoneNameLines("Nova", ["Nova"])).toEqual(["Nova"]);
		expect(zoneNameLines("Nova", undefined)).toEqual(["Nova"]);
		expect(zoneNameLines("Nova", [])).toEqual(["Nova"]);
	});
});

describe("zoneLabelCentreUnderIcon", () => {
	it("hangs the block below the icon's bottom edge", () => {
		const layout = layoutZoneLabel({ name: "Kitchen", width: 300, height: 300, underIconSize: 64 });
		if (!layout) throw new Error("no layout");
		const centre = zoneLabelCentreUnderIcon(100, 64, layout);
		expect(centre - layout.height / 2).toBeGreaterThan(100 + 32);
		expect(centre - layout.height / 2).toBeLessThan(100 + 32 + 12);
	});
});

describe("polygonExtent", () => {
	it("measures the bounding box", () => {
		expect(
			polygonExtent([
				{ x: 10, y: 20 },
				{ x: 110, y: 20 },
				{ x: 60, y: 90 },
			]),
		).toEqual({ width: 100, height: 70 });
		expect(polygonExtent([])).toEqual({ width: 0, height: 0 });
	});
});

describe("extentOnScreen", () => {
	const wide = { width: 600, height: 120 };

	it("swaps the sides at 90 and 270 and keeps them at 0 and 180", () => {
		expect(extentOnScreen(wide)).toEqual(wide);
		expect(extentOnScreen(wide, 180)).toEqual(wide);
		expect(extentOnScreen(wide, 90)).toEqual({ width: 120, height: 600 });
		expect(extentOnScreen(wide, 270)).toEqual({ width: 120, height: 600 });
		expect(extentOnScreen(wide, -90)).toEqual({ width: 120, height: 600 });
		expect(extentOnScreen(wide, 360)).toEqual(wide);
	});

	it("keeps a wide room's label inside it once the map is turned", () => {
		const label = { ...room, name: "Conference Room" };
		const level = layoutZoneLabel({ ...label, ...wide });
		const turned = layoutZoneLabel({ ...label, ...extentOnScreen(wide, 90) });
		expect(level).not.toBeNull();
		expect(turned).not.toBeNull();
		// laid out for the unturned box the label is wider than the room now is
		expect(level?.width ?? 0).toBeGreaterThan(120);
		expect(turned?.width ?? 0).toBeLessThanOrEqual(120 * 0.8 + 0.001);
		expect(turned?.height ?? 0).toBeLessThanOrEqual(600 * 0.7);
		expect(turned?.scale ?? 0).toBeLessThan(level?.scale ?? 0);
	});

	it("four turns give the first layout again", () => {
		const label = { ...room, name: "Conference Room" };
		expect(layoutZoneLabel({ ...label, ...extentOnScreen(wide, 360) })).toEqual(
			layoutZoneLabel({ ...label, ...wide }),
		);
	});
});

describe("anchorZoneLabels with a turned map", () => {
	const zone = {
		id: "z",
		name: "Kitchen",
		capacity: 4,
		polygon: [
			{ x: 0, y: 0 },
			{ x: 900, y: 0 },
			{ x: 900, y: 150 },
			{ x: 0, y: 150 },
		],
	};
	const icon = { id: "i", name: "Kitchen", x: 450, y: 20, height: 64 };

	it("drops a larger or longer label further from the icon's centre", () => {
		const plain = anchorZoneLabels([zone], [icon]).get("z");
		const broken = anchorZoneLabels(
			[{ ...zone, name: "Staff Kitchen", nameLines: ["Staff", "Kitchen"] }],
			[icon],
		).get("z");
		const large = anchorZoneLabels([{ ...zone, nameFontSize: 60 }], [icon]).get("z");
		expect(broken?.y ?? 0).toBeGreaterThan(plain?.y ?? 0);
		expect(large?.y ?? 0).toBeGreaterThan(plain?.y ?? 0);
	});

	it("fits the label under the icon to the zone as seen", () => {
		const level = anchorZoneLabels([zone], [icon]).get("z");
		const turned = anchorZoneLabels([zone], [icon], 90).get("z");
		expect(level).toBeDefined();
		expect(turned).toBeDefined();
		// narrower on screen, so the block is smaller and sits closer to the icon
		expect(turned?.y).toBe(icon.y);
		expect((turned?.x ?? 0) - icon.x).toBeLessThan((level?.y ?? 0) - icon.y);
		expect((turned?.x ?? 0) - icon.x).toBeGreaterThan(0);
		// at 180 under the icon on screen is up on the map, out of this zone: the label goes above
		const flipped = anchorZoneLabels([zone], [icon], 180).get("z");
		expect(flipped?.x).toBe(icon.x);
		expect((flipped?.y ?? 0) - icon.y).toBe((level?.y ?? 0) - icon.y);
	});
});

describe("holdLabelInZone", () => {
	const zone = [
		{ x: 100, y: 100 },
		{ x: 700, y: 100 },
		{ x: 700, y: 220 },
		{ x: 100, y: 220 },
	];
	const block = { width: 90, height: 40 };

	it("leaves an unturned map alone", () => {
		expect(holdLabelInZone({ x: 690, y: 110 }, block, zone, 0)).toEqual({ x: 690, y: 110 });
	});

	it("moves a centre near the edge in by half the block as it lies on the map", () => {
		// at 90 the block is 40 across and 90 down in map coordinates
		expect(holdLabelInZone({ x: 690, y: 160 }, block, zone, 90)).toEqual({ x: 676, y: 160 });
		expect(holdLabelInZone({ x: 400, y: 110 }, block, zone, 90)).toEqual({ x: 400, y: 149 });
		expect(holdLabelInZone({ x: 690, y: 110 }, block, zone, 180)).toEqual({ x: 651, y: 124 });
	});

	it("centres a block too large for the zone and leaves an outside centre alone", () => {
		expect(holdLabelInZone({ x: 400, y: 110 }, { width: 200, height: 40 }, zone, 90).y).toBe(160);
		expect(holdLabelInZone({ x: 50, y: 160 }, block, zone, 90)).toEqual({ x: 50, y: 160 });
	});

	it("does not move a centre that already keeps the block inside", () => {
		expect(holdLabelInZone({ x: 400, y: 160 }, block, zone, 270)).toEqual({ x: 400, y: 160 });
	});
});

describe("zoneLabelRoom", () => {
	// An L: 400 wide along the top 100 px, 100 wide below it down to 300.
	const zone = [
		{ x: 0, y: 0 },
		{ x: 400, y: 0 },
		{ x: 400, y: 100 },
		{ x: 100, y: 100 },
		{ x: 100, y: 300 },
		{ x: 0, y: 300 },
	];

	it("is the zone's width and height through the label's centre", () => {
		expect(zoneLabelRoom(zone, { x: 50, y: 50 })).toEqual({ width: 400, height: 300 });
		expect(zoneLabelRoom(zone, { x: 250, y: 50 })).toEqual({ width: 400, height: 100 });
		expect(zoneLabelRoom(zone, { x: 50, y: 200 })).toEqual({ width: 100, height: 300 });
	});

	it("is the whole box for a label under an icon", () => {
		expect(zoneLabelRoom(zone, { x: 50, y: 200 }, { underIcon: true })).toEqual(
			polygonExtent(zone),
		);
	});

	it("swaps across and down on a map turned a quarter", () => {
		expect(zoneLabelRoom(zone, { x: 250, y: 50 }, { orientation: 90 })).toEqual({
			width: 100,
			height: 400,
		});
		expect(zoneLabelRoom(zone, { x: 250, y: 50 }, { orientation: 180 })).toEqual({
			width: 400,
			height: 100,
		});
	});
});
