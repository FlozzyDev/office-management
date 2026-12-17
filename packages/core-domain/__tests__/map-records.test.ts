import { describe, expect, it } from "vitest";
import { FloorIconSchema } from "../entities/floor-icon";
import { FloorObjectSchema } from "../entities/floor-object";
import { IconTemplateSchema } from "../entities/icon-template";
import { PositionDataSchema } from "../entities/layout";
import { OBJECT_TEMPLATE_SVG_MAX_LENGTH, ObjectTemplateSchema } from "../entities/object-template";
import { CreateSpaceSchema, SpaceSchema } from "../entities/space";
import { SpaceVisualObjectSchema, TEMPLATE_SVG_MAX_LENGTH } from "../entities/space-visual-object";
import {
	CreateTraceSchema,
	TraceDoorSchema,
	TraceRectSchema,
	TraceStairSchema,
} from "../entities/trace";

const ID = "507f1f77bcf86cd799439011";

const spaceVisual = {
	_id: ID,
	key: "desk/wide",
	name: "Wide Desk",
	family: "desk",
	family_name: "Desk",
	variant: "wide",
	category: "Desk",
	order: 10,
	space_type_id: ID,
	svg_data: "<svg></svg>",
	width: 80,
	height: 56,
	seat_anchor: { x: 0, y: -28 },
	reservable_option: true,
	created_at: new Date(),
	updated_at: new Date(),
};

const objectTemplate = {
	_id: ID,
	key: "couch/small",
	name: "Small Couch",
	type: "couch",
	variant: "small",
	order: 10,
	category: "Seating",
	svg_data: "<svg></svg>",
	width: 96,
	height: 48,
};

const space = {
	_id: ID,
	place_id: ID,
	space_type_id: ID,
	orderKey: "a0",
	label: "D-001",
	capacity: null,
	created_at: new Date(),
	updated_at: new Date(),
};

describe("template schemas", () => {
	it("a space visual needs a key, a category and a seat anchor", () => {
		expect(SpaceVisualObjectSchema.parse(spaceVisual).key).toBe("desk/wide");
		for (const field of ["key", "category", "seat_anchor", "order", "family"] as const) {
			const { [field]: _omitted, ...rest } = spaceVisual;
			expect(SpaceVisualObjectSchema.safeParse(rest).success, field).toBe(false);
		}
	});

	it("a space visual takes any whole pixel size", () => {
		expect(SpaceVisualObjectSchema.parse({ ...spaceVisual, width: 76, height: 53 }).width).toBe(76);
	});

	it("a space visual rejects an unknown category and drops unknown fields", () => {
		expect(SpaceVisualObjectSchema.safeParse({ ...spaceVisual, category: "Booth" }).success).toBe(
			false,
		);
		const parsed = SpaceVisualObjectSchema.parse({ ...spaceVisual, cells: 5 });
		expect(parsed).not.toHaveProperty("cells");
	});

	it("an object template carries key, order, themeable, reservable_option and seat_anchor", () => {
		const parsed = ObjectTemplateSchema.parse({
			...objectTemplate,
			themeable: false,
			reservable_option: true,
			seat_anchor: { x: 4, y: 0 },
		});
		expect(parsed.key).toBe("couch/small");
		expect(parsed.order).toBe(10);
		expect(parsed.themeable).toBe(false);
		expect(parsed.reservable_option).toBe(true);
		expect(parsed.seat_anchor).toEqual({ x: 4, y: 0 });
		const { key: _key, ...withoutKey } = objectTemplate;
		expect(ObjectTemplateSchema.safeParse(withoutKey).success).toBe(false);
	});

	it("an icon template carries key and order", () => {
		const parsed = IconTemplateSchema.parse({
			_id: ID,
			key: "icon/restroom",
			name: "Restroom",
			category: "Restrooms",
			order: 13,
			width: 64,
			height: 64,
		});
		expect(parsed.key).toBe("icon/restroom");
		expect(parsed.order).toBe(13);
	});

	it("svg_data is capped", () => {
		const big = (n: number) => `<svg>${"a".repeat(n)}</svg>`;
		expect(
			SpaceVisualObjectSchema.safeParse({ ...spaceVisual, svg_data: big(TEMPLATE_SVG_MAX_LENGTH) })
				.success,
		).toBe(false);
		expect(
			ObjectTemplateSchema.safeParse({
				...objectTemplate,
				svg_data: big(OBJECT_TEMPLATE_SVG_MAX_LENGTH),
			}).success,
		).toBe(false);
		expect(
			ObjectTemplateSchema.safeParse({ ...objectTemplate, svg_data: big(TEMPLATE_SVG_MAX_LENGTH) })
				.success,
		).toBe(true);
	});
});

