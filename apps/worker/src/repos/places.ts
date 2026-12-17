import {
	type CreatePlaceInput,
	DEFAULT_WORKING_HOURS_CONFIG,
	type DateException,
	type Place,
	type PlaceType,
	type UpdatePlaceInput,
	type WorkingHoursConfig,
	getEffectiveExceptions,
	getEffectiveSchedule,
	getEffectiveTimezone,
} from "@app/core-domain";
import { and, asc, desc, eq, isNull, ne, sql } from "drizzle-orm";
import { generateKeyBetween } from "fractional-indexing";
import type { Db } from "../db";
import { places, settings, spaces } from "../db/schema";
import { inList, likePattern } from "../lib/sql";

type Row = typeof places.$inferSelect;

export type PlaceCreate = Pick<CreatePlaceInput, "type" | "name" | "parent_id"> &
	Partial<Omit<CreatePlaceInput, "type" | "name" | "parent_id">>;

function toPlace(row: Row, counts?: Record<string, number>): Place {
	return {
		_id: row.id,
		type: row.type,
		name: row.name,
		parent_id: row.parentId,
		orderKey: row.orderKey,
		display_picture: row.displayPicture,
		is_hidden: row.isHidden,
		is_available: row.isAvailable,
		is_24_hour: row.is24Hour,
		spaceTypeCounts: counts ?? {},
		space_type_policies: (row.spaceTypePolicies ?? undefined) as Place["space_type_policies"],
		working_hours_config: (row.workingHoursConfig ?? undefined) as Place["working_hours_config"],
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

const live = isNull(places.deletedAt);

/** Live spaces per floor and space type, counted on read rather than kept in a cached counter. */
async function spaceCounts(
	db: Db,
	placeIds?: string[],
): Promise<Map<string, Record<string, number>>> {
	const rows = await db
		.select({ placeId: spaces.placeId, typeId: spaces.spaceTypeId, n: sql<number>`count(*)` })
		.from(spaces)
		.where(and(isNull(spaces.deletedAt), placeIds ? inList(spaces.placeId, placeIds) : undefined))
		.groupBy(spaces.placeId, spaces.spaceTypeId);
	const out = new Map<string, Record<string, number>>();
	for (const r of rows) {
		const entry = out.get(r.placeId) ?? {};
		entry[r.typeId] = r.n;
		out.set(r.placeId, entry);
	}
	return out;
}

async function withCounts(db: Db, rows: Row[]): Promise<Place[]> {
	const floorIds = rows.filter((r) => r.type === "Floor").map((r) => r.id);
	const counts = floorIds.length > 0 ? await spaceCounts(db, floorIds) : new Map();
	return rows.map((r) => toPlace(r, counts.get(r.id)));
}

async function row(db: Db, id: string): Promise<Row | undefined> {
	const [r] = await db
		.select()
		.from(places)
		.where(and(eq(places.id, id), live))
		.limit(1);
	return r;
}

export const placeRepository = {
	async getAll(db: Db): Promise<Place[]> {
		return withCounts(db, await db.select().from(places).where(live).orderBy(asc(places.orderKey)));
	},

	async getById(db: Db, id: string): Promise<Place | null> {
		const r = await row(db, id);
		return r ? ((await withCounts(db, [r]))[0] ?? null) : null;
	},

	async getByIds(db: Db, ids: string[]): Promise<Place[]> {
		if (ids.length === 0) return [];
		return withCounts(
			db,
			await db
				.select()
				.from(places)
				.where(and(inList(places.id, ids), live)),
		);
	},

	async getChildren(db: Db, parentId: string | null): Promise<Place[]> {
		const where = parentId === null ? isNull(places.parentId) : eq(places.parentId, parentId);
		return withCounts(
			db,
			await db.select().from(places).where(and(where, live)).orderBy(asc(places.orderKey)),
		);
	},

	async getChildrenByParentIds(db: Db, parentIds: string[]): Promise<Place[]> {
		if (parentIds.length === 0) return [];
		return withCounts(
			db,
			await db
				.select()
				.from(places)
				.where(and(inList(places.parentId, parentIds), live))
				.orderBy(asc(places.orderKey)),
		);
	},

	async getByType(db: Db, type: PlaceType): Promise<Place[]> {
		return withCounts(
			db,
			await db
				.select()
				.from(places)
				.where(and(eq(places.type, type), live))
				.orderBy(asc(places.orderKey)),
		);
	},

	async getRoots(db: Db): Promise<Place[]> {
		return this.getChildren(db, null);
	},

	async create(db: Db, data: PlaceCreate): Promise<Place> {
		const siblings =
			data.parent_id === null ? isNull(places.parentId) : eq(places.parentId, data.parent_id);
		const [last] = await db
			.select({ orderKey: places.orderKey })
			.from(places)
			.where(siblings)
			.orderBy(desc(places.orderKey))
			.limit(1);

		// The timezone belongs to the site. Children carry a copy of it.
		let config = data.working_hours_config;
		if (data.parent_id) {
			const parent = await row(db, data.parent_id);
			const parentTz = (parent?.workingHoursConfig as WorkingHoursConfig | null)?.timezone;
			if (parentTz) config = { inherits: true, exceptions: [], ...config, timezone: parentTz };
		} else if (!config) {
			const [s] = await db.select({ timezone: settings.timezone }).from(settings).limit(1);
			config = {
				...DEFAULT_WORKING_HOURS_CONFIG,
				timezone: s?.timezone ?? DEFAULT_WORKING_HOURS_CONFIG.timezone,
			};
		}

		const [created] = await db
			.insert(places)
			.values({
				type: data.type,
				name: data.name,
				parentId: data.parent_id,
				orderKey: generateKeyBetween(last?.orderKey ?? null, null),
				displayPicture: data.display_picture ?? null,
				isHidden: data.is_hidden ?? false,
				isAvailable: data.is_available ?? true,
				is24Hour: data.is_24_hour ?? false,
				spaceTypePolicies: data.space_type_policies ?? null,
				workingHoursConfig: config ?? null,
			})
			.returning();
		return toPlace(created as Row);
	},

	async update(db: Db, id: string, data: UpdatePlaceInput): Promise<Place | null> {
		const patch: Partial<typeof places.$inferInsert> = {};
		if (data.name !== undefined) patch.name = data.name;
		if (data.display_picture !== undefined) patch.displayPicture = data.display_picture;
		if (data.is_hidden !== undefined) patch.isHidden = data.is_hidden;
		if (data.is_available !== undefined) patch.isAvailable = data.is_available;
		if (data.is_24_hour !== undefined) patch.is24Hour = data.is_24_hour;
		if (data.space_type_policies !== undefined) patch.spaceTypePolicies = data.space_type_policies;
		if (data.working_hours_config !== undefined)
			patch.workingHoursConfig = data.working_hours_config;
		if (Object.keys(patch).length === 0) return this.getById(db, id);
		const [updated] = await db
			.update(places)
			.set(patch)
			.where(and(eq(places.id, id), live))
			.returning();
		return updated ? ((await withCounts(db, [updated]))[0] ?? null) : null;
	},

	async hasChildren(db: Db, id: string): Promise<boolean> {
		const [child] = await db
			.select({ id: places.id })
			.from(places)
			.where(and(eq(places.parentId, id), live))
			.limit(1);
		return Boolean(child);
	},

	async hasLiveSpaces(db: Db, id: string): Promise<boolean> {
		const [space] = await db
			.select({ id: spaces.id })
			.from(spaces)
			.where(and(eq(spaces.placeId, id), isNull(spaces.deletedAt)))
			.limit(1);
		return Boolean(space);
	},

	/** Soft delete: reservations and deleted spaces keep pointing at the row. */
	async delete(db: Db, id: string): Promise<boolean> {
		const result = await db
			.update(places)
			.set({ deletedAt: new Date() })
			.where(and(eq(places.id, id), live))
			.returning({ id: places.id });
		return result.length > 0;
	},

	/** Root first, the place itself last. */
	async getHierarchy(db: Db, id: string): Promise<Place[]> {
		const rows = await db.all<Row & { depth: number }>(sql`
			WITH RECURSIVE chain(id, depth) AS (
				SELECT id, 0 FROM places WHERE id = ${id} AND deleted_at IS NULL
				UNION ALL
				SELECT p.parent_id, chain.depth + 1 FROM places p JOIN chain ON p.id = chain.id
				WHERE p.parent_id IS NOT NULL AND chain.depth < 10
			)
			SELECT chain.depth AS depth, places.id AS id FROM chain JOIN places ON places.id = chain.id
			ORDER BY chain.depth DESC`);
		const ids = rows.map((r) => r.id);
		if (ids.length === 0) return [];
		const found = await db.select().from(places).where(inList(places.id, ids));
		const byId = new Map(found.map((r) => [r.id, r]));
		return ids.flatMap((i) => {
			const r = byId.get(i);
			return r ? [toPlace(r)] : [];
		});
	},

	async search(
		db: Db,
		term: string,
		options?: { placeType?: PlaceType; parentId?: string; limit?: number },
	): Promise<Place[]> {
		const rows = await db
			.select()
			.from(places)
			.where(
				and(
					live,
					sql`${places.name} LIKE ${likePattern(term)} ESCAPE '\\'`,
					options?.placeType ? eq(places.type, options.placeType) : undefined,
					options?.parentId !== undefined ? eq(places.parentId, options.parentId) : undefined,
				),
			)
			.orderBy(asc(places.orderKey))
			.limit(options?.limit ?? 50);
		return rows.map((r) => toPlace(r));
	},

	async reposition(db: Db, id: string, newPosition: number): Promise<Place | null> {
		const place = await row(db, id);
		if (!place || newPosition < 1) return null;
		const sameParent =
			place.parentId === null ? isNull(places.parentId) : eq(places.parentId, place.parentId);
		const siblings = await db
			.select({ orderKey: places.orderKey })
			.from(places)
			.where(and(sameParent, ne(places.id, id), live))
			.orderBy(asc(places.orderKey));
		if (newPosition > siblings.length + 1) return null;
		const before = newPosition > 1 ? (siblings[newPosition - 2]?.orderKey ?? null) : null;
		const after = siblings[newPosition - 1]?.orderKey ?? null;
		const [updated] = await db
			.update(places)
			.set({ orderKey: generateKeyBetween(before, after) })
			.where(eq(places.id, id))
			.returning();
		return updated ? toPlace(updated) : null;
	},

	async getEffectiveWorkingHours(
		db: Db,
		id: string,
	): Promise<{
		config: WorkingHoursConfig;
		inheritedFrom: { _id: string; name: string; type: string } | null;
	}> {
		const hierarchy = await this.getHierarchy(db, id);
		if (hierarchy.length === 0)
			return { config: DEFAULT_WORKING_HOURS_CONFIG, inheritedFrom: null };

		// A floor never sets its own hours; it only carries the timezone.
		const ownConfig = (place: Place): WorkingHoursConfig | undefined => {
			const stored = place.working_hours_config;
			if (place.type !== "Floor" || !stored) return stored;
			return { timezone: stored.timezone, inherits: true, exceptions: [] };
		};

		let effective: WorkingHoursConfig | undefined;
		let inheritedFrom: { _id: string; name: string; type: string } | null = null;
		let ownerIndex = 0;
		for (const [index, place] of hierarchy.entries()) {
			const config = ownConfig(place);
			if (config && !config.inherits) {
				effective = config;
				ownerIndex = index;
				inheritedFrom =
					place._id === id ? null : { _id: place._id, name: place.name, type: place.type };
			}
		}
		if (!effective) return { config: DEFAULT_WORKING_HOURS_CONFIG, inheritedFrom: null };

		const current = ownConfig(hierarchy[hierarchy.length - 1] as Place);
		let exceptions: DateException[] = [];
		for (const place of hierarchy.slice(ownerIndex)) {
			exceptions = getEffectiveExceptions(ownConfig(place), { ...effective, exceptions });
		}
		return {
			config: {
				timezone: getEffectiveTimezone(current, effective),
				inherits: current?.inherits ?? true,
				schedule: getEffectiveSchedule(current, effective),
				exceptions,
			},
			inheritedFrom,
		};
	},

	/** The timezone a place's dates are read in: its own copy, else the org default. */
	async getTimezone(db: Db, id: string): Promise<string> {
		const place = await row(db, id);
		const own = (place?.workingHoursConfig as WorkingHoursConfig | null)?.timezone;
		if (own) return own;
		const [s] = await db.select({ timezone: settings.timezone }).from(settings).limit(1);
		return s?.timezone ?? "UTC";
	},

	async updateWorkingHoursConfig(
		db: Db,
		id: string,
		config: Partial<WorkingHoursConfig>,
	): Promise<Place | null> {
		const place = await row(db, id);
		if (!place) return null;
		let apply = config;
		if (place.type !== "Site" && config.timezone) {
			const { timezone: _ignored, ...rest } = config;
			apply = rest;
		}
		const next = { ...(place.workingHoursConfig as WorkingHoursConfig | null), ...apply };
		const [updated] = await db
			.update(places)
			.set({ workingHoursConfig: next })
			.where(eq(places.id, id))
			.returning();
		if (updated?.type === "Site" && config.timezone)
			await this.cascadeTimezone(db, id, config.timezone);
		return updated ? toPlace(updated) : null;
	},

	/** Copies a site's timezone to its buildings and floors in one statement. */
	async cascadeTimezone(db: Db, siteId: string, timezone: string): Promise<void> {
		await db.run(sql`
			WITH RECURSIVE tree(id) AS (
				SELECT id FROM places WHERE parent_id = ${siteId}
				UNION ALL
				SELECT p.id FROM places p JOIN tree ON p.parent_id = tree.id
			)
			UPDATE places
			SET working_hours_config = json_set(
				coalesce(working_hours_config, '{"inherits":true,"exceptions":[]}'), '$.timezone', ${timezone})
			WHERE id IN (SELECT id FROM tree)`);
	},

	async addException(db: Db, id: string, exception: DateException): Promise<Place | null> {
		const place = await row(db, id);
		if (!place) return null;
		const current = (place.workingHoursConfig as WorkingHoursConfig | null) ?? {
			timezone: await this.getTimezone(db, id),
			inherits: true,
			exceptions: [],
		};
		const exceptions = (current.exceptions ?? []).filter((e) => e.date !== exception.date);
		exceptions.push(exception);
		exceptions.sort((a, b) => a.date.localeCompare(b.date));
		const [updated] = await db
			.update(places)
			.set({ workingHoursConfig: { ...current, exceptions } })
			.where(eq(places.id, id))
			.returning();
		return updated ? toPlace(updated) : null;
	},

	async removeException(db: Db, id: string, date: string): Promise<Place | null> {
		const place = await row(db, id);
		if (!place) return null;
		const current = place.workingHoursConfig as WorkingHoursConfig | null;
		if (!current) return toPlace(place);
		const exceptions = (current.exceptions ?? []).filter((e) => e.date !== date);
		const [updated] = await db
			.update(places)
			.set({ workingHoursConfig: { ...current, exceptions } })
			.where(eq(places.id, id))
			.returning();
		return updated ? toPlace(updated) : null;
	},
};
