/**
 * Draft to save payload, and the summary of what a save would change.
 */

import { ApiError } from "@/lib/api";
import type {
	LayoutPosition,
	MapSaveFailedError,
	MapSaveRefusedError,
	TraceBounds,
} from "@/lib/api";
import type { MapCommitInput } from "@app/core-domain";
import { editableToTraceSection } from "@app/map-core";
import { type MapDraft, healFoundation, pruneOrphanVertices } from "./map-draft";

type CommitTrace = NonNullable<MapCommitInput["trace"]>;

function tracePayload(draft: MapDraft, bounds: TraceBounds | null): CommitTrace {
	const foundation = draft.foundation
		? healFoundation(pruneOrphanVertices(draft.foundation))
		: null;
	const hasWalls = !!foundation && foundation.vertices.length > 0;

	return {
		foundation:
			foundation && hasWalls
				? {
						vertices: foundation.vertices.map((v) => ({
							id: v.id,
							x: v.x,
							y: v.y,
							...(v.cornerRadius ? { cornerRadius: v.cornerRadius } : {}),
						})),
						edges: foundation.edges.map((e) => ({
							id: e.id,
							from: e.from,
							to: e.to,
							type: e.type,
						})),
						strokeColor: foundation.strokeColor,
					}
				: undefined,
		wall_thickness: draft.wallThickness,
		// A floor polygon without walls is a leftover; it goes with them.
		floor_polygon: hasWalls && draft.floorPolygon?.length ? draft.floorPolygon : undefined,
		floor_texture_key: draft.floorTextureKey ?? undefined,
		floor_visible: draft.floorVisible,
		sections: Array.from(draft.sections.values(), (section) => {
			const { image_url: _imageUrl, ...stored } = editableToTraceSection(section);
			return stored;
		}),
		doors: Array.from(draft.doors.values(), (door) => ({
			door_id: door.id,
			x: door.x,
			y: door.y,
			wall_type: door.wallType,
			length: door.length,
			double: door.double,
			kind: door.kind,
		})),
		door_color: draft.doorColor,
		windows: Array.from(draft.windows.values(), (w) => ({
			window_id: w.id,
			x1: w.x1,
			y1: w.y1,
			x2: w.x2,
			y2: w.y2,
			wall_type: w.wallType,
		})),
		stairs: draft.stairs,
		rects: draft.rects,
		background_image_transform: draft.pictureTransform ?? undefined,
		background_image_visible: draft.pictureVisible,
		bounds: bounds ?? undefined,
		orientation: draft.orientation,
	};
}

function positionPayload(position: LayoutPosition): LayoutPosition {
	const { scale: _scale, ...stored } = position;
	return stored;
}

export interface DraftPayloadOptions {
	/** Send `trace: null`: the floor has no stored trace and nothing was drawn. */
	omitTrace?: boolean;
	/** Bounds to store; defaults to the draft's own. */
	bounds?: TraceBounds | null;
}