describe("trace schema", () => {
	it("a door carries length, double and kind", () => {
		const door = TraceDoorSchema.parse({
			door_id: "d1",
			x: 10,
			y: 20,
			wall_type: "interior",
			length: 60,
			double: true,
			kind: "opening",
		});
		expect(door).toMatchObject({ length: 60, double: true, kind: "opening" });
		expect(TraceDoorSchema.safeParse({ door_id: "d1", x: 0, y: 0, kind: "gate" }).success).toBe(
			false,
		);
	});

	it("a stair is a rectangle or an arc", () => {
		expect(
			TraceStairSchema.parse({
				stair_id: "s1",
				kind: "switchback",
				up: "n",
				x: 100,
				y: 100,
				width: 80,
				height: 120,
				start: "left",
			}).start,
		).toBe("left");
		expect(
			TraceStairSchema.parse({
				stair_id: "s2",
				kind: "spiral",
				up: "cw",
				centre: [50, 50],
				r: [10, 40],
				angles: [0, 270],
			}).r,
		).toEqual([10, 40]);
		expect(TraceStairSchema.safeParse({ stair_id: "s3", kind: "ladder", up: "n" }).success).toBe(
			false,
		);
	});

	it("a rect has a kind and defaults to no rotation", () => {
		const rect = TraceRectSchema.parse({
			id: "r1",
			kind: "cabinet",
			x: 5,
			y: 5,
			width: 65,
			height: 43,
		});
		expect(rect.rotation).toBe(0);
		expect(TraceRectSchema.safeParse({ ...rect, kind: "shelf" }).success).toBe(false);
	});

	it("a trace carries wall thickness, stairs and rects", () => {
		const trace = CreateTraceSchema.parse({
			place_id: ID,
			wall_thickness: { exterior: 22, interior: 10 },
			stairs: [{ stair_id: "s1", kind: "straight", up: "e", x: 0, y: 0, width: 40, height: 90 }],
			rects: [{ id: "r1", kind: "counter", x: 0, y: 0, width: 10, height: 10 }],
		});
		expect(trace.wall_thickness).toEqual({ exterior: 22, interior: 10 });
		expect(trace.stairs).toHaveLength(1);
		expect(trace.rects?.[0].kind).toBe("counter");
		expect(
			CreateTraceSchema.safeParse({ place_id: ID, wall_thickness: { exterior: 22 } }).success,
		).toBe(false);
	});
});

describe("placed records", () => {
	it("a layout position carries flip and drops unknown fields", () => {
		const parsed = PositionDataSchema.parse({
			x: 485,
			y: 560,
			width: 76,
			height: 53,
			flip: true,
			cells: 5,
		});
		expect(parsed.flip).toBe(true);
		expect(parsed.width).toBe(76);
		expect(parsed).not.toHaveProperty("cells");
	});

	it("a space has one slot unless told otherwise, and names its template", () => {
		expect(SpaceSchema.parse(space).slots).toBe(1);
		const multi = SpaceSchema.parse({ ...space, slots: 4, template_id: ID });
		expect(multi.slots).toBe(4);
		expect(multi.template_id).toBe(ID);
		expect(SpaceSchema.safeParse({ ...space, slots: 0 }).success).toBe(false);
	});

	it("a space no longer stores a position", () => {
		const parsed = SpaceSchema.parse({ ...space, position: { x: 1, y: 2, templateId: ID } });
		expect(parsed).not.toHaveProperty("position");
		expect(CreateSpaceSchema.shape).not.toHaveProperty("position");
	});

	it("a floor object can link to a space", () => {
		const parsed = FloorObjectSchema.parse({
			_id: ID,
			floor_id: ID,
			template_id: ID,
			name: "Meeting Pod",
			linked_space_id: ID,
		});
		expect(parsed.linked_space_id).toBe(ID);
	});

	it("a floor icon has a size tier", () => {
		const icon = { _id: ID, floor_id: ID, template_id: ID, name: "Restroom" };
		expect(FloorIconSchema.parse({ ...icon, size_tier: "room" }).size_tier).toBe("room");
		expect(FloorIconSchema.safeParse({ ...icon, size_tier: "huge" }).success).toBe(false);
	});
});
