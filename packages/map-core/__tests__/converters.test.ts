/**
 * Section converter tests — the section↔space link is single-direction:
 * TraceSection.linked_space_id is the only source of truth (Space.section_id
 * was removed), and fill colors key off SpaceTypeCategory, never names.
 */

import { describe, expect, it } from "vitest";
import { getSectionFillColor } from "../sections/colors";
import { editableToTraceSection, traceSectionToEditable } from "../sections/converters";
import type { EditableSection, TraceSectionData } from "../sections/types";

const SQUARE: [number, number][] = [
	[0, 0],
	[100, 0],
	[100, 100],
	[0, 100],
];

function makeTraceSection(overrides: Partial<TraceSectionData> = {}): TraceSectionData {
	return {
		section_id: "abc123",
		type: "space-area",
		polygon_coordinates: SQUARE,
		...overrides,
	};
}

describe("traceSectionToEditable", () => {
	it("joins the space via linked_space_id", () => {
		const editable = traceSectionToEditable(makeTraceSection({ linked_space_id: "space1" }), [
			{
				_id: "space1",
				label: "Room A",
				capacity: 6,
				spaceTypeName: "Meeting Room",
				spaceTypeCategory: "room",
			},
		]);

		expect(editable.id).toBe("section_abc123");
		expect(editable.spaceId).toBe("space1");
		expect(editable.spaceLabel).toBe("Room A");
		expect(editable.spaceTypeCategory).toBe("room");
		expect(editable.spaceCapacity).toBe(6);
		expect(editable.fill).toBe("#5B8FA8");
		expect(editable.label).toBeDefined();
	});

	it("leaves the section unlinked when linked_space_id is absent", () => {
		const editable = traceSectionToEditable(makeTraceSection(), [
			{ _id: "space1", label: "Room A", spaceTypeCategory: "room" },
		]);

		expect(editable.spaceId).toBeUndefined();
		expect(editable.spaceLabel).toBeUndefined();
		expect(editable.fill).toBe("#5C9069");
	});

	it("leaves the section unlinked when the linked space is not in the list", () => {
		const editable = traceSectionToEditable(
			makeTraceSection({ linked_space_id: "missing-space" }),
			[{ _id: "space1", label: "Room A", spaceTypeCategory: "room" }],
		);

		expect(editable.spaceId).toBeUndefined();
	});
});

describe("editableToTraceSection", () => {
	const editable: EditableSection = {
		id: "section_abc123",
		rings: [SQUARE.map(([x, y], i) => ({ id: `v${i}`, x, y }))],
		sectionType: "space-area",
		source: "drawn",
		spaceId: "space1",
		spaceLabel: "Room A",
		spaceTypeName: "Meeting Room",
		spaceTypeCategory: "room",
		spaceCapacity: 6,
	};

	it("strips the section_ id prefix and writes linked_space_id from spaceId", () => {
		const trace = editableToTraceSection(editable);

		expect(trace.section_id).toBe("abc123");
		expect(trace.type).toBe("space-area");
		expect(trace.linked_space_id).toBe("space1");
		expect(trace.polygon_coordinates).toEqual(SQUARE);
		expect(trace.boundary_path).toContain("M 0 0");
	});

	it("does not write denormalized space fields back to the trace", () => {
		const trace = editableToTraceSection(editable);

		expect(trace.space_type_name).toBeUndefined();
		expect(trace.space_capacity).toBeUndefined();
	});

	it("round-trips through traceSectionToEditable", () => {
		const trace = editableToTraceSection(editable);
		const back = traceSectionToEditable({ ...trace }, [
			{
				_id: "space1",
				label: "Room A",
				capacity: 6,
				spaceTypeName: "Meeting Room",
				spaceTypeCategory: "room",
			},
		]);

		expect(back.id).toBe(editable.id);
		expect(back.spaceId).toBe("space1");
		expect(back.spaceTypeCategory).toBe("room");
		expect(back.rings[0]?.map((v) => [v.x, v.y])).toEqual(SQUARE);
	});
});

describe("getSectionFillColor", () => {
	it("maps area categories to their fixed hues", () => {
		expect(getSectionFillColor("space-area", "room")).toBe("#5B8FA8");
		expect(getSectionFillColor("space-area", "office")).toBe("#8B6BAE");
		expect(getSectionFillColor("space-area", "aoi")).toBe("#DAA14A");
	});

	it("falls back to sage for unknown/point categories and missing category", () => {
		expect(getSectionFillColor("space-area", "workspace")).toBe("#5C9069");
		expect(getSectionFillColor("space-area")).toBe("#5C9069");
	});

	it("uses the wall color for wall-filler sections", () => {
		expect(getSectionFillColor("wall-filler", undefined, "#123456")).toBe("#123456");
		expect(getSectionFillColor("wall-filler")).toBe("#CFC2AB");
	});
});
