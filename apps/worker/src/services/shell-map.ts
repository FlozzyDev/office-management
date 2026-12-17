import type {
	CreatePositionData,
	IconSizeTier,
	MapCommitInput,
	TraceFoundation,
	TraceRect,
	TraceSection,
	TraceStair,
	TraceWallThickness,
} from "@app/core-domain";
import { SECTION_LABEL_NAME_SIZE } from "@app/core-domain";

// A shell map is the map.json a floor is drawn as outside the app. Everything
// in it is world pixels and every position is a centre, which is also how the
// records store them.

type Point = [number, number];

export interface ShellMapItem {
	id: string;
	template: string;
	x: number;
	y: number;
	rotation: number;
	reservable: null | { mode: "single" } | { mode: "multi"; slots: number };
	flip?: boolean;
	size?: Point;
	labels?: string[];
}

export interface ShellMapSection {
	id: string;
	category: "room" | "office" | "aoi";
	name: string;
	capacity: number | null;
	polygon: Point[];
	labelAt?: Point;
	labelScale?: number;
}

export interface ShellMap {
	format: string;
	source?: { image?: string; image_size: Point; scale: number };
	size: Point;
	floorTextureKey?: string | null;
	wallThickness: TraceWallThickness;
	sizes?: Record<string, Point>;
	outline: Point[];
	foundation: TraceFoundation;
	doors: Array<{
		id: string;
		x: number;
		y: number;
		wallType: "exterior" | "interior";
		length: number;
		double: boolean;
	}>;
	windows: Array<{
		id: string;
		x1: number;
		y1: number;
		x2: number;
		y2: number;
		wallType: "exterior" | "interior";
	}>;
	sections: ShellMapSection[];
	fillers: Array<{ id: string; polygon: Point[] }>;
	stairs: Array<Omit<TraceStair, "stair_id"> & { id: string }>;
	counters: Array<{
		id: string;
		kind: TraceRect["kind"];
		x: number;
		y: number;
		width: number;
		height: number;
	}>;
	items: ShellMapItem[];
	icons: Array<{
		id: string;
		template: string;
		name: string;
		x: number;
		y: number;
		rotation: number;
		width: number;
		height: number;
		tier: IconSizeTier;
	}>;
}

/** A library template as the converter needs it, looked up by its library key. */
export interface ShellTemplate {
	id: string;
	kind: "space" | "object" | "icon";
	name: string;
	width: number;
	height: number;
	/** Space pieces only */
	spaceTypeId?: string;
	/** Objects only: whether an item of this template may be reservable */
	reservableOption?: boolean;
}

export interface ShellSpaceType {
	id: string;
	name: string;
}

/** The space types the converter assigns itself. */
export interface ShellSpaceTypes {
	meetingRoom: ShellSpaceType;
	office: ShellSpaceType;
	areaOfInterest: ShellSpaceType;
	/** Type of the space behind a reservable object */
	spot: ShellSpaceType;
}

/** One floor as a map save, with spaces in map order: zones first, then items. */
export type ShellMapRecords = {
	[K in "trace" | "positions" | "spaces" | "objects" | "icons" | "labels"]-?: NonNullable<
		MapCommitInput[K]
	>;
};

export const SHELL_MAP_FORMAT = "shell-map/1.0";

/** Margin the Map Builder keeps around a floor's content when it stores bounds. */
const BOUNDS_PADDING = 48;

const SECTION_SPACE_TYPE: Record<ShellMapSection["category"], keyof ShellSpaceTypes> = {
	room: "meetingRoom",
	office: "office",
	aoi: "areaOfInterest",
};

function coordsToPath(coords: Point[]): string {
	const [first, ...rest] = coords;
	if (!first) return "";
	return `M ${first[0]} ${first[1]} ${rest.map((c) => `L ${c[0]} ${c[1]}`).join(" ")} Z`;
}

/** A closed ring repeats its first point; the records store it open. */
function openRing(points: Point[]): Point[] {
	const first = points[0];
	const last = points[points.length - 1];
	if (!first || !last || points.length < 2) return points;
	return first[0] === last[0] && first[1] === last[1] ? points.slice(0, -1) : points;
}

const isNumber = (value: unknown): value is number =>
	typeof value === "number" && Number.isFinite(value);
const isPoint = (value: unknown) =>
	Array.isArray(value) && value.length === 2 && value.every(isNumber);
const isRecord = (value: unknown): value is Record<string, unknown> =>
	typeof value === "object" && value !== null && !Array.isArray(value);

const LIST_FIELDS = [
	"outline",
	"doors",
	"windows",
	"sections",
	"fillers",
	"stairs",
	"counters",
	"items",
	"icons",
] as const;

