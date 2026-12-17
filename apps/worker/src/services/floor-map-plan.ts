import {
	type FloorIcon,
	type FloorLabel,
	type FloorObject,
	MAP_RECORD_ID_PATTERN,
	MAP_RECORD_KINDS,
	type MapCommit,
	type MapCommitIssue,
	type MapRecordKind,
	type PositionData,
	type Space,
	type Trace,
} from "@app/core-domain";

/** Everything stored for one floor. */
export interface FloorMap {
	floor_id: string;
	trace: Trace | null;
	/** Positions of the floor's default layout, keyed by record id */
	positions: Record<string, PositionData>;
	spaces: Space[];
	/** In draw order: the first is drawn first */
	objects: Array<FloorObject & { draw_order: number }>;
	icons: FloorIcon[];
	labels: FloorLabel[];
}

/** What the plan needs to know beyond the floor itself. */
export interface FloorMapRefs {
	/** Space type id to its category */
	spaceTypes: Map<string, string>;
	spaceTemplateIds: Set<string>;
	objectTemplateIds: Set<string>;
	iconTemplateIds: Set<string>;
	/** Ids from `collectNewIds` that some other record already has */
	takenIds: Set<string>;
}

export type TraceWrite = Omit<NonNullable<MapCommit["trace"]>, "sections" | "doors" | "windows"> & {
	sections: Record<string, unknown>[];
	doors: Record<string, unknown>[];
	windows: Record<string, unknown>[];
};

interface KindPlan<T> {
	/** New records */
	create: T[];
	/** Ids of stored records whose fields changed */
	update: string[];
	delete: string[];
}

export interface FloorMapPlan {
	spaces: {
		create: MapCommit["spaces"];
		/** Stored spaces to rewrite; `typeChanged` ones need a new order key */
		update: Array<{ space: MapCommit["spaces"][number]; typeChanged: boolean }>;
		delete: Space[];
	};
	/** `write` holds every object to insert or rewrite, with its place in the draw order */
	objects: KindPlan<MapCommit["objects"][number]> & {
		write: Array<{ object: MapCommit["objects"][number]; drawOrder: number }>;
	};
	icons: KindPlan<MapCommit["icons"][number]> & { write: MapCommit["icons"] };
	labels: KindPlan<MapCommit["labels"][number]> & { write: MapCommit["labels"] };
	/** Null when the save leaves the trace as stored */
	trace: TraceWrite | null;
	/** Null when the save leaves the positions as stored */
	positions: Record<string, PositionData> | null;
}

export type FloorMapPlanResult =
	| { ok: true; plan: FloorMapPlan }
	| { ok: false; issues: MapCommitIssue[] };

const SPACE_FIELDS = [
	"space_type_id",
	"label",
	"label_lines",
	"template_id",
	"capacity",
	"slots",
	"is_reservable",
	"is_active",
] as const;
const OBJECT_FIELDS = ["template_id", "name", "description", "theme", "linked_space_id"] as const;
const ICON_FIELDS = [
	"template_id",
	"name",
	"description",
	"show_label",
	"color",
	"size_tier",
] as const;
const LABEL_FIELDS = [
	"text",
	"fontSize",
	"color",
	"hasBackground",
	"backgroundColor",
	"maxWidth",
] as const;

const storedIds = (records: Array<{ _id: string }>) => new Set(records.map((r) => r._id));

/** Ids in the commit that are not stored for this floor under the same kind. */
export function collectNewIds(commit: MapCommit, stored: FloorMap): string[] {
	const ids: string[] = [];
	for (const kind of MAP_RECORD_KINDS) {
		const known = storedIds(stored[kind]);
		for (const record of commit[kind]) {
			if (!known.has(record._id)) ids.push(record._id);
		}
	}
	return ids;
}

/** A field's value for comparison: lists by content, an empty list the same as absent. */
function comparable(value: unknown): unknown {
	if (Array.isArray(value)) return value.length > 0 ? JSON.stringify(value) : null;
	return value ?? null;
}

function differs(incoming: object, stored: object, fields: readonly string[]): boolean {
	const a = incoming as Record<string, unknown>;
	const b = stored as Record<string, unknown>;
	return fields.some((field) => comparable(a[field]) !== comparable(b[field]));
}

