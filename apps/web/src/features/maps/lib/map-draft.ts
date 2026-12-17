/**
 * The Map Builder's draft: one plain object holding everything the builder
 * edits on a floor, and the pure operations that change it.
 *
 * Every operation returns a new draft that shares the slices it did not
 * touch, so a history of drafts costs one pointer per untouched slice.
 */

import type {
	FloorIcon,
	FloorLabel,
	FloorMap,
	FloorObject,
	FloorObjectTheme,
	LayoutPosition,
	Space,
	SpaceType,
	TraceBounds,
} from "@/lib/api";
import type { TraceRect, TraceStair, TraceWallThickness } from "@/lib/api/places";
import {
	DEFAULT_DOOR_COLOR,
	calculateCentroidFromVertices,
	clampToRange,
	getSectionFillColor,
	snapToNearestWall,
	traceSectionToEditable,
	zoneTitleLines,
	zoneTitleName,
} from "@app/map-core";
import type {
	DoorInstance,
	EditableSection,
	FoundationEdge,
	FoundationNode,
	Range,
	SectionLabel,
	WindowInstance,
} from "@app/map-core";

/** What a label fitted to its zone stores as `fontSize`; it is not read. */
const AUTO_LABEL_FONT_SIZE = 16;

export type MapOrientation = 0 | 90 | 180 | 270;

export interface PictureTransform {
	x: number;
	y: number;
	scale: number;
}

export interface MapDraft {
	foundation: FoundationNode | null;
	floorPolygon: [number, number][] | null;
	floorTextureKey: string | null;
	floorVisible: boolean;
	orientation: MapOrientation;
	/** Null until the picture is scaled or moved. The picture file itself is not draft state. */
	pictureTransform: PictureTransform | null;
	pictureVisible: boolean;
	doors: Map<string, DoorInstance>;
	doorColor: string;
	windows: Map<string, WindowInstance>;
	/** Areas (`space-area`) and fillers (`wall-filler`) */
	sections: Map<string, EditableSection>;
	stairs: TraceStair[];
	rects: TraceRect[];
	wallThickness: TraceWallThickness | undefined;
	bounds: TraceBounds | null;
	/** Every space of the floor, placed or not */
	spaces: Space[];
	objects: FloorObject[];
	icons: FloorIcon[];
	labels: FloorLabel[];
	positions: Record<string, LayoutPosition>;
}

export type RecordKind = "space" | "object" | "icon" | "label";

// ── Ids and labels ────────────────────────────────────────────────────

/** A final record id made in the browser: 24 lowercase hex characters. */
export function newRecordId(): string {
	const bytes = new Uint8Array(12);
	crypto.getRandomValues(bytes);
	let id = "";
	for (const byte of bytes) id += byte.toString(16).padStart(2, "0");
	return id;
}

/** `D-014`: the prefix and the next number after the highest one on the floor. */
export function nextSpaceLabel(spaces: Pick<Space, "label">[], prefix: string): string {
	const head = `${prefix}-`;
	let highest = 0;
	for (const space of spaces) {
		if (!space.label?.startsWith(head)) continue;
		const rest = space.label.slice(head.length);
		if (!/^\d+$/.test(rest)) continue;
		highest = Math.max(highest, Number.parseInt(rest, 10));
	}
	return `${head}${String(highest + 1).padStart(3, "0")}`;
}

// ── Walls ─────────────────────────────────────────────────────────────

const HEAL_THRESHOLD = 1.5;

/** Merge vertices that sit on top of each other but share no wall. */
export function healFoundation(node: FoundationNode): FoundationNode {
	const vertices = node.vertices;
	let edges = node.edges;
	const mergedAway = new Set<string>();

	for (let i = 0; i < vertices.length; i++) {
		const a = vertices[i];
		if (mergedAway.has(a.id)) continue;
		for (let j = i + 1; j < vertices.length; j++) {
			const b = vertices[j];
			if (mergedAway.has(b.id)) continue;
			if (Math.hypot(a.x - b.x, a.y - b.y) >= HEAL_THRESHOLD) continue;

			mergedAway.add(b.id);
			const seen = new Set<string>();
			edges = edges
				.map((edge) => {
					const from = edge.from === b.id ? a.id : edge.from;
					const to = edge.to === b.id ? a.id : edge.to;
					if (from === to) return null;
					return from === edge.from && to === edge.to ? edge : { ...edge, from, to };
				})
				.filter((edge): edge is FoundationEdge => {
					if (!edge) return false;
					if (seen.has(`${edge.from}:${edge.to}`) || seen.has(`${edge.to}:${edge.from}`))
						return false;
					seen.add(`${edge.from}:${edge.to}`);
					return true;
				});
		}
	}

	if (mergedAway.size === 0) return node;
	return { ...node, vertices: vertices.filter((v) => !mergedAway.has(v.id)), edges };
}

