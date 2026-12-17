import { describe, expect, it } from "vitest";
import { FLOOR_LABEL_DEFAULT_COLOR, FLOOR_LABEL_DEFAULT_FONT_SIZE } from "../entities/floor-label";
import { type MapCommitInput, MapCommitSchema } from "../entities/map-commit";
import { FULL_MAP_COMMIT, ID, OTHER } from "./fixtures/map-commit";

const empty: MapCommitInput = {
	trace: null,
	positions: {},
	spaces: [],
	objects: [],
	icons: [],
	labels: [],
};

describe("MapCommitSchema", () => {
	it("keeps every field the builder owns", () => {
		expect(MapCommitSchema.parse(FULL_MAP_COMMIT)).toEqual(FULL_MAP_COMMIT);
	});

	it("accepts a floor with no trace and no records", () => {
		expect(MapCommitSchema.parse(empty)).toEqual(empty);
	});

	it("drops fields the builder does not own", () => {
		const parsed = MapCommitSchema.parse({
			...empty,
			trace: {
				background_image_url: "https://cdn.example/plan.webp",
				background_image_natural_width: 2000,
				defaultLabelFontSize: 22,
				sections: [
					{
						section_id: "s1",
						type: "wall-filler",
						polygon_coordinates: [],
						image_url: "https://cdn.example/s1.webp",
						created_at: "2026-01-01T00:00:00.000Z",
					},
				],
			},
			spaces: [
				{
					_id: ID,
					space_type_id: OTHER,
					label: "D-001",
					assignments: [{ user_ids: ["u1"] }],
					groupId: "group-1",
					amenity_ids: ["a1"],
					image_url: "https://cdn.example/d1.webp",
					orderKey: "a0",
				},
			],
		});

		expect(parsed.trace).toEqual({
			sections: [{ section_id: "s1", type: "wall-filler", polygon_coordinates: [] }],
			doors: [],
			windows: [],
			stairs: [],
			rects: [],
			orientation: 0,
		});
		expect(parsed.spaces[0]).toEqual({
			_id: ID,
			space_type_id: OTHER,
			label: "D-001",
			template_id: undefined,
			capacity: null,
			slots: 1,
			is_reservable: true,
			is_active: true,
		});
	});

	it("fills a label's look and a position's rotation when they are left out", () => {
		const parsed = MapCommitSchema.parse({
			...empty,
			positions: { [ID]: { x: 1, y: 2 } },
			labels: [{ _id: ID, text: "Reception" }],
		});

		expect(parsed.positions[ID]).toEqual({ x: 1, y: 2, rotation: 0 });
		expect(parsed.labels[0]).toEqual({
			_id: ID,
			text: "Reception",
			fontSize: FLOOR_LABEL_DEFAULT_FONT_SIZE,
			color: FLOOR_LABEL_DEFAULT_COLOR,
			hasBackground: true,
		});
	});

	it("reads a null template or linked space as none", () => {
		const parsed = MapCommitSchema.parse({
			...empty,
			spaces: [{ _id: ID, space_type_id: OTHER, label: "Lounge", template_id: null }],
			objects: [{ _id: OTHER, template_id: ID, name: "Couch", linked_space_id: null }],
		});

		expect(parsed.spaces[0].template_id).toBeUndefined();
		expect(parsed.objects[0].linked_space_id).toBeUndefined();
	});

	it("keeps a null floor texture apart from a missing one", () => {
		const cleared = MapCommitSchema.parse({ ...empty, trace: { floor_texture_key: null } });
		const missing = MapCommitSchema.parse({ ...empty, trace: {} });

		expect(cleared.trace?.floor_texture_key).toBeNull();
		expect(missing.trace && "floor_texture_key" in missing.trace).toBe(false);
	});

	it.each([
		["a missing list", { ...empty, icons: undefined }],
		["an empty space label", { ...empty, spaces: [{ _id: ID, space_type_id: OTHER, label: "" }] }],
		["zero slots", { ...empty, spaces: [{ _id: ID, space_type_id: OTHER, label: "D", slots: 0 }] }],
		[
			"a fractional capacity",
			{ ...empty, spaces: [{ _id: ID, space_type_id: OTHER, label: "D", capacity: 2.5 }] },
		],
		[
			"an unknown object theme",
			{ ...empty, objects: [{ _id: ID, template_id: OTHER, name: "Couch", theme: "teal" }] },
		],
		[
			"an unknown icon size tier",
			{ ...empty, icons: [{ _id: ID, template_id: OTHER, name: "Lift", size_tier: "huge" }] },
		],
		["an empty label text", { ...empty, labels: [{ _id: ID, text: "" }] }],
		["a position without y", { ...empty, positions: { [ID]: { x: 1 } } }],
		["a zero-width position", { ...empty, positions: { [ID]: { x: 1, y: 1, width: 0 } } }],
		["an orientation off the quarter turns", { ...empty, trace: { orientation: 45 } }],
		[
			"a door of an unknown kind",
			{ ...empty, trace: { doors: [{ door_id: "d", x: 0, y: 0, kind: "gate" }] } },
		],
		[
			"a rect with no height",
			{
				...empty,
				trace: { rects: [{ id: "r", kind: "panel", x: 0, y: 0, width: 10, height: 0 }] },
			},
		],
		[
			"a wall thickness of zero",
			{ ...empty, trace: { wall_thickness: { exterior: 0, interior: 6 } } },
		],
	])("refuses %s", (_name, body) => {
		expect(MapCommitSchema.safeParse(body).success).toBe(false);
	});
});
