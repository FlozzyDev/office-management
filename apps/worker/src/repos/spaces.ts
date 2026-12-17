import type {
	Assignment,
	AssignmentOverride,
	CreateSpaceInput,
	GoogleCalendarSync,
	Space,
	SpaceOwner,
	UpdateSpaceInput,
} from "@app/core-domain";
import { and, asc, desc, eq, getTableColumns, gt, isNull, ne, sql } from "drizzle-orm";
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import type { Db } from "../db";
import { spaceAmenities, spaces } from "../db/schema";
import { chunk, inList, likePattern, rowsPerInsert } from "../lib/sql";

type Row = typeof spaces.$inferSelect;
type Insert = typeof spaces.$inferInsert;

export type SpaceCreate = Omit<
	CreateSpaceInput,
	"label" | "restrict_to_assignments" | "qr_version"
> & {
	label: string;
	orderKey?: string;
	restrict_to_assignments?: boolean;
};

export type SpaceUpdate = Omit<
	UpdateSpaceInput,
	"booking_policy" | "space_owner" | "assignment_override" | "template_id" | "image_url"
> & {
	orderKey?: string;
	booking_policy?: Space["booking_policy"] | null;
	space_owner?: SpaceOwner | null;
	assignment_override?: AssignmentOverride | null;
	template_id?: string | null;
	image_url?: string | null;
	google_calendar_sync?: GoogleCalendarSync | null;
};

const SPACE_COLUMNS = Object.keys(getTableColumns(spaces)).length;
const live = isNull(spaces.deletedAt);

function date(value: unknown): Date | undefined {
	return value === undefined || value === null ? undefined : new Date(value as string);
}

export function reviveAssignments(value: unknown): Assignment[] {
	if (!Array.isArray(value)) return [];
	return value.map((a) => ({
		...a,
		start_date: date(a.start_date),
		end_date: date(a.end_date),
		user_ids: a.user_ids ?? [],
		user_group_ids: a.user_group_ids ?? [],
		user_department_ids: a.user_department_ids ?? [],
	}));
}

function reviveOwner(value: unknown): SpaceOwner | undefined {
	if (!value) return undefined;
	const owner = value as SpaceOwner;
	return {
		user_id: owner.user_id,
		restriction_disabled: owner.restriction_disabled ?? false,
		scheduled_releases: (owner.scheduled_releases ?? []).map((r) => ({
			start_date: new Date(r.start_date),
			end_date: date(r.end_date),
		})),
	};
}

function reviveOverride(value: unknown): AssignmentOverride | undefined {
	if (!value) return undefined;
	const override = value as AssignmentOverride;
	return {
		label: override.label,
		start_date: new Date(override.start_date),
		end_date: date(override.end_date),
		assignments: reviveAssignments(override.assignments),
	};
}

function calendarSync(row: Row): GoogleCalendarSync | undefined {
	if (!row.gcalResourceId || !row.gcalCalendarId) return undefined;
	return {
		enabled: row.gcalEnabled ?? false,
		resourceId: row.gcalResourceId,
		calendarId: row.gcalCalendarId,
		lastSyncAt: row.gcalLastSyncAt ?? undefined,
		lastSyncToken: row.gcalLastSyncToken ?? undefined,
		lastSyncError: row.gcalLastSyncError ?? undefined,
	};
}