/** Drop vertices no wall uses. Returns the same node when there are none. */
export function pruneOrphanVertices(node: FoundationNode): FoundationNode {
	const referenced = new Set<string>();
	for (const edge of node.edges) {
		referenced.add(edge.from);
		referenced.add(edge.to);
	}
	const kept = node.vertices.filter((v) => referenced.has(v.id));
	return kept.length === node.vertices.length ? node : { ...node, vertices: kept };
}

// ── Load ──────────────────────────────────────────────────────────────

const WALL_SNAP_REACH = 30;

/** Build the draft from the stored floor. */
export function floorMapToDraft(floor: FloorMap, spaceTypes: SpaceType[]): MapDraft {
	const trace = floor.trace;

	let foundation: FoundationNode | null = null;
	if (trace?.foundation) {
		foundation = healFoundation({
			type: "foundation",
			id: "foundation",
			vertices: trace.foundation.vertices,
			edges: trace.foundation.edges.map((edge) => ({
				...edge,
				type: edge.type === "interior" ? "interior" : "exterior",
			})),
			strokeColor: trace.foundation.strokeColor,
		});
	}

	const wallTypeAt = (x: number, y: number): "exterior" | "interior" =>
		(foundation && snapToNearestWall({ x, y }, foundation, WALL_SNAP_REACH)?.edgeType) ||
		"exterior";

	const doors = new Map<string, DoorInstance>();
	for (const door of trace?.doors ?? []) {
		doors.set(door.door_id, {
			id: door.door_id,
			x: door.x,
			y: door.y,
			wallType: door.wall_type ?? wallTypeAt(door.x, door.y),
			length: door.length,
			double: door.double,
			kind: door.kind,
		});
	}

	const windows = new Map<string, WindowInstance>();
	for (const w of trace?.windows ?? []) {
		windows.set(w.window_id, {
			id: w.window_id,
			x1: w.x1,
			y1: w.y1,
			x2: w.x2,
			y2: w.y2,
			wallType: w.wall_type ?? wallTypeAt((w.x1 + w.x2) / 2, (w.y1 + w.y2) / 2),
		});
	}

	const spaceInfos = floor.spaces.map((space) => {
		const spaceType = spaceTypes.find((t) => t._id === space.space_type_id);
		return {
			_id: space._id,
			label: space.label,
			labelLines: space.label_lines?.length ? space.label_lines : undefined,
			capacity: space.capacity ?? undefined,
			spaceTypeName: spaceType?.name,
			spaceTypeCategory: spaceType?.category,
		};
	});
	const sections = new Map<string, EditableSection>();
	for (const section of trace?.sections ?? []) {
		const editable = traceSectionToEditable(section, spaceInfos);
		sections.set(editable.id, editable);
	}

	return {
		foundation,
		floorPolygon: trace?.floor_polygon?.length ? trace.floor_polygon : null,
		floorTextureKey: trace?.floor_texture_key ?? (foundation ? null : NEW_FLOOR_TEXTURE_KEY),
		floorVisible: trace?.floor_visible ?? true,
		orientation: trace?.orientation ?? 0,
		pictureTransform: trace?.background_image_transform ?? null,
		pictureVisible: trace?.background_image_visible ?? true,
		doors,
		doorColor: trace?.door_color ?? DEFAULT_DOOR_COLOR,
		windows,
		sections,
		stairs: trace?.stairs ?? [],
		rects: trace?.rects ?? [],
		wallThickness: trace?.wall_thickness,
		bounds: trace?.bounds ?? null,
		spaces: floor.spaces,
		objects: floor.objects,
		icons: floor.icons,
		labels: floor.labels,
		positions: floor.positions,
	};
}

// ── Records ───────────────────────────────────────────────────────────

function withPosition(
	positions: Record<string, LayoutPosition>,
	id: string,
	position: LayoutPosition | undefined,
): Record<string, LayoutPosition> {
	return position ? { ...positions, [id]: position } : positions;
}

/** The floor texture of a floor that has no walls yet. */
export const NEW_FLOOR_TEXTURE_KEY = "porcelain.cream";

