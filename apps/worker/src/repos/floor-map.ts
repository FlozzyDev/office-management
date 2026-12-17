import type {
	FloorIcon,
	FloorLabel,
	FloorObject,
	Layout,
	PositionData,
	Trace,
} from "@app/core-domain";
import { and, asc, eq, gt, gte, isNull, or, sql } from "drizzle-orm";
import { generateNKeysBetween } from "fractional-indexing";
import type { Db } from "../db";
import {
	floorIcons,
	floorLabels,
	floorObjects,
	iconTemplates,
	layouts,
	objectTemplates,
	places,
	reservations,
	spaceTypes,
	spaceVisualObjects,
	spaces,
	traces,
	users,
} from "../db/schema";
import { inList } from "../lib/sql";
import { addDays, todayIn } from "../lib/time";
import type { FloorMap, FloorMapPlan, FloorMapRefs } from "../services/floor-map-plan";
import type { ShellTemplate } from "../services/shell-map";
import { spaceRepository } from "./spaces";

type TraceRow = typeof traces.$inferSelect;
type LayoutRow = typeof layouts.$inferSelect;

function toTrace(row: TraceRow): Trace {
	return {
		_id: row.id,
		place_id: row.placeId,
		background_image_url: row.backgroundImageUrl ?? undefined,
		background_image_transform: row.backgroundImageTransform ?? undefined,
		background_image_natural_width: row.backgroundImageNaturalWidth ?? undefined,
		background_image_natural_height: row.backgroundImageNaturalHeight ?? undefined,
		background_image_visible: row.backgroundImageVisible ?? undefined,
		foundation: (row.foundation ?? undefined) as Trace["foundation"],
		wall_thickness: (row.wallThickness ?? undefined) as Trace["wall_thickness"],
		floor_polygon: row.floorPolygon ?? undefined,
		defaultLabelFontSize: row.defaultLabelFontSize,
		sections: row.sections as Trace["sections"],
		doors: row.doors as Trace["doors"],
		door_color: row.doorColor ?? undefined,
		windows: row.windows as Trace["windows"],
		stairs: row.stairs as Trace["stairs"],
		rects: row.rects as Trace["rects"],
		bounds: (row.bounds ?? undefined) as Trace["bounds"],
		floor_texture_key: row.floorTextureKey ?? undefined,
		floor_visible: row.floorVisible ?? undefined,
		orientation: row.orientation as Trace["orientation"],
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

function toLayout(row: LayoutRow): Layout {
	return {
		_id: row.id,
		name: row.name,
		floor_id: row.floorId,
		is_default: row.isDefault,
		positions: row.positions as Record<string, PositionData>,
		visibility: row.visibility,
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

function toFloorObject(
	row: typeof floorObjects.$inferSelect,
): FloorObject & { draw_order: number } {
	return {
		_id: row.id,
		floor_id: row.floorId,
		template_id: row.templateId,
		name: row.name,
		description: row.description ?? undefined,
		theme: (row.theme ?? undefined) as FloorObject["theme"],
		linked_space_id: row.linkedSpaceId ?? undefined,
		draw_order: row.drawOrder,
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

function toFloorIcon(row: typeof floorIcons.$inferSelect): FloorIcon {
	return {
		_id: row.id,
		floor_id: row.floorId,
		template_id: row.templateId,
		name: row.name,
		description: row.description ?? undefined,
		show_label: row.showLabel ?? undefined,
		color: row.color ?? undefined,
		size_tier: row.sizeTier ?? undefined,
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

function toFloorLabel(row: typeof floorLabels.$inferSelect): FloorLabel {
	return {
		_id: row.id,
		floor_id: row.floorId,
		text: row.text,
		fontSize: row.fontSize ?? undefined,
		color: row.color ?? undefined,
		hasBackground: row.hasBackground ?? undefined,
		backgroundColor: row.backgroundColor ?? undefined,
		maxWidth: row.maxWidth ?? undefined,
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

const objectsOf = (db: Db, floorId: string) =>
	db
		.select()
		.from(floorObjects)
		.where(eq(floorObjects.floorId, floorId))
		.orderBy(asc(floorObjects.drawOrder), sql`rowid`);
// Icons and labels come back in the order they were first saved.
const iconsOf = (db: Db, floorId: string) =>
	db.select().from(floorIcons).where(eq(floorIcons.floorId, floorId)).orderBy(sql`rowid`);
const labelsOf = (db: Db, floorId: string) =>
	db.select().from(floorLabels).where(eq(floorLabels.floorId, floorId)).orderBy(sql`rowid`);
const traceOf = (db: Db, placeId: string) =>
	db.select().from(traces).where(eq(traces.placeId, placeId)).limit(1);
const defaultLayoutOf = (db: Db, floorId: string) =>
	db
		.select()
		.from(layouts)
		.where(and(eq(layouts.floorId, floorId), eq(layouts.isDefault, true)))
		.limit(1);

export const traceRepository = {
	async getByPlaceId(db: Db, placeId: string): Promise<Trace | null> {
		const [row] = await traceOf(db, placeId);
		return row ? toTrace(row) : null;
	},

	/** Sets the floor plan picture, creating the trace row when the floor has none. */
	async setBackgroundImage(
		db: Db,
		placeId: string,
		image: { url: string; width: number | null; height: number | null },
	): Promise<void> {
		const set = {
			backgroundImageUrl: image.url,
			backgroundImageNaturalWidth: image.width,
			backgroundImageNaturalHeight: image.height,
		};
		await db
			.insert(traces)
			.values({ placeId, ...set })
			.onConflictDoUpdate({ target: traces.placeId, set: { ...set, updatedAt: new Date() } });
	},

	async clearBackgroundImage(db: Db, placeId: string): Promise<void> {
		await clearBackground(db, placeId);
	},
};

const clearBackground = (db: Db, placeId: string) =>
	db
		.update(traces)
		.set({
			backgroundImageUrl: null,
			backgroundImageNaturalWidth: null,
			backgroundImageNaturalHeight: null,
		})
		.where(eq(traces.placeId, placeId));

export const layoutRepository = {
	async getDefaultForFloor(db: Db, floorId: string): Promise<Layout | null> {
		const [row] = await defaultLayoutOf(db, floorId);
		return row ? toLayout(row) : null;
	},

	async ensureDefaultLayout(db: Db, floorId: string): Promise<Layout> {
		await db
			.insert(layouts)
			.values({ name: "Default", floorId, isDefault: true })
			.onConflictDoNothing();
		const [row] = await defaultLayoutOf(db, floorId);
		return toLayout(row as LayoutRow);
	},
};

export const floorObjectRepository = {
	async getByFloorId(db: Db, floorId: string) {
		return (await objectsOf(db, floorId)).map(toFloorObject);
	},
};

export const floorIconRepository = {
	async getByFloorId(db: Db, floorId: string): Promise<FloorIcon[]> {
		return (await iconsOf(db, floorId)).map(toFloorIcon);
	},
};

export const floorLabelRepository = {
	async getByFloorId(db: Db, floorId: string): Promise<FloorLabel[]> {
		return (await labelsOf(db, floorId)).map(toFloorLabel);
	},
};

// Confirmed reservations that have not ended, the same set a single space
// deletion cancels (see reservations-hooks.ts).
function futureConfirmed(spaceIds: string[], now: Date) {
	return and(
		inList(reservations.spaceId, spaceIds),
		eq(reservations.status, "confirmed"),
		or(
			gt(reservations.endDatetime, now),
			and(
				isNull(reservations.endDatetime),
				gte(reservations.date, addDays(todayIn("UTC", now), -1)),
			),
		),
	);
}

export interface FloorMapWrite {
	plan: FloorMapPlan;
	/** Highest order key in use per space type, deleted spaces included */
	lastOrderKeys: Map<string, string>;
	savedBy: string;
	now: Date;
	/** Also drop the floor plan picture (an import replaces the whole floor) */
	clearBackground?: boolean;
}

type Query = { sql: string; params: unknown[] };
type Statement = { toSQL(): Query } | { getQuery(): Query };

// Drizzle's own batch cannot bind parameters of raw statements, so the write
// batch is handed to D1 directly. It is one transaction either way.
async function runBatch(db: Db, statements: Statement[]): Promise<void> {
	if (statements.length === 0) return;
	const d1 = db.$client;
	await d1.batch(
		statements.map((statement) => {
			const query = "toSQL" in statement ? statement.toSQL() : statement.getQuery();
			return d1.prepare(query.sql).bind(...query.params);
		}),
	);
}

const fromJson = (rows: unknown[]) => sql`json_each(${JSON.stringify(rows)}) AS j`;
const field = (name: string) => sql.raw(`json_extract(j.value, '$.${name}')`);

export const floorMapRepository = {
	/** The floor's records, or null when the id is not a live floor. */
	async load(db: Db, floorId: string): Promise<FloorMap | null> {
		const [floor, trace, layout, objects, icons, labels] = await db.batch([
			db
				.select({ id: places.id })
				.from(places)
				.where(and(eq(places.id, floorId), eq(places.type, "Floor"), isNull(places.deletedAt)))
				.limit(1),
			traceOf(db, floorId),
			defaultLayoutOf(db, floorId),
			objectsOf(db, floorId),
			iconsOf(db, floorId),
			labelsOf(db, floorId),
		]);
		if (floor.length === 0) return null;
		return {
			floor_id: floorId,
			trace: trace[0] ? toTrace(trace[0]) : null,
			positions: (layout[0]?.positions ?? {}) as Record<string, PositionData>,
			spaces: await spaceRepository.getByPlaceId(db, floorId),
			objects: objects.map(toFloorObject),
			icons: icons.map(toFloorIcon),
			labels: labels.map(toFloorLabel),
		};
	},

	/** What a save is checked against, read in one round trip. */
	async refs(
		db: Db,
		floorId: string,
		newIds: string[],
	): Promise<FloorMapRefs & { lastOrderKeys: Map<string, string> }> {
		const taken = (
			table: typeof spaces | typeof floorObjects | typeof floorIcons | typeof floorLabels,
		) => db.select({ id: table.id }).from(table).where(inList(table.id, newIds));
		const [types, templates, lastKeys, ...takenIds] = await db.batch([
			db.select({ id: spaceTypes.id, category: spaceTypes.category }).from(spaceTypes),
			db.all<{ kind: string; id: string }>(sql`
				SELECT 'space' AS kind, id FROM space_visual_objects
				UNION ALL SELECT 'object', id FROM object_templates
				UNION ALL SELECT 'icon', id FROM icon_templates`),
			// Deleted spaces keep their keys, so they count too.
			db
				.select({ typeId: spaces.spaceTypeId, last: sql<string>`max(${spaces.orderKey})` })
				.from(spaces)
				.where(eq(spaces.placeId, floorId))
				.groupBy(spaces.spaceTypeId),
			// Deleted spaces still hold their id.
			taken(spaces),
			taken(floorObjects),
			taken(floorIcons),
			taken(floorLabels),
		]);
		const idsOf = (kind: string) =>
			new Set(templates.filter((t) => t.kind === kind).map((t) => t.id));
		return {
			spaceTypes: new Map(types.map((t) => [t.id, t.category])),
			spaceTemplateIds: idsOf("space"),
			objectTemplateIds: idsOf("object"),
			iconTemplateIds: idsOf("icon"),
			takenIds: new Set(takenIds.flat().map((r) => r.id)),
			lastOrderKeys: new Map(lastKeys.map((r) => [r.typeId, r.last])),
		};
	},

	/** Library templates by key, without their SVG, for the map import. */
	async templatesByKey(db: Db): Promise<Map<string, ShellTemplate>> {
		const [spaceRows, objectRows, iconRows] = await db.batch([
			db
				.select({
					id: spaceVisualObjects.id,
					key: spaceVisualObjects.key,
					name: spaceVisualObjects.name,
					width: spaceVisualObjects.width,
					height: spaceVisualObjects.height,
					spaceTypeId: spaceVisualObjects.spaceTypeId,
				})
				.from(spaceVisualObjects),
			db
				.select({
					id: objectTemplates.id,
					key: objectTemplates.key,
					name: objectTemplates.name,
					width: objectTemplates.width,
					height: objectTemplates.height,
					reservableOption: objectTemplates.reservableOption,
				})
				.from(objectTemplates),
			db
				.select({
					id: iconTemplates.id,
					key: iconTemplates.key,
					name: iconTemplates.name,
					width: iconTemplates.width,
					height: iconTemplates.height,
				})
				.from(iconTemplates),
		]);
		const byKey = new Map<string, ShellTemplate>();
		for (const { key, ...t } of spaceRows) byKey.set(key, { ...t, kind: "space" });
		for (const { key, reservableOption, ...t } of objectRows)
			byKey.set(key, { ...t, kind: "object", reservableOption: reservableOption ?? false });
		for (const { key, ...t } of iconRows) byKey.set(key, { ...t, kind: "icon" });
		return byKey;
	},

	async spaceTypesByCategory(db: Db): Promise<Map<string, { id: string; name: string }>> {
		const rows = await db
			.select({ id: spaceTypes.id, name: spaceTypes.name, category: spaceTypes.category })
			.from(spaceTypes);
		return new Map(rows.map((r) => [r.category, { id: r.id, name: r.name }]));
	},

	/**
	 * Writes a whole plan in one batch, so a save lands completely or not at
	 * all. Record lists travel as one JSON parameter each, which keeps a save at
	 * a handful of statements whatever the size of the floor. Returns how many
	 * statements ran.
	 */
	async write(db: Db, floorId: string, write: FloorMapWrite): Promise<number> {
		const { plan, savedBy, now } = write;
		const at = now.getTime();
		const statements: Statement[] = [];

		const needed = new Map<string, number>();
		const need = (typeId: string) => needed.set(typeId, (needed.get(typeId) ?? 0) + 1);
		for (const space of plan.spaces.create) need(space.space_type_id);
		for (const { space, typeChanged } of plan.spaces.update)
			if (typeChanged) need(space.space_type_id);
		const orderKeys = new Map<string, string[]>();
		for (const [typeId, count] of needed)
			orderKeys.set(
				typeId,
				generateNKeysBetween(write.lastOrderKeys.get(typeId) ?? null, null, count),
			);
		const takeKey = (typeId: string) => orderKeys.get(typeId)?.shift() as string;

		const spaceJson = (space: FloorMapPlan["spaces"]["create"][number], newKey: boolean) => ({
			...space,
			label_lines: space.label_lines?.length ? space.label_lines : undefined,
			order_key: newKey ? takeKey(space.space_type_id) : undefined,
		});

		if (plan.spaces.create.length > 0) {
			statements.push(
				db.run(sql`
					INSERT INTO spaces (id, place_id, space_type_id, order_key, label, label_lines,
						capacity, slots, is_reservable, is_active, template_id, created_at, updated_at)
					SELECT ${field("_id")}, ${floorId}, ${field("space_type_id")}, ${field("order_key")},
						${field("label")}, ${field("label_lines")}, ${field("capacity")}, ${field("slots")},
						${field("is_reservable")}, ${field("is_active")}, ${field("template_id")}, ${at}, ${at}
					FROM ${fromJson(plan.spaces.create.map((s) => spaceJson(s, true)))}`),
			);
		}
		if (plan.spaces.update.length > 0) {
			statements.push(
				db.run(sql`
					UPDATE spaces SET
						space_type_id = ${field("space_type_id")},
						order_key = coalesce(${field("order_key")}, spaces.order_key),
						label = ${field("label")},
						label_lines = ${field("label_lines")},
						capacity = ${field("capacity")},
						slots = ${field("slots")},
						is_reservable = ${field("is_reservable")},
						is_active = ${field("is_active")},
						template_id = ${field("template_id")},
						updated_at = ${at}
					FROM ${fromJson(plan.spaces.update.map((u) => spaceJson(u.space, u.typeChanged)))}
					WHERE spaces.id = ${field("_id")} AND spaces.place_id = ${floorId}`),
			);
		}

		const deletedSpaceIds = plan.spaces.delete.map((space) => space._id);
		if (deletedSpaceIds.length > 0) {
			statements.push(
				db
					.update(spaces)
					.set({
						deletedAt: now,
						deletedBy: savedBy,
						deletionReason: "admin",
						groupId: null,
						gcalEnabled: null,
						gcalResourceId: null,
						gcalCalendarId: null,
						gcalLastSyncAt: null,
						gcalLastSyncToken: null,
						gcalLastSyncError: null,
					})
					.where(
						and(
							eq(spaces.placeId, floorId),
							inList(spaces.id, deletedSpaceIds),
							isNull(spaces.deletedAt),
						),
					),
				db
					.update(reservations)
					.set({
						status: "cancelled",
						cancelledAt: now,
						cancelledBy: savedBy,
						cancellationReason: "space_deleted",
					})
					.where(futureConfirmed(deletedSpaceIds, now)),
				db
					.update(users)
					.set({ favoriteSpaceId: null })
					.where(inList(users.favoriteSpaceId, deletedSpaceIds)),
			);
		}

		if (plan.objects.write.length > 0) {
			const rows = plan.objects.write.map(({ object, drawOrder }) => ({
				...object,
				draw_order: drawOrder,
			}));
			statements.push(
				db.run(sql`
					INSERT INTO floor_objects (id, floor_id, template_id, name, description, theme,
						linked_space_id, draw_order, created_at, updated_at)
					SELECT ${field("_id")}, ${floorId}, ${field("template_id")}, ${field("name")},
						${field("description")}, ${field("theme")}, ${field("linked_space_id")},
						${field("draw_order")}, ${at}, ${at}
					FROM ${fromJson(rows)} WHERE true
					ON CONFLICT(id) DO UPDATE SET
						template_id = excluded.template_id, name = excluded.name,
						description = excluded.description, theme = excluded.theme,
						linked_space_id = excluded.linked_space_id, draw_order = excluded.draw_order,
						updated_at = excluded.updated_at
					WHERE floor_objects.floor_id = excluded.floor_id`),
			);
		}
		if (plan.icons.write.length > 0) {
			statements.push(
				db.run(sql`
					INSERT INTO floor_icons (id, floor_id, template_id, name, description, show_label,
						color, size_tier, created_at, updated_at)
					SELECT ${field("_id")}, ${floorId}, ${field("template_id")}, ${field("name")},
						${field("description")}, ${field("show_label")}, ${field("color")},
						${field("size_tier")}, ${at}, ${at}
					FROM ${fromJson(plan.icons.write)} WHERE true
					ON CONFLICT(id) DO UPDATE SET
						template_id = excluded.template_id, name = excluded.name,
						description = excluded.description, show_label = excluded.show_label,
						color = excluded.color, size_tier = excluded.size_tier,
						updated_at = excluded.updated_at
					WHERE floor_icons.floor_id = excluded.floor_id`),
			);
		}
		if (plan.labels.write.length > 0) {
			statements.push(
				db.run(sql`
					INSERT INTO floor_labels (id, floor_id, text, font_size, color, has_background,
						background_color, max_width, created_at, updated_at)
					SELECT ${field("_id")}, ${floorId}, ${field("text")}, ${field("fontSize")},
						${field("color")}, ${field("hasBackground")}, ${field("backgroundColor")},
						${field("maxWidth")}, ${at}, ${at}
					FROM ${fromJson(plan.labels.write)} WHERE true
					ON CONFLICT(id) DO UPDATE SET
						text = excluded.text, font_size = excluded.font_size, color = excluded.color,
						has_background = excluded.has_background,
						background_color = excluded.background_color, max_width = excluded.max_width,
						updated_at = excluded.updated_at
					WHERE floor_labels.floor_id = excluded.floor_id`),
			);
		}

		for (const [table, ids] of [
			[floorObjects, plan.objects.delete],
			[floorIcons, plan.icons.delete],
			[floorLabels, plan.labels.delete],
		] as const) {
			if (ids.length > 0)
				statements.push(
					db.delete(table).where(and(eq(table.floorId, floorId), inList(table.id, ids))),
				);
		}

		if (plan.trace) {
			const t = plan.trace;
			const owned = {
				foundation: t.foundation ?? null,
				wallThickness: t.wall_thickness ?? null,
				floorPolygon: t.floor_polygon ?? null,
				floorTextureKey: t.floor_texture_key ?? null,
				floorVisible: t.floor_visible ?? null,
				sections: t.sections,
				doors: t.doors,
				doorColor: t.door_color ?? null,
				windows: t.windows,
				stairs: t.stairs,
				rects: t.rects,
				backgroundImageTransform: t.background_image_transform ?? null,
				backgroundImageVisible: t.background_image_visible ?? null,
				bounds: t.bounds ?? null,
				orientation: t.orientation,
			};
			statements.push(
				db
					.insert(traces)
					.values({ placeId: floorId, ...owned, createdAt: now, updatedAt: now })
					.onConflictDoUpdate({ target: traces.placeId, set: { ...owned, updatedAt: now } }),
			);
		}
		if (write.clearBackground) statements.push(clearBackground(db, floorId));

		if (plan.positions) {
			statements.push(
				db
					.insert(layouts)
					.values({ name: "Default", floorId, isDefault: true, positions: plan.positions })
					.onConflictDoUpdate({
						target: layouts.floorId,
						targetWhere: sql`is_default = 1`,
						set: { positions: plan.positions, updatedAt: now },
					}),
			);
		}

		await runBatch(db, statements);
		return statements.length;
	},
};