/** The whole floor in the shape `PUT /api/maps/:floorId` takes. */
export function draftToPayload(draft: MapDraft, options: DraftPayloadOptions = {}): MapCommitInput {
	const positions: Record<string, LayoutPosition> = {};
	const keep = (id: string) => {
		const position = draft.positions[id];
		if (position) positions[id] = positionPayload(position);
	};
	for (const space of draft.spaces) keep(space._id);
	for (const object of draft.objects) keep(object._id);
	for (const icon of draft.icons) keep(icon._id);
	for (const label of draft.labels) keep(label._id);

	return {
		trace: options.omitTrace
			? null
			: tracePayload(draft, options.bounds === undefined ? draft.bounds : options.bounds),
		positions,
		spaces: draft.spaces.map((space) => ({
			_id: space._id,
			space_type_id: space.space_type_id,
			label: space.label,
			label_lines: space.label_lines?.length ? space.label_lines : undefined,
			template_id: space.template_id ?? undefined,
			capacity: space.capacity ?? null,
			slots: space.slots ?? 1,
			is_reservable: space.is_reservable,
			is_active: space.is_active,
		})),
		objects: draft.objects.map((object) => ({
			_id: object._id,
			template_id: object.template_id,
			name: object.name,
			description: object.description,
			theme: object.theme,
			linked_space_id: object.linked_space_id,
		})),
		icons: draft.icons.map((icon) => ({
			_id: icon._id,
			template_id: icon.template_id,
			name: icon.name,
			description: icon.description,
			show_label: icon.show_label,
			color: icon.color,
			size_tier: icon.size_tier,
		})),
		labels: draft.labels.map((label) => ({
			_id: label._id,
			text: label.text,
			fontSize: label.fontSize,
			color: label.color,
			hasBackground: label.hasBackground,
			backgroundColor: label.backgroundColor,
			maxWidth: label.maxWidth,
		})),
	};
}

// ── Change summary ────────────────────────────────────────────────────

export interface KindChanges {
	created: number;
	changed: number;
	deleted: number;
}

export type SummaryKind =
	| "spaces"
	| "areas"
	| "objects"
	| "icons"
	| "labels"
	| "doors"
	| "windows"
	| "fillers";

export interface DraftChangeSummary {
	kinds: Record<SummaryKind, KindChanges>;
	wallsChanged: boolean;
	/** Floor polygon, texture, visibility, rotation, picture placement, door colour, stairs, rects */
	floorChanged: boolean;
	/** Stored spaces the save would delete, for the reservation impact lookup */
	deletedSpaceIds: string[];
	/** Anything stored on the trace changed (walls, floor, areas, fillers, doors, windows) */
	traceChanged: boolean;
	/** Number of separate things that changed; 0 means there is nothing to save */
	total: number;
}

function diffKind(before: Map<string, string>, after: Map<string, string>): KindChanges {
	const changes: KindChanges = { created: 0, changed: 0, deleted: 0 };
	for (const [id, value] of after) {
		const old = before.get(id);
		if (old === undefined) changes.created++;
		else if (old !== value) changes.changed++;
	}
	for (const id of before.keys()) {
		if (!after.has(id)) changes.deleted++;
	}
	return changes;
}

interface Fingerprints {
	kinds: Record<SummaryKind, Map<string, string>>;
	walls: string;
	floor: string;
}

/** One comparable string per thing on the floor, built from what a save would send. */
function fingerprint(draft: MapDraft): Fingerprints {
	const payload = draftToPayload(draft, { bounds: null });
	const trace = payload.trace as CommitTrace;
	const kinds: Fingerprints["kinds"] = {
		spaces: new Map(),
		areas: new Map(),
		objects: new Map(),
		icons: new Map(),
		labels: new Map(),
		doors: new Map(),
		windows: new Map(),
		fillers: new Map(),
	};
	const withPosition = (record: { _id: string }) =>
		JSON.stringify([record, payload.positions[record._id] ?? null]);

	const spaceById = new Map(payload.spaces.map((space) => [space._id, space]));
	const areaSpaceIds = new Set<string>();
	for (const section of trace.sections ?? []) {
		if (section.type === "wall-filler") {
			kinds.fillers.set(section.section_id, JSON.stringify(section));
			continue;
		}
		const space = section.linked_space_id ? spaceById.get(section.linked_space_id) : undefined;
		if (space) areaSpaceIds.add(space._id);
		kinds.areas.set(section.section_id, JSON.stringify([section, space ?? null]));
	}
	for (const space of payload.spaces) {
		if (!areaSpaceIds.has(space._id)) kinds.spaces.set(space._id, withPosition(space));
	}
	for (const object of payload.objects) kinds.objects.set(object._id, withPosition(object));
	for (const icon of payload.icons) kinds.icons.set(icon._id, withPosition(icon));
	for (const label of payload.labels) kinds.labels.set(label._id, withPosition(label));
	for (const door of trace.doors ?? []) kinds.doors.set(door.door_id, JSON.stringify(door));
	for (const w of trace.windows ?? []) kinds.windows.set(w.window_id, JSON.stringify(w));

	const { foundation, wall_thickness, sections, doors, windows, ...floor } = trace;
	return {
		kinds,
		walls: JSON.stringify([foundation ?? null, wall_thickness ?? null]),
		floor: JSON.stringify(floor),
	};
}