export interface NewSpaceInput {
	id: string;
	floorId: string;
	spaceType: Pick<
		SpaceType,
		"_id" | "prefix" | "category" | "is_reservable_default" | "is_single_capacity"
	>;
	templateId?: string;
	position?: LayoutPosition;
}

/** A new space, labelled with the type's next free number on the floor. */
export function addSpace(draft: MapDraft, input: NewSpaceInput): MapDraft {
	const { spaceType } = input;
	const isArea = !input.templateId;
	const isReservable = spaceType.category === "aoi" ? false : spaceType.is_reservable_default;
	let capacity: number | null = 1;
	if (isArea) capacity = isReservable ? (spaceType.is_single_capacity ? 1 : 2) : null;

	const space: Space = {
		_id: input.id,
		place_id: input.floorId,
		space_type_id: spaceType._id,
		orderKey: "",
		label: nextSpaceLabel(draft.spaces, spaceType.prefix),
		groupId: null,
		capacity,
		slots: 1,
		amenity_ids: [],
		is_reservable: isArea ? isReservable : true,
		assignments: [],
		is_active: true,
		template_id: input.templateId ?? null,
	};
	return {
		...draft,
		spaces: [...draft.spaces, space],
		positions: withPosition(draft.positions, input.id, input.position),
	};
}

export interface NewObjectInput {
	id: string;
	floorId: string;
	templateId: string;
	name: string;
	theme?: FloorObjectTheme;
	position: LayoutPosition;
}

export function addObject(draft: MapDraft, input: NewObjectInput): MapDraft {
	const object: FloorObject = {
		_id: input.id,
		floor_id: input.floorId,
		template_id: input.templateId,
		name: input.name,
		...(input.theme && input.theme !== "grey" ? { theme: input.theme } : {}),
	};
	return {
		...draft,
		objects: [...draft.objects, object],
		positions: withPosition(draft.positions, input.id, input.position),
	};
}

export interface NewIconInput {
	id: string;
	floorId: string;
	templateId: string;
	name: string;
	color?: string;
	position: LayoutPosition;
}

export function addIcon(draft: MapDraft, input: NewIconInput): MapDraft {
	const icon: FloorIcon = {
		_id: input.id,
		floor_id: input.floorId,
		template_id: input.templateId,
		name: input.name,
		...(input.color ? { color: input.color } : {}),
	};
	return {
		...draft,
		icons: [...draft.icons, icon],
		positions: withPosition(draft.positions, input.id, input.position),
	};
}

export interface NewLabelInput {
	id: string;
	floorId: string;
	text: string;
	fontSize?: number;
	color?: string;
	hasBackground?: boolean;
	position: { x: number; y: number };
}

export function addLabel(draft: MapDraft, input: NewLabelInput): MapDraft {
	const label: FloorLabel = {
		_id: input.id,
		floor_id: input.floorId,
		text: input.text,
		...(input.fontSize !== undefined ? { fontSize: input.fontSize } : {}),
		...(input.color !== undefined ? { color: input.color } : {}),
		hasBackground: input.hasBackground ?? true,
	};
	return {
		...draft,
		labels: [...draft.labels, label],
		positions: withPosition(draft.positions, input.id, input.position),
	};
}

function replaceById<T extends { _id: string }>(list: T[], id: string, updates: Partial<T>): T[] {
	let changed = false;
	const next = list.map((item) => {
		if (item._id !== id) return item;
		changed = true;
		return { ...item, ...updates };
	});
	return changed ? next : list;
}

export type SpaceUpdates = Partial<
	Pick<
		Space,
		| "label"
		| "label_lines"
		| "capacity"
		| "space_type_id"
		| "template_id"
		| "slots"
		| "is_reservable"
		| "is_active"
	>
>;

/** Change a space's map-owned fields. An area drawn for it follows the label and capacity. */
export function updateSpace(draft: MapDraft, id: string, updates: SpaceUpdates): MapDraft {
	const spaces = replaceById<Space>(draft.spaces, id, updates);
	if (spaces === draft.spaces) return draft;

	let sections = draft.sections;
	if (updates.label !== undefined || updates.capacity !== undefined || "label_lines" in updates) {
		for (const [sectionId, section] of draft.sections) {
			if (section.spaceId !== id) continue;
			if (sections === draft.sections) sections = new Map(draft.sections);
			sections.set(sectionId, {
				...section,
				spaceLabel: updates.label ?? section.spaceLabel,
				spaceLabelLines: "label_lines" in updates ? updates.label_lines : section.spaceLabelLines,
				spaceCapacity:
					updates.capacity !== undefined ? (updates.capacity ?? undefined) : section.spaceCapacity,
			});
		}
	}
	return { ...draft, spaces, sections };
}