/** Text that is equal for equal content, whatever the key order; null counts as absent. */
function stable(value: unknown): string {
	return JSON.stringify(value, (_key, v) =>
		v && typeof v === "object" && !Array.isArray(v)
			? Object.fromEntries(
					Object.entries(v)
						.filter(([, entry]) => entry != null)
						.sort(([a], [b]) => (a < b ? -1 : 1)),
				)
			: v,
	);
}

const TRACE_FIELDS = [
	"foundation",
	"wall_thickness",
	"floor_polygon",
	"floor_texture_key",
	"floor_visible",
	"sections",
	"doors",
	"door_color",
	"windows",
	"stairs",
	"rects",
	"background_image_transform",
	"background_image_visible",
	"bounds",
	"orientation",
] as const;

function sameTrace(next: TraceWrite, stored: Trace | null): boolean {
	if (!stored) return false;
	const pick = (source: Record<string, unknown>) =>
		Object.fromEntries(TRACE_FIELDS.map((field) => [field, source[field]]));
	return stable(pick(next)) === stable(pick(stored));
}

function planTrace(
	trace: NonNullable<MapCommit["trace"]>,
	stored: Trace | null,
	now: Date,
): TraceWrite {
	const created = <T extends { created_at?: unknown }>(items: T[] | undefined, key: keyof T) =>
		new Map((items ?? []).map((item) => [item[key] as string, item]));
	const sections = created(stored?.sections, "section_id");
	const doors = created(stored?.doors, "door_id");
	const windows = created(stored?.windows, "window_id");
	return {
		...trace,
		// The picture of a section and the creation times are not part of a save.
		sections: trace.sections.map((section) => {
			const previous = sections.get(section.section_id);
			return {
				...section,
				image_url: previous?.image_url,
				created_at: previous?.created_at ?? now.toISOString(),
			};
		}),
		doors: trace.doors.map((door) => ({
			...door,
			created_at: doors.get(door.door_id)?.created_at,
		})),
		windows: trace.windows.map((window) => ({
			...window,
			created_at: windows.get(window.window_id)?.created_at,
		})),
	};
}

function planKind<T extends { _id: string }>(
	incoming: T[],
	previous: Array<{ _id: string }>,
	fields: readonly string[],
): KindPlan<T> {
	const byId = new Map(previous.map((record) => [record._id, record]));
	const incomingIds = new Set(incoming.map((record) => record._id));
	const create: T[] = [];
	const update: string[] = [];
	for (const record of incoming) {
		const before = byId.get(record._id);
		if (!before) create.push(record);
		else if (differs(record, before, fields)) update.push(record._id);
	}
	return { create, update, delete: [...byId.keys()].filter((id) => !incomingIds.has(id)) };
}

/**
 * Checks a whole save against what is stored and returns either every reason
 * to refuse it or the full list of writes. Pure: no database, no clock.
 */