/** What saving `draft` would change against `base`, the floor as loaded. */
export function summarizeDraftChanges(base: MapDraft, draft: MapDraft): DraftChangeSummary {
	const before = fingerprint(base);
	const after = fingerprint(draft);

	const kinds = {} as Record<SummaryKind, KindChanges>;
	let total = 0;
	for (const kind of Object.keys(after.kinds) as SummaryKind[]) {
		const changes = diffKind(before.kinds[kind], after.kinds[kind]);
		kinds[kind] = changes;
		total += changes.created + changes.changed + changes.deleted;
	}

	const wallsChanged = before.walls !== after.walls;
	const floorChanged = before.floor !== after.floor;
	if (wallsChanged) total++;
	if (floorChanged) total++;

	const kept = new Set(draft.spaces.map((space) => space._id));
	const deletedSpaceIds = base.spaces.filter((space) => !kept.has(space._id)).map((s) => s._id);

	const traceKinds: SummaryKind[] = ["areas", "fillers", "doors", "windows"];
	const traceChanged =
		wallsChanged ||
		floorChanged ||
		traceKinds.some((kind) => kinds[kind].created + kinds[kind].changed + kinds[kind].deleted > 0);

	return { kinds, wallsChanged, floorChanged, deletedSpaceIds, traceChanged, total };
}

const KIND_LABELS: Record<SummaryKind, string> = {
	spaces: "Spaces",
	areas: "Areas",
	objects: "Objects",
	icons: "Icons",
	labels: "Labels",
	doors: "Doors",
	windows: "Windows",
	fillers: "Fillers",
};

/** The summary as short lines for the save dialog, e.g. "Spaces: 2 added, 1 removed". */
export function describeDraftChanges(summary: DraftChangeSummary): string[] {
	const lines: string[] = [];
	for (const kind of Object.keys(KIND_LABELS) as SummaryKind[]) {
		const { created, changed, deleted } = summary.kinds[kind];
		const parts: string[] = [];
		if (created) parts.push(`${created} added`);
		if (changed) parts.push(`${changed} changed`);
		if (deleted) parts.push(`${deleted} removed`);
		if (parts.length > 0) lines.push(`${KIND_LABELS[kind]}: ${parts.join(", ")}`);
	}
	if (summary.wallsChanged) lines.push("Walls changed");
	if (summary.floorChanged) lines.push("Floor settings changed");
	return lines;
}

// ── Save errors ───────────────────────────────────────────────────────

export interface SaveErrorText {
	message: string;
	details: string[];
}

/** What to show when a save did not go through. The draft is untouched either way. */
export function describeSaveError(error: unknown): SaveErrorText {
	const body =
		error instanceof ApiError
			? error.getData<MapSaveRefusedError | MapSaveFailedError>()
			: undefined;
	const failure = body?.error;

	if (failure && typeof failure === "object" && failure.code === "invalid_map") {
		return {
			message: "The map was not saved. Fix these and save again:",
			details: failure.details.map((issue) => issue.message),
		};
	}
	if (failure && typeof failure === "object" && failure.code === "map_save_failed") {
		return {
			message: `The save stopped at the "${failure.details.step}" step. Your changes are still here. Save again to finish.`,
			details: [],
		};
	}
	return {
		message: "The map could not be saved. Your changes are still here. Try again.",
		details: [],
	};
}