/**
 * Set the title of a room, office or area of interest from text typed over
 * one to three lines. The space's `label` is the title on one line (what
 * lists, bookings and search show); `label_lines` holds the lines the map
 * draws and is kept only when there is more than one. Empty text changes nothing.
 */
export function setZoneTitle(draft: MapDraft, spaceId: string, text: string): MapDraft {
	const lines = zoneTitleLines(text);
	if (lines.length === 0) return draft;
	const space = draft.spaces.find((s) => s._id === spaceId);
	if (!space) return draft;
	const label = zoneTitleName(lines);
	const label_lines = lines.length > 1 ? lines : undefined;
	const sameLines =
		(space.label_lines?.length ?? 0) > 1
			? !!label_lines && space.label_lines?.join("\n") === label_lines.join("\n")
			: !label_lines;
	if (space.label === label && sameLines) return draft;
	return updateSpace(draft, spaceId, { label, label_lines });
}

/**
 * Give a zone's label a name size in pixels, held inside the limits, or
 * hand it back to the fit-to-zone layout with `null`.
 */
export function setZoneTitleSize(
	draft: MapDraft,
	sectionId: string,
	size: number | null,
	limits: Range,
): MapDraft {
	const section = draft.sections.get(sectionId);
	if (!section) return draft;
	const current = section.label ?? {
		x: section.centroid?.[0] ?? 0,
		y: section.centroid?.[1] ?? 0,
		fontSize: AUTO_LABEL_FONT_SIZE,
	};
	let label: SectionLabel;
	if (size === null) {
		if (!current.sizeOverride) return draft;
		const { sizeOverride: _sizeOverride, ...rest } = current;
		label = { ...rest, fontSize: AUTO_LABEL_FONT_SIZE };
	} else {
		const fontSize = clampToRange(size, limits);
		if (current.sizeOverride && current.fontSize === fontSize) return draft;
		label = { ...current, fontSize, sizeOverride: true };
	}
	const sections = new Map(draft.sections);
	sections.set(sectionId, { ...section, label });
	return { ...draft, sections };
}

/** Change an object's fields. The space that makes it bookable follows its name. */
export function updateObject(
	draft: MapDraft,
	id: string,
	updates: Partial<Pick<FloorObject, "name" | "description" | "theme" | "template_id">>,
): MapDraft {
	const objects = replaceById<FloorObject>(draft.objects, id, updates);
	if (objects === draft.objects) return draft;
	const linkedSpaceId = objects.find((o) => o._id === id)?.linked_space_id;
	const spaces =
		linkedSpaceId && updates.name !== undefined
			? replaceById<Space>(draft.spaces, linkedSpaceId, { label: updates.name })
			: draft.spaces;
	return { ...draft, objects, spaces };
}

export interface BookableObjectInput {
	/** Id of the space to create */
	spaceId: string;
	spaceType: Pick<SpaceType, "_id">;
}

/**
 * Make a placed object bookable: a space named after it, linked from the
 * object. The space has no piece or position of its own; its node is drawn
 * on the object.
 */
export function makeObjectBookable(
	draft: MapDraft,
	objectId: string,
	input: BookableObjectInput,
): MapDraft {
	const object = draft.objects.find((o) => o._id === objectId);
	if (!object || object.linked_space_id) return draft;
	const space: Space = {
		_id: input.spaceId,
		place_id: object.floor_id,
		space_type_id: input.spaceType._id,
		orderKey: "",
		label: object.name,
		groupId: null,
		capacity: 1,
		slots: 1,
		amenity_ids: [],
		is_reservable: true,
		assignments: [],
		is_active: true,
		template_id: null,
	};
	return {
		...draft,
		spaces: [...draft.spaces, space],
		objects: replaceById<FloorObject>(draft.objects, objectId, { linked_space_id: input.spaceId }),
	};
}

/** Stop an object being bookable: its linked space is removed. */
export function removeObjectBooking(draft: MapDraft, objectId: string): MapDraft {
	const linkedSpaceId = draft.objects.find((o) => o._id === objectId)?.linked_space_id;
	if (!linkedSpaceId) return draft;
	return removeRecords(draft, "space", [linkedSpaceId]);
}