function toSpace(row: Row, amenityIds: string[]): Space {
	return {
		_id: row.id,
		place_id: row.placeId,
		space_type_id: row.spaceTypeId,
		orderKey: row.orderKey,
		name: row.name ?? undefined,
		description: row.description ?? undefined,
		label: row.label,
		label_lines: row.labelLines ?? undefined,
		groupId: row.groupId,
		restrict_to_assignments: row.restrictToAssignments,
		capacity: row.capacity,
		slots: row.slots,
		amenity_ids: amenityIds,
		is_reservable: row.isReservable,
		booking_policy: (row.bookingPolicy ?? undefined) as Space["booking_policy"],
		space_owner: reviveOwner(row.spaceOwner),
		assignments: reviveAssignments(row.assignments),
		assignment_override: reviveOverride(row.assignmentOverride),
		is_active: row.isActive,
		template_id: row.templateId ?? undefined,
		qr_version: row.qrVersion,
		image_url: row.imageUrl ?? undefined,
		google_calendar_sync: calendarSync(row),
		deletion:
			row.deletedAt && row.deletedBy
				? {
						deletedAt: row.deletedAt,
						deletedBy: row.deletedBy,
						reason: row.deletionReason ?? "admin",
					}
				: undefined,
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

async function withAmenities(db: Db, rows: Row[]): Promise<Space[]> {
	if (rows.length === 0) return [];
	const links = await db
		.select()
		.from(spaceAmenities)
		.where(
			inList(
				spaceAmenities.spaceId,
				rows.map((r) => r.id),
			),
		)
		.orderBy(sql`rowid`);
	const bySpace = new Map<string, string[]>();
	for (const link of links) {
		const list = bySpace.get(link.spaceId) ?? [];
		list.push(link.amenityId);
		bySpace.set(link.spaceId, list);
	}
	return rows.map((r) => toSpace(r, bySpace.get(r.id) ?? []));
}

function amenityInserts(db: Db, links: { spaceId: string; amenityId: string }[]) {
	return chunk(links, rowsPerInsert(2)).map((part) =>
		db.insert(spaceAmenities).values(part).onConflictDoNothing(),
	);
}

function calendarColumns(sync: GoogleCalendarSync | null): Partial<Insert> {
	return {
		gcalEnabled: sync?.enabled ?? null,
		gcalResourceId: sync?.resourceId ?? null,
		gcalCalendarId: sync?.calendarId ?? null,
		gcalLastSyncAt: sync?.lastSyncAt ?? null,
		gcalLastSyncToken: sync?.lastSyncToken ?? null,
		gcalLastSyncError: sync?.lastSyncError ?? null,
	};
}

async function lastOrderKey(db: Db, placeId: string, spaceTypeId: string): Promise<string | null> {
	// Deleted spaces keep their keys, so they count too.
	const [last] = await db
		.select({ orderKey: spaces.orderKey })
		.from(spaces)
		.where(and(eq(spaces.placeId, placeId), eq(spaces.spaceTypeId, spaceTypeId)))
		.orderBy(desc(spaces.orderKey))
		.limit(1);
	return last?.orderKey ?? null;
}

async function row(db: Db, id: string): Promise<Row | undefined> {
	const [r] = await db
		.select()
		.from(spaces)
		.where(and(eq(spaces.id, id), live))
		.limit(1);
	return r;
}

export function isUniqueViolation(error: unknown): boolean {
	const text = `${(error as Error)?.message ?? ""} ${((error as Error)?.cause as Error)?.message ?? ""}`;
	return text.includes("UNIQUE constraint failed");
}

export const spaceRepository = {
	async getAll(db: Db): Promise<Space[]> {
		return withAmenities(
			db,
			await db.select().from(spaces).where(live).orderBy(asc(spaces.orderKey)),
		);
	},

	async getById(db: Db, id: string): Promise<Space | null> {
		const r = await row(db, id);
		return r ? ((await withAmenities(db, [r]))[0] ?? null) : null;
	},

	async getByPlaceId(db: Db, placeId: string): Promise<Space[]> {
		return withAmenities(
			db,
			await db
				.select()
				.from(spaces)
				.where(and(eq(spaces.placeId, placeId), live))
				.orderBy(asc(spaces.orderKey)),
		);
	},

	async getByIds(db: Db, ids: string[]): Promise<Space[]> {
		if (ids.length === 0) return [];
		return withAmenities(
			db,
			await db
				.select()
				.from(spaces)
				.where(and(inList(spaces.id, ids), live)),
		);
	},

	async getByPlaceIds(db: Db, placeIds: string[]): Promise<Space[]> {
		if (placeIds.length === 0) return [];
		return withAmenities(
			db,
			await db
				.select()
				.from(spaces)
				.where(and(inList(spaces.placeId, placeIds), live))
				.orderBy(asc(spaces.placeId), asc(spaces.orderKey)),
		);
	},

	async getBySpaceTypeId(db: Db, spaceTypeId: string): Promise<Space[]> {
		return withAmenities(
			db,
			await db
				.select()
				.from(spaces)
				.where(and(eq(spaces.spaceTypeId, spaceTypeId), live))
				.orderBy(asc(spaces.orderKey)),
		);
	},

	/** Adds a space at the end of its floor and type unless an orderKey is given. */
	async create(db: Db, data: SpaceCreate): Promise<Space> {
		const orderKey =
			data.orderKey ??
			generateKeyBetween(await lastOrderKey(db, data.place_id, data.space_type_id), null);
		const [created] = await db
			.insert(spaces)
			.values({
				placeId: data.place_id,
				spaceTypeId: data.space_type_id,
				orderKey,
				name: data.name ?? null,
				description: data.description ?? null,
				label: data.label,
				labelLines: data.label_lines ?? null,
				groupId: data.groupId ?? null,
				restrictToAssignments: data.restrict_to_assignments ?? false,
				capacity: data.capacity ?? null,
				slots: data.slots ?? 1,
				isReservable: data.is_reservable ?? true,
				isActive: data.is_active ?? true,
				bookingPolicy: data.booking_policy ?? null,
				ownerUserId: data.space_owner?.user_id ?? null,
				spaceOwner: data.space_owner ?? null,
				assignments: data.assignments ?? [],
				assignmentOverride: data.assignment_override ?? null,
				templateId: data.template_id ?? null,
				imageUrl: data.image_url ?? null,
				...(data.google_calendar_sync ? calendarColumns(data.google_calendar_sync) : {}),
			})
			.returning();
		const space = created as Row;
		const amenityIds = [...new Set(data.amenity_ids ?? [])];
		if (amenityIds.length > 0) {
			const inserts = amenityInserts(
				db,
				amenityIds.map((amenityId) => ({ spaceId: space.id, amenityId })),
			);
			await db.batch(inserts as [(typeof inserts)[0], ...typeof inserts]);
		}
		return toSpace(space, amenityIds);
	},

	async nextOrderKeys(
		db: Db,
		placeId: string,
		spaceTypeId: string,
		count: number,
	): Promise<string[]> {
		return generateNKeysBetween(await lastOrderKey(db, placeId, spaceTypeId), null, count);
	},

	/** Creates one space per label, in order, in a single atomic batch. */
	async bulkCreate(
		db: Db,
		data: {
			place_id: string;
			space_type_id: string;
			labels: string[];
			capacity?: number | null;
			slots?: number;
			amenity_ids?: string[];
			is_reservable?: boolean;
			is_active?: boolean;
		},
	): Promise<Space[]> {
		if (data.labels.length === 0) return [];
		const orderKeys = await this.nextOrderKeys(
			db,
			data.place_id,
			data.space_type_id,
			data.labels.length,
		);
		const amenityIds = [...new Set(data.amenity_ids ?? [])];
		const values = data.labels.map((label, i) => ({
			placeId: data.place_id,
			spaceTypeId: data.space_type_id,
			orderKey: orderKeys[i] as string,
			label,
			capacity: data.capacity ?? null,
			slots: data.slots ?? 1,
			isReservable: data.is_reservable ?? true,
			isActive: data.is_active ?? true,
		}));
		const inserts = chunk(values, rowsPerInsert(SPACE_COLUMNS)).map((part) =>
			db.insert(spaces).values(part).returning(),
		);
		const results = await db.batch(inserts as [(typeof inserts)[0], ...typeof inserts]);
		const created = (results as Row[][]).flat();
		if (amenityIds.length > 0) {
			const links = amenityInserts(
				db,
				created.flatMap((s) => amenityIds.map((amenityId) => ({ spaceId: s.id, amenityId }))),
			);
			await db.batch(links as [(typeof links)[0], ...typeof links]);
		}
		return created.map((r) => toSpace(r, amenityIds));
	},

	async update(db: Db, id: string, data: SpaceUpdate): Promise<Space | null> {
		const patch: Partial<Insert> = {};
		if (data.name !== undefined) patch.name = data.name;
		if (data.description !== undefined) patch.description = data.description;
		if (data.label !== undefined) patch.label = data.label;
		if (data.label_lines !== undefined) patch.labelLines = data.label_lines;
		if (data.space_type_id !== undefined) patch.spaceTypeId = data.space_type_id;
		if (data.orderKey !== undefined) patch.orderKey = data.orderKey;
		if (data.groupId !== undefined) patch.groupId = data.groupId;
		if (data.restrict_to_assignments !== undefined)
			patch.restrictToAssignments = data.restrict_to_assignments;
		if (data.capacity !== undefined) patch.capacity = data.capacity;
		if (data.slots !== undefined) patch.slots = data.slots;
		if (data.is_reservable !== undefined) patch.isReservable = data.is_reservable;
		if (data.is_active !== undefined) patch.isActive = data.is_active;
		if (data.booking_policy !== undefined) patch.bookingPolicy = data.booking_policy;
		if (data.space_owner !== undefined) {
			patch.spaceOwner = data.space_owner;
			patch.ownerUserId = data.space_owner?.user_id ?? null;
		}
		if (data.assignments !== undefined) patch.assignments = data.assignments;
		if (data.assignment_override !== undefined) patch.assignmentOverride = data.assignment_override;
		if (data.template_id !== undefined) patch.templateId = data.template_id;
		if (data.image_url !== undefined) patch.imageUrl = data.image_url;
		if (data.google_calendar_sync !== undefined)
			Object.assign(patch, calendarColumns(data.google_calendar_sync));

		const current = await row(db, id);
		if (!current) return null;

		// A space that changes type joins the end of the new type's ordering.
		if (
			patch.spaceTypeId &&
			patch.spaceTypeId !== current.spaceTypeId &&
			patch.orderKey === undefined
		) {
			patch.orderKey = generateKeyBetween(
				await lastOrderKey(db, current.placeId, patch.spaceTypeId),
				null,
			);
		}

		const where = and(eq(spaces.id, id), live);
		// An empty patch still bumps updated_at when only amenities change.
		const update = db
			.update(spaces)
			.set({ ...patch, updatedAt: new Date() })
			.where(where)
			.returning();
		if (data.amenity_ids === undefined) {
			if (Object.keys(patch).length === 0) return this.getById(db, id);
			const [updated] = await update;
			return updated ? ((await withAmenities(db, [updated]))[0] ?? null) : null;
		}

		const amenityIds = [...new Set(data.amenity_ids)];
		const [updatedRows] = await db.batch([
			update,
			db.delete(spaceAmenities).where(eq(spaceAmenities.spaceId, id)),
			...amenityInserts(
				db,
				amenityIds.map((amenityId) => ({ spaceId: id, amenityId })),
			),
		]);
		const updated = updatedRows[0];
		return updated ? toSpace(updated, amenityIds) : null;
	},

	/** Soft delete. The row stays so reservations keep pointing at it. */
	async delete(
		db: Db,
		id: string,
		deletedBy: string,
		reason: "admin" | "place_deleted" = "admin",
	): Promise<{ deleted: boolean; placeId?: string; spaceTypeId?: string }> {
		const [deleted] = await db
			.update(spaces)
			.set({
				deletedAt: new Date(),
				deletedBy,
				deletionReason: reason,
				groupId: null,
				...calendarColumns(null),
			})
			.where(and(eq(spaces.id, id), live))
			.returning({ placeId: spaces.placeId, spaceTypeId: spaces.spaceTypeId });
		return deleted ? { deleted: true, ...deleted } : { deleted: false };
	},

	async deleteByPlaceId(db: Db, placeId: string, deletedBy: string): Promise<number> {
		const deleted = await db
			.update(spaces)
			.set({
				deletedAt: new Date(),
				deletedBy,
				deletionReason: "place_deleted",
				groupId: null,
				...calendarColumns(null),
			})
			.where(and(eq(spaces.placeId, placeId), live))
			.returning({ id: spaces.id });
		return deleted.length;
	},

	async search(
		db: Db,
		term: string,
		options?: {
			placeId?: string;
			spaceTypeId?: string;
			isReservable?: boolean;
			isActive?: boolean;
			limit?: number;
		},
	): Promise<Space[]> {
		const query = db
			.select()
			.from(spaces)
			.where(
				and(
					live,
					term.trim() ? sql`${spaces.label} LIKE ${likePattern(term)} ESCAPE '\\'` : undefined,
					options?.placeId ? eq(spaces.placeId, options.placeId) : undefined,
					options?.spaceTypeId ? eq(spaces.spaceTypeId, options.spaceTypeId) : undefined,
					options?.isReservable !== undefined
						? eq(spaces.isReservable, options.isReservable)
						: undefined,
					options?.isActive !== undefined ? eq(spaces.isActive, options.isActive) : undefined,
				),
			)
			.orderBy(asc(spaces.orderKey));
		return withAmenities(db, await (options?.limit ? query.limit(options.limit) : query));
	},

	async countByPlaceId(db: Db, placeId: string): Promise<number> {
		return db.$count(spaces, and(eq(spaces.placeId, placeId), live));
	},

	async countByPlaceAndType(db: Db, placeId: string, spaceTypeId: string): Promise<number> {
		return db.$count(
			spaces,
			and(eq(spaces.placeId, placeId), eq(spaces.spaceTypeId, spaceTypeId), live),
		);
	},

	async countAll(db: Db): Promise<number> {
		return db.$count(spaces, live);
	},

	async getByGroupId(db: Db, groupId: string): Promise<Space[]> {
		return withAmenities(
			db,
			await db
				.select()
				.from(spaces)
				.where(and(eq(spaces.groupId, groupId), live))
				.orderBy(asc(spaces.orderKey)),
		);
	},

	async getGroupId(db: Db, id: string): Promise<string | null> {
		return (await row(db, id))?.groupId ?? null;
	},

	async setGroup(db: Db, id: string, groupId: string | null): Promise<Space | null> {
		return this.update(db, id, { groupId });
	},

	async clearGroup(db: Db, id: string): Promise<Space | null> {
		return this.update(db, id, { groupId: null });
	},

	async clearGroupFromAllSpaces(db: Db, groupId: string): Promise<number> {
		const cleared = await db
			.update(spaces)
			.set({ groupId: null })
			.where(eq(spaces.groupId, groupId))
			.returning({ id: spaces.id });
		return cleared.length;
	},

	/** Printed codes carry the version, so raising it retires them. */
	async incrementQrVersion(db: Db, id: string): Promise<Space | null> {
		const [updated] = await db
			.update(spaces)
			.set({ qrVersion: sql`${spaces.qrVersion} + 1` })
			.where(and(eq(spaces.id, id), live))
			.returning();
		return updated ? ((await withAmenities(db, [updated]))[0] ?? null) : null;
	},

	/** Moves a space to a 1-based position among the live spaces of its floor and type. */
	async reposition(db: Db, id: string, newPosition: number): Promise<Space | null> {
		const space = await row(db, id);
		if (!space || newPosition < 1) return null;
		const sameList = and(
			eq(spaces.placeId, space.placeId),
			eq(spaces.spaceTypeId, space.spaceTypeId),
			ne(spaces.id, id),
		);
		const others = await db
			.select({ orderKey: spaces.orderKey })
			.from(spaces)
			.where(and(sameList, live))
			.orderBy(asc(spaces.orderKey));
		if (newPosition > others.length + 1) return null;
		const before = newPosition > 1 ? (others[newPosition - 2]?.orderKey ?? null) : null;
		// The upper bound is the next key of any row: a deleted space may sit in the gap.
		const [next] = await db
			.select({ orderKey: spaces.orderKey })
			.from(spaces)
			.where(and(sameList, before === null ? undefined : gt(spaces.orderKey, before)))
			.orderBy(asc(spaces.orderKey))
			.limit(1);
		const [updated] = await db
			.update(spaces)
			.set({ orderKey: generateKeyBetween(before, next?.orderKey ?? null) })
			.where(eq(spaces.id, id))
			.returning();
		return updated ? ((await withAmenities(db, [updated]))[0] ?? null) : null;
	},

	async findByCalendarId(db: Db, calendarId: string): Promise<Space | null> {
		const [r] = await db
			.select()
			.from(spaces)
			.where(and(eq(spaces.gcalCalendarId, calendarId), live))
			.limit(1);
		return r ? ((await withAmenities(db, [r]))[0] ?? null) : null;
	},

	async findSyncedSpaces(db: Db): Promise<Space[]> {
		return withAmenities(
			db,
			await db
				.select()
				.from(spaces)
				.where(and(eq(spaces.gcalEnabled, true), live)),
		);
	},
};
