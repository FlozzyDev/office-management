import type { MapCommitInput } from "../../entities/map-commit";

export const ID = "507f1f77bcf86cd799439011";
export const OTHER = "507f1f77bcf86cd799439012";

/** A commit that sets every field the builder owns. */
export const FULL_MAP_COMMIT: MapCommitInput = {
	trace: {
		foundation: {
			vertices: [
				{ id: "v1", x: 0, y: 0 },
				{ id: "v2", x: 400, y: 0, cornerRadius: 12 },
			],
			edges: [{ id: "e1", from: "v1", to: "v2", type: "exterior" }],
			strokeColor: "#CFC2AB",
		},
		wall_thickness: { exterior: 10, interior: 6 },
		floor_polygon: [
			[0, 0],
			[400, 0],
			[400, 300],
		],
		floor_texture_key: "porcelain.cream",
		floor_visible: true,
		sections: [
			{
				section_id: "section_1",
				type: "space-area",
				polygon_coordinates: [
					[0, 0],
					[100, 0],
					[100, 100],
				],
				rings: [
					[
						[0, 0],
						[100, 0],
						[100, 100],
					],
				],
				boundary_path: "M 0 0 L 100 0 L 100 100 Z",
				linked_space_id: ID,
				name: "Board Room",
				description: "Seats twelve",
				label: {
					x: 50,
					y: 50,
					fontSize: 18,
					sizeOverride: true,
					rotation: 90,
					positionOverride: true,
					hasBackground: true,
					backgroundColor: "#F5F0E4",
				},
				space_type_name: "Meeting Room",
				space_capacity: 12,
			},
		],
		doors: [
			{
				door_id: "door_1",
				x: 10,
				y: 0,
				wall_type: "exterior",
				length: 72,
				double: true,
				kind: "opening",
			},
		],
		door_color: "#D99A2B",
		windows: [{ window_id: "window_1", x1: 0, y1: 0, x2: 60, y2: 0, wall_type: "exterior" }],
		stairs: [
			{
				stair_id: "stair_1",
				kind: "switchback",
				up: "n",
				x: 200,
				y: 200,
				width: 80,
				height: 120,
				start: "left",
			},
			{
				stair_id: "stair_2",
				kind: "spiral",
				up: "cw",
				centre: [300, 300],
				r: [10, 40],
				angles: [0, 270],
			},
		],
		rects: [{ id: "rect_1", kind: "counter", x: 50, y: 60, width: 120, height: 30, rotation: 45 }],
		background_image_transform: { x: 5, y: 6, scale: 0.5 },
		background_image_visible: false,
		bounds: { x: 0, y: 0, width: 400, height: 300 },
		orientation: 90,
	},
	positions: {
		[ID]: {
			x: 10,
			y: 20,
			rotation: 90,
			width: 80,
			height: 56,
			flip: true,
			labelOffset: { dx: 4, dy: -8 },
			labelHasBackground: true,
			labelBackgroundColor: "#F5F0E4",
			labelFontSize: 12,
			labelMaxWidth: 90,
		},
	},
	spaces: [
		{
			_id: ID,
			space_type_id: OTHER,
			label: "D-001",
			label_lines: ["D", "001"],
			template_id: OTHER,
			capacity: 4,
			slots: 3,
			is_reservable: false,
			is_active: false,
		},
	],
	objects: [
		{
			_id: ID,
			template_id: OTHER,
			name: "Couch",
			description: "By the window",
			theme: "oak",
			linked_space_id: ID,
		},
	],
	icons: [
		{
			_id: ID,
			template_id: OTHER,
			name: "Restroom",
			description: "North side",
			show_label: false,
			color: "#8A8578",
			size_tier: "room",
		},
	],
	labels: [
		{
			_id: ID,
			text: "Sales Wing",
			fontSize: 20,
			color: "#111111",
			hasBackground: false,
			backgroundColor: "#F5F0E4",
			maxWidth: 140,
		},
	],
};