/** What is wrong with the file itself, before any template is looked up. */
export function shellMapShapeProblems(map: unknown): string[] {
	if (!isRecord(map)) return ["the file is not a map: expected a JSON object"];
	if (map.format !== SHELL_MAP_FORMAT) {
		return [
			typeof map.format === "string"
				? `format is "${map.format}", expected "${SHELL_MAP_FORMAT}"`
				: `the file has no "format"; expected "${SHELL_MAP_FORMAT}"`,
		];
	}

	const problems: string[] = [];
	if (!isPoint(map.size)) problems.push("size: expected [width, height]");
	const thickness = map.wallThickness;
	if (!isRecord(thickness) || !isNumber(thickness.exterior) || !isNumber(thickness.interior)) {
		problems.push("wallThickness: expected { exterior, interior }");
	}
	const foundation = map.foundation;
	if (
		!isRecord(foundation) ||
		!Array.isArray(foundation.vertices) ||
		!Array.isArray(foundation.edges)
	) {
		problems.push("foundation: expected { vertices, edges }");
	}
	for (const field of LIST_FIELDS) {
		if (!Array.isArray(map[field])) problems.push(`${field}: expected a list`);
	}
	if (problems.length > 0) return problems;

	const placed = [
		...(map.items as unknown[]).map((entry, index) => ({ entry, path: `items.${index}` })),
		...(map.icons as unknown[]).map((entry, index) => ({ entry, path: `icons.${index}` })),
	];
	for (const { entry, path } of placed) {
		if (
			!isRecord(entry) ||
			typeof entry.id !== "string" ||
			typeof entry.template !== "string" ||
			!isNumber(entry.x) ||
			!isNumber(entry.y)
		) {
			problems.push(`${path}: expected id, template, x and y`);
		}
	}
	for (const [index, section] of (map.sections as unknown[]).entries()) {
		if (
			!isRecord(section) ||
			typeof section.name !== "string" ||
			!(typeof section.category === "string" && section.category in SECTION_SPACE_TYPE) ||
			!Array.isArray(section.polygon) ||
			!section.polygon.every(isPoint)
		) {
			problems.push(`sections.${index}: expected name, category (room, office or aoi) and polygon`);
		}
	}
	return problems;
}

/** Every reason a map cannot be imported; empty when it can. */
export function shellMapProblems(
	map: unknown,
	templatesByKey: Map<string, ShellTemplate>,
): string[] {
	const shape = shellMapShapeProblems(map);
	if (shape.length > 0) return shape;
	const { items, icons } = map as ShellMap;
	const problems: string[] = [];
	for (const item of items) {
		const template = templatesByKey.get(item.template);
		if (!template || template.kind === "icon") {
			problems.push(`${item.id}: unknown template "${item.template}"`);
		} else if (item.reservable && template.kind === "object" && !template.reservableOption) {
			problems.push(`${item.id}: template "${item.template}" cannot be reservable`);
		} else if (template.kind === "space" && !template.spaceTypeId) {
			problems.push(`${item.id}: template "${item.template}" has no space type`);
		}
	}
	for (const icon of icons) {
		if (templatesByKey.get(icon.template)?.kind !== "icon") {
			problems.push(`${icon.id}: unknown icon template "${icon.template}"`);
		}
	}
	return problems;
}

/** The box the Map Builder derives for the same content, so a first save stores what is already there. */
function contentBounds(
	foundation: TraceFoundation,
	sections: Array<Pick<TraceSection, "polygon_coordinates">>,
	positions: Record<string, CreatePositionData>,
) {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;
	const include = (x: number, y: number, halfW = 0, halfH = 0) => {
		minX = Math.min(minX, x - halfW);
		minY = Math.min(minY, y - halfH);
		maxX = Math.max(maxX, x + halfW);
		maxY = Math.max(maxY, y + halfH);
	};
	for (const vertex of foundation.vertices) include(vertex.x, vertex.y);
	for (const section of sections) {
		for (const [x, y] of section.polygon_coordinates) include(x, y);
	}
	for (const position of Object.values(positions)) {
		include(position.x, position.y, (position.width ?? 0) / 2, (position.height ?? 0) / 2);
	}
	if (minX > maxX) return null;

	const left = Math.floor(minX - BOUNDS_PADDING);
	const top = Math.floor(minY - BOUNDS_PADDING);
	return {
		x: left,
		y: top,
		width: Math.ceil(maxX + BOUNDS_PADDING) - left,
		height: Math.ceil(maxY + BOUNDS_PADDING) - top,
	};
}