export function planFloorMapCommit(
	commit: MapCommit,
	stored: FloorMap,
	refs: FloorMapRefs,
	now: Date,
): FloorMapPlanResult {
	const issues: MapCommitIssue[] = [];
	const known: Record<MapRecordKind, Set<string>> = {
		spaces: storedIds(stored.spaces),
		objects: storedIds(stored.objects),
		icons: storedIds(stored.icons),
		labels: storedIds(stored.labels),
	};

	const seen = new Set<string>();
	for (const kind of MAP_RECORD_KINDS) {
		for (const [index, record] of commit[kind].entries()) {
			const id = record._id;
			const path = `${kind}.${index}._id`;
			if (!MAP_RECORD_ID_PATTERN.test(id)) {
				issues.push({
					code: "malformed_id",
					message: `"${id}" is not a 24-character lowercase hex id`,
					path,
					id,
				});
				continue;
			}
			if (seen.has(id)) {
				issues.push({ code: "duplicate_id", message: `Id ${id} is used twice`, path, id });
				continue;
			}
			seen.add(id);
			if (!known[kind].has(id) && refs.takenIds.has(id)) {
				issues.push({
					code: "id_in_use",
					message: `Id ${id} already belongs to a record that is not one of this floor's ${kind}`,
					path,
					id,
				});
			}
		}
	}

	for (const [index, space] of commit.spaces.entries()) {
		if (!refs.spaceTypes.has(space.space_type_id)) {
			issues.push({
				code: "unknown_space_type",
				message: `Space type ${space.space_type_id} does not exist`,
				path: `spaces.${index}.space_type_id`,
				id: space._id,
			});
		}
		if (space.template_id !== undefined && !refs.spaceTemplateIds.has(space.template_id)) {
			issues.push({
				code: "unknown_template",
				message: `Space template ${space.template_id} does not exist`,
				path: `spaces.${index}.template_id`,
				id: space._id,
			});
		}
	}

	const spaceIds = new Set(commit.spaces.map((space) => space._id));

	for (const [index, object] of commit.objects.entries()) {
		if (!refs.objectTemplateIds.has(object.template_id)) {
			issues.push({
				code: "unknown_template",
				message: `Object template ${object.template_id} does not exist`,
				path: `objects.${index}.template_id`,
				id: object._id,
			});
		}
		if (object.linked_space_id !== undefined && !spaceIds.has(object.linked_space_id)) {
			issues.push({
				code: "unknown_linked_space",
				message: `Object ${object._id} is linked to space ${object.linked_space_id}, which is not in this save`,
				path: `objects.${index}.linked_space_id`,
				id: object._id,
			});
		}
	}

	for (const [index, icon] of commit.icons.entries()) {
		if (!refs.iconTemplateIds.has(icon.template_id)) {
			issues.push({
				code: "unknown_template",
				message: `Icon template ${icon.template_id} does not exist`,
				path: `icons.${index}.template_id`,
				id: icon._id,
			});
		}
	}

	if (commit.trace === null) {
		if (stored.trace) {
			issues.push({
				code: "trace_required",
				message: "This floor has a trace; the save must include it",
				path: "trace",
			});
		}
	} else {
		for (const [index, section] of commit.trace.sections.entries()) {
			if (section.linked_space_id !== undefined && !spaceIds.has(section.linked_space_id)) {
				issues.push({
					code: "unknown_linked_space",
					message: `Section ${section.section_id} is linked to space ${section.linked_space_id}, which is not in this save`,
					path: `trace.sections.${index}.linked_space_id`,
					id: section.section_id,
				});
			}
		}
	}

	if (issues.length > 0) return { ok: false, issues };

	const spaceById = new Map(stored.spaces.map((space) => [space._id, space]));
	const spaces: FloorMapPlan["spaces"] = { create: [], update: [], delete: [] };
	for (const incoming of commit.spaces) {
		// Areas of interest are never reservable, whatever the client sends.
		const space =
			refs.spaceTypes.get(incoming.space_type_id) === "aoi"
				? { ...incoming, is_reservable: false }
				: incoming;
		const previous = spaceById.get(space._id);
		if (!previous) spaces.create.push(space);
		else if (differs(space, previous, SPACE_FIELDS))
			spaces.update.push({ space, typeChanged: space.space_type_id !== previous.space_type_id });
	}
	spaces.delete = stored.spaces.filter((space) => !spaceIds.has(space._id));

	const objects = planKind(commit.objects, stored.objects, OBJECT_FIELDS);
	const icons = planKind(commit.icons, stored.icons, ICON_FIELDS);
	const labels = planKind(commit.labels, stored.labels, LABEL_FIELDS);

	// An object is rewritten when it is new, changed, or has moved in the draw order.
	const storedOrder = new Map(stored.objects.map((object) => [object._id, object.draw_order]));
	const changedObjects = new Set(objects.update);
	const objectWrites = commit.objects
		.map((object, drawOrder) => ({ object, drawOrder }))
		.filter(
			({ object, drawOrder }) =>
				changedObjects.has(object._id) || storedOrder.get(object._id) !== drawOrder,
		);

	const written = <T extends { _id: string }>(records: T[], plan: KindPlan<T>) => {
		const changed = new Set(plan.update);
		const created = new Set(plan.create.map((record) => record._id));
		return records.filter((record) => created.has(record._id) || changed.has(record._id));
	};

	const positions: Record<string, PositionData> = {};
	for (const [id, position] of Object.entries(commit.positions)) {
		if (seen.has(id)) positions[id] = position;
	}

	const trace = commit.trace ? planTrace(commit.trace, stored.trace, now) : null;

	return {
		ok: true,
		plan: {
			spaces,
			objects: { ...objects, write: objectWrites },
			icons: { ...icons, write: written(commit.icons, icons) },
			labels: { ...labels, write: written(commit.labels, labels) },
			trace: trace && !sameTrace(trace, stored.trace) ? trace : null,
			positions: stable(positions) === stable(stored.positions) ? null : positions,
		},
	};
}
