import { describe, expect, it } from "vitest";
import type { IconInstance } from "../../types";
import type { EditableSection } from "@app/map-core";
import type { SectionWithSpace } from "../../types";
import {
	anchorDraftSections,
	draftZonesForAnchor,
	findZoneLabelAnchors,
	storedZonesForAnchor,
} from "../zone-label-anchors";

const zone = {
	id: "kitchen",
	name: "Kitchen",
	polygon: [
		{ x: 0, y: 0 },
		{ x: 400, y: 0 },
		{ x: 400, y: 300 },
		{ x: 0, y: 300 },
	],
};
const icon = { id: "i1", name: "Kitchen", x: 200, y: 150 } as IconInstance;
const anchorAt = (orientation: number) => {
	const anchor = findZoneLabelAnchors([zone], [icon], () => 40, orientation).get("kitchen");
	if (!anchor) throw new Error("no anchor");
	return { dx: anchor.x - icon.x, dy: anchor.y - icon.y };
};

describe("a zone's title lines and size on the way to its anchor", () => {
	const ring = zone.polygon.map((point, i) => ({ id: `v${i}`, ...point }));
	const draftSection = {
		id: "section_k",
		rings: [ring],
		sectionType: "space-area",
		source: "drawn",
		spaceId: "s1",
		spaceLabel: "Staff Kitchen",
		spaceLabelLines: ["Staff", "Kitchen"],
		spaceTypeCategory: "aoi",
		label: { x: 200, y: 150, fontSize: 30, sizeOverride: true },
	} as EditableSection;

	it("reads them from a draft area", () => {
		expect(draftZonesForAnchor([draftSection])[0]).toMatchObject({
			name: "Staff Kitchen",
			nameLines: ["Staff", "Kitchen"],
			nameFontSize: 30,
		});
		const auto = { ...draftSection, label: { x: 200, y: 150, fontSize: 16 } };
		expect(draftZonesForAnchor([auto])[0].nameFontSize).toBeUndefined();
	});

	it("reads them from a stored area", () => {
		const stored = {
			section_id: "k",
			type: "space-area",
			polygon_coordinates: zone.polygon.map((p) => [p.x, p.y]),
			label: { x: 200, y: 150, fontSize: 30, sizeOverride: true },
			space: { label: "Staff Kitchen", label_lines: ["Staff", "Kitchen"] },
		} as unknown as SectionWithSpace;
		expect(storedZonesForAnchor([stored])[0]).toMatchObject({
			name: "Staff Kitchen",
			nameLines: ["Staff", "Kitchen"],
			nameFontSize: 30,
		});
	});

	it("keeps the size on the label that is moved under the icon", () => {
		const anchors = findZoneLabelAnchors(draftZonesForAnchor([draftSection]), [icon], () => 40);
		const [anchored] = anchorDraftSections([draftSection], anchors);
		expect(anchored.labelUnderIconSize).toBe(40);
		expect(anchored.label).toMatchObject({
			fontSize: 30,
			sizeOverride: true,
			positionOverride: true,
		});
	});
});

describe("zone label under its icon on a rotated map", () => {
	it("sits below the icon on an unrotated map", () => {
		const { dx, dy } = anchorAt(0);
		expect(dx).toBe(0);
		expect(dy).toBeGreaterThan(20);
	});

	it("keeps the same distance, turned so it is still below the icon on screen", () => {
		const below = anchorAt(0).dy;
		// The view turns clockwise by the orientation, so map +x points down the screen at 90.
		expect(anchorAt(90)).toEqual({ dx: below, dy: 0 });
		expect(anchorAt(180)).toEqual({ dx: 0, dy: -below });
		expect(anchorAt(270)).toEqual({ dx: -below, dy: 0 });
		expect(anchorAt(360)).toEqual({ dx: 0, dy: below });
	});
});