/** Turns a checked shell map into the records of one floor. Pure. */
export function shellMapToRecords(
	map: ShellMap,
	templatesByKey: Map<string, ShellTemplate>,
	spaceTypes: ShellSpaceTypes,
	newId: () => string,
): ShellMapRecords {
	const problems = shellMapProblems(map, templatesByKey);
	if (problems.length > 0) {
		throw new Error(`Shell map cannot be imported:\n${problems.join("\n")}`);
	}

	const spaces: ShellMapRecords["spaces"] = [];
	const objects: ShellMapRecords["objects"] = [];
	const icons: ShellMapRecords["icons"] = [];
	const positions: Record<string, CreatePositionData> = {};

	const sections: ShellMapRecords["trace"]["sections"] = map.sections.map((section) => {
		const type = spaceTypes[SECTION_SPACE_TYPE[section.category]];
		const spaceId = newId();
		spaces.push({
			_id: spaceId,
			space_type_id: type.id,
			label: section.name,
			capacity: section.capacity,
			slots: 1,
			is_reservable: section.category !== "aoi",
			is_active: true,
		});
		return {
			section_id: newId(),
			type: "space-area" as const,
			polygon_coordinates: section.polygon,
			boundary_path: coordsToPath(section.polygon),
			name: section.name,
			linked_space_id: spaceId,
			space_type_name: type.name,
			...(section.capacity != null && { space_capacity: section.capacity }),
			...(section.labelAt && {
				label: {
					x: section.labelAt[0],
					y: section.labelAt[1],
					...(section.labelScale
						? {
								fontSize: Math.round(SECTION_LABEL_NAME_SIZE * section.labelScale),
								sizeOverride: true,
							}
						: { fontSize: 16 }),
					positionOverride: true,
				},
			}),
		};
	});

	for (const filler of map.fillers) {
		sections?.push({
			section_id: newId(),
			type: "wall-filler",
			polygon_coordinates: filler.polygon,
			boundary_path: coordsToPath(filler.polygon),
		});
	}

	for (const item of map.items) {
		const template = templatesByKey.get(item.template) as ShellTemplate;
		const [width, height] = item.size ??
			map.sizes?.[item.template] ?? [template.width, template.height];
		const position: CreatePositionData = {
			x: item.x,
			y: item.y,
			rotation: item.rotation,
			width,
			height,
			...(item.flip && { flip: true }),
		};
		const slots = item.reservable?.mode === "multi" ? item.reservable.slots : 1;

		if (template.kind === "space") {
			const spaceId = newId();
			spaces.push({
				_id: spaceId,
				space_type_id: template.spaceTypeId as string,
				label: item.labels?.[0] ?? template.name,
				capacity: null,
				slots,
				is_reservable: item.reservable !== null,
				is_active: true,
				template_id: template.id,
			});
			positions[spaceId] = position;
			continue;
		}

		const objectId = newId();
		let linkedSpaceId: string | undefined;
		if (item.reservable) {
			linkedSpaceId = newId();
			spaces.push({
				_id: linkedSpaceId,
				space_type_id: spaceTypes.spot.id,
				label: item.labels?.[0] ?? template.name,
				capacity: null,
				slots,
				is_reservable: true,
				is_active: true,
			});
		}
		objects.push({
			_id: objectId,
			template_id: template.id,
			name: template.name,
			...(linkedSpaceId && { linked_space_id: linkedSpaceId }),
		});
		positions[objectId] = position;
	}

	for (const icon of map.icons) {
		const template = templatesByKey.get(icon.template) as ShellTemplate;
		const iconId = newId();
		icons.push({
			_id: iconId,
			template_id: template.id,
			name: icon.name,
			show_label: true,
			size_tier: icon.tier,
		});
		positions[iconId] = {
			x: icon.x,
			y: icon.y,
			rotation: icon.rotation,
			width: icon.width,
			height: icon.height,
		};
	}

	return {
		trace: {
			foundation: map.foundation,
			wall_thickness: map.wallThickness,
			floor_polygon: openRing(map.outline),
			bounds: contentBounds(map.foundation, sections ?? [], positions) ?? {
				x: 0,
				y: 0,
				width: map.size[0],
				height: map.size[1],
			},
			floor_texture_key: map.floorTextureKey ?? null,
			sections,
			doors: map.doors.map((door) => ({
				door_id: newId(),
				x: door.x,
				y: door.y,
				wall_type: door.wallType,
				length: door.length,
				double: door.double,
				kind: "door" as const,
			})),
			windows: map.windows.map((w) => ({
				window_id: newId(),
				x1: w.x1,
				y1: w.y1,
				x2: w.x2,
				y2: w.y2,
				wall_type: w.wallType,
			})),
			stairs: map.stairs.map(({ id: _id, ...stair }) => ({ stair_id: newId(), ...stair })),
			rects: map.counters.map((c) => ({
				id: newId(),
				kind: c.kind,
				x: c.x,
				y: c.y,
				width: c.width,
				height: c.height,
				rotation: 0,
			})),
		},
		spaces,
		objects,
		icons,
		labels: [],
		positions,
	};
}
