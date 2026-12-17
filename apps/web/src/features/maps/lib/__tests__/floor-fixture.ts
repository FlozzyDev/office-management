import type { FloorMap, SpaceType } from "@/lib/api";

const id = (n: number) => n.toString(16).padStart(24, "0");

export const FLOOR_ID = id(1);
export const DESK_TYPE = id(10);
export const ROOM_TYPE = id(11);
export const DESK_TEMPLATE = id(20);
export const ICON_TEMPLATE = id(21);
export const OBJECT_TEMPLATE = id(22);
export const DESK_1 = id(101);
export const DESK_2 = id(102);
export const ROOM_SPACE = id(103);
export const OBJECT_1 = id(201);
export const ICON_1 = id(301);
export const LABEL_1 = id(401);

export const spaceTypes = [
	{
		_id: DESK_TYPE,
		name: "Desk",
		prefix: "D",
		category: "desk",
		is_reservable_default: true,
		is_single_capacity: true,
	},
	{
		_id: ROOM_TYPE,
		name: "Meeting Room",
		prefix: "MR",
		category: "room",
		is_reservable_default: true,
		is_single_capacity: false,
	},
] as unknown as SpaceType[];

const space = (_id: string, label: string, typeId: string, templateId: string | null) => ({
	_id,
	place_id: FLOOR_ID,
	space_type_id: typeId,
	orderKey: "a0",
	label,
	groupId: null,
	capacity: templateId ? 1 : 6,
	slots: 1,
	amenity_ids: [],
	is_reservable: true,
	assignments: [],
	is_active: true,
	template_id: templateId,
	updated_at: "2026-01-01T00:00:00.000Z",
});

/** A stored floor with one of everything the builder edits. */
export function makeFloor(): FloorMap {
	return {
		floor_id: FLOOR_ID,
		trace: {
			_id: id(2),
			place_id: FLOOR_ID,
			background_image_url: "https://example.test/plan.png",
			background_image_transform: { x: 10, y: 20, scale: 1.5 },
			background_image_visible: false,
			foundation: {
				vertices: [
					{ id: "a", x: 0, y: 0 },
					{ id: "b", x: 400, y: 0 },
					{ id: "c", x: 400, y: 300 },
					{ id: "d", x: 0, y: 300 },
				],
				edges: [
					{ id: "ab", from: "a", to: "b", type: "exterior" },
					{ id: "bc", from: "b", to: "c", type: "exterior" },
					{ id: "cd", from: "c", to: "d", type: "exterior" },
					{ id: "da", from: "d", to: "a", type: "exterior" },
				],
				strokeColor: "#cfc2ab",
			},
			wall_thickness: { exterior: 12, interior: 6 },
			floor_polygon: [
				[0, 0],
				[400, 0],
				[400, 300],
				[0, 300],
			],
			sections: [
				{
					section_id: "room1",
					type: "space-area",
					polygon_coordinates: [
						[0, 0],
						[200, 0],
						[200, 150],
						[0, 150],
					],
					boundary_path: "M 0 0 L 200 0 L 200 150 L 0 150 Z",
					linked_space_id: ROOM_SPACE,
					label: { x: 100, y: 75, fontSize: 16 },
				},
				{
					section_id: "fill1",
					type: "wall-filler",
					polygon_coordinates: [
						[300, 0],
						[400, 0],
						[400, 50],
					],
					boundary_path: "M 300 0 L 400 0 L 400 50 Z",
				},
			],
			doors: [{ door_id: "door1", x: 200, y: 0, wall_type: "exterior" }],
			door_color: "#112233",
			windows: [{ window_id: "win1", x1: 400, y1: 100, x2: 400, y2: 200, wall_type: "exterior" }],
			stairs: [],
			rects: [],
			bounds: { x: -20, y: -20, width: 440, height: 340 },
			floor_texture_key: "planks.oak",
			floor_visible: true,
			orientation: 90,
		} as unknown as FloorMap["trace"],
		positions: {
			[DESK_1]: { x: 50, y: 200, rotation: 0 },
			[DESK_2]: { x: 120, y: 200, rotation: 90, labelOffset: { dx: 2, dy: 3 } },
			[OBJECT_1]: { x: 300, y: 200, rotation: 0, width: 60, height: 40 },
			[ICON_1]: { x: 350, y: 250, width: 24, height: 24 },
			[LABEL_1]: { x: 200, y: 280 },
		},
		spaces: [
			space(DESK_1, "D-001", DESK_TYPE, DESK_TEMPLATE),
			space(DESK_2, "D-007", DESK_TYPE, DESK_TEMPLATE),
			space(ROOM_SPACE, "Boardroom", ROOM_TYPE, null),
		] as unknown as FloorMap["spaces"],
		objects: [
			{
				_id: OBJECT_1,
				floor_id: FLOOR_ID,
				template_id: OBJECT_TEMPLATE,
				name: "Couch",
				theme: "oak",
			},
		] as unknown as FloorMap["objects"],
		icons: [{ _id: ICON_1, floor_id: FLOOR_ID, template_id: ICON_TEMPLATE, name: "Exit" }],
		labels: [
			{ _id: LABEL_1, floor_id: FLOOR_ID, text: "North wing", fontSize: 16, hasBackground: true },
		],
	};
}