export function updateIcon(
	draft: MapDraft,
	id: string,
	updates: Partial<Pick<FloorIcon, "name" | "description" | "show_label" | "color" | "size_tier">>,
): MapDraft {
	const icons = replaceById<FloorIcon>(draft.icons, id, updates);
	return icons === draft.icons ? draft : { ...draft, icons };
}

export function updateLabel(
	draft: MapDraft,
	id: string,
	updates: Partial<
		Pick<
			FloorLabel,
			"text" | "fontSize" | "color" | "hasBackground" | "backgroundColor" | "maxWidth"
		>
	>,
): MapDraft {
	const labels = replaceById<FloorLabel>(draft.labels, id, updates);
	return labels === draft.labels ? draft : { ...draft, labels };
}

/** Merge fields into stored positions. Ids with no position yet are skipped. */
export function patchPositions(
	draft: MapDraft,
	patches: Record<string, Partial<LayoutPosition>>,
): MapDraft {
	let positions = draft.positions;
	for (const [id, patch] of Object.entries(patches)) {
		const existing = draft.positions[id];
		if (!existing) continue;
		if (positions === draft.positions) positions = { ...draft.positions };
		positions[id] = { ...existing, ...patch };
	}
	return positions === draft.positions ? draft : { ...draft, positions };
}

/**
 * Remove records with their positions. A space takes the area drawn for it
 * with it and is unlinked from any object that made it bookable; an object
 * takes its linked space with it.
 */
export function removeRecords(draft: MapDraft, kind: RecordKind, ids: string[]): MapDraft {
	if (ids.length === 0) return draft;
	const gone = new Set(ids);
	let { spaces, objects, icons, labels, sections } = draft;

	if (kind === "object") {
		for (const object of objects) {
			if (gone.has(object._id) && object.linked_space_id) gone.add(object.linked_space_id);
		}
		objects = objects.filter((o) => !gone.has(o._id));
		spaces = spaces.filter((s) => !gone.has(s._id));
	} else if (kind === "space") {
		spaces = spaces.filter((s) => !gone.has(s._id));
		if (objects.some((o) => o.linked_space_id && gone.has(o.linked_space_id))) {
			objects = objects.map((o) =>
				o.linked_space_id && gone.has(o.linked_space_id) ? { ...o, linked_space_id: undefined } : o,
			);
		}
		for (const [sectionId, section] of draft.sections) {
			if (!section.spaceId || !gone.has(section.spaceId)) continue;
			if (sections === draft.sections) sections = new Map(draft.sections);
			sections.delete(sectionId);
		}
	} else if (kind === "icon") {
		icons = icons.filter((i) => !gone.has(i._id));
	} else {
		labels = labels.filter((l) => !gone.has(l._id));
	}

	let positions = draft.positions;
	for (const id of gone) {
		if (!(id in positions)) continue;
		if (positions === draft.positions) positions = { ...draft.positions };
		delete positions[id];
	}
	return { ...draft, spaces, objects, icons, labels, sections, positions };
}

/** Remove an area or filler. An area's space goes with it. */
export function removeSection(draft: MapDraft, sectionId: string): MapDraft {
	const section = draft.sections.get(sectionId);
	if (!section) return draft;
	if (section.spaceId) return removeRecords(draft, "space", [section.spaceId]);
	const sections = new Map(draft.sections);
	sections.delete(sectionId);
	return { ...draft, sections };
}

/** Give a freshly drawn polygon its space, turning it into a room, office or area of interest. */
export function createAreaSpace(
	draft: MapDraft,
	sectionId: string,
	input: Omit<NewSpaceInput, "templateId" | "position"> & { spaceType: SpaceType },
): MapDraft {
	const section = draft.sections.get(sectionId);
	if (!section) return draft;
	const withSpace = addSpace(draft, input);
	const space = withSpace.spaces[withSpace.spaces.length - 1];
	const centroid = section.centroid ?? calculateCentroidFromVertices(section.rings[0] ?? []);
	const sections = new Map(draft.sections);
	sections.set(sectionId, {
		...section,
		spaceId: space._id,
		spaceLabel: space.label,
		spaceTypeName: input.spaceType.name,
		spaceTypeCategory: input.spaceType.category,
		spaceCapacity: space.capacity ?? undefined,
		sectionType: "space-area",
		fill: getSectionFillColor("space-area", input.spaceType.category),
		label: { x: centroid[0], y: centroid[1], fontSize: AUTO_LABEL_FONT_SIZE },
	});
	return { ...withSpace, sections };
}
