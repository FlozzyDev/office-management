import type { CreateSpaceGroupInput, SpaceGroup, UpdateSpaceGroupInput } from "@app/core-domain";
import { and, asc, eq, isNotNull, isNull, sql } from "drizzle-orm";
import type { Db } from "../db";
import { spaceGroups, spaces } from "../db/schema";
import { inList } from "../lib/sql";
import { reviveAssignments } from "./spaces";

type Row = typeof spaceGroups.$inferSelect;

function toGroup(row: Row, memberIds: string[]): SpaceGroup {
	return {
		_id: row.id,
		place_id: row.placeId,
		name: row.name,
		description: row.description,
		color: row.color ?? undefined,
		memberIds,
		assignments: reviveAssignments(row.assignments),
		restrict_to_assignments: row.restrictToAssignments,
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

// Membership lives on spaces.group_id; memberIds is read from there.
async function withMembers(db: Db, rows: Row[]): Promise<SpaceGroup[]> {
	if (rows.length === 0) return [];
	const members = await db
		.select({ id: spaces.id, groupId: spaces.groupId })
		.from(spaces)
		.where(
			and(
				inList(
					spaces.groupId,
					rows.map((r) => r.id),
				),
				isNull(spaces.deletedAt),
			),
		)
		.orderBy(asc(spaces.orderKey));
	const byGroup = new Map<string, string[]>();
	for (const m of members) {
		if (!m.groupId) continue;
		const list = byGroup.get(m.groupId) ?? [];
		list.push(m.id);
		byGroup.set(m.groupId, list);
	}
	return rows.map((r) => toGroup(r, byGroup.get(r.id) ?? []));
}

/** Puts live spaces of the group's own floor into the group, in one statement. */
function join(db: Db, group: Pick<Row, "id" | "placeId">, spaceIds: string[]) {
	return db
		.update(spaces)
		.set({ groupId: group.id })
		.where(
			and(inList(spaces.id, spaceIds), eq(spaces.placeId, group.placeId), isNull(spaces.deletedAt)),
		);
}

async function row(db: Db, id: string): Promise<Row | undefined> {
	const [r] = await db.select().from(spaceGroups).where(eq(spaceGroups.id, id)).limit(1);
	return r;
}

export const spaceGroupRepository = {
	async getAll(db: Db): Promise<SpaceGroup[]> {
		return withMembers(
			db,
			await db.select().from(spaceGroups).orderBy(asc(spaceGroups.name), asc(spaceGroups.id)),
		);
	},

	async getByPlaceId(db: Db, placeId: string): Promise<SpaceGroup[]> {
		return withMembers(
			db,
			await db
				.select()
				.from(spaceGroups)
				.where(eq(spaceGroups.placeId, placeId))
				.orderBy(asc(spaceGroups.name), asc(spaceGroups.id)),
		);
	},

	async getById(db: Db, id: string): Promise<SpaceGroup | null> {
		const r = await row(db, id);
		return r ? ((await withMembers(db, [r]))[0] ?? null) : null;
	},

	async getByIds(db: Db, ids: string[]): Promise<SpaceGroup[]> {
		if (ids.length === 0) return [];
		return withMembers(db, await db.select().from(spaceGroups).where(inList(spaceGroups.id, ids)));
	},

	async getByName(db: Db, placeId: string, name: string): Promise<SpaceGroup | null> {
		const [r] = await db
			.select()
			.from(spaceGroups)
			.where(
				and(
					eq(spaceGroups.placeId, placeId),
					sql`lower(${spaceGroups.name}) = ${name.trim().toLowerCase()}`,
				),
			)
			.limit(1);
		return r ? ((await withMembers(db, [r]))[0] ?? null) : null;
	},

	async create(db: Db, data: CreateSpaceGroupInput): Promise<SpaceGroup> {
		const [created] = await db
			.insert(spaceGroups)
			.values({
				placeId: data.place_id,
				name: data.name,
				description: data.description ?? "",
				color: data.color ?? null,
				assignments: data.assignments ?? [],
				restrictToAssignments: data.restrict_to_assignments ?? false,
			})
			.returning();
		const group = created as Row;
		if (data.memberIds?.length) await join(db, group, data.memberIds);
		return (await withMembers(db, [group]))[0] as SpaceGroup;
	},

	async update(db: Db, id: string, data: UpdateSpaceGroupInput): Promise<SpaceGroup | null> {
		const patch: Partial<typeof spaceGroups.$inferInsert> = {};
		if (data.name !== undefined) patch.name = data.name;
		if (data.description !== undefined) patch.description = data.description;
		if (data.color !== undefined) patch.color = data.color;
		if (data.assignments !== undefined) patch.assignments = data.assignments;
		if (data.restrict_to_assignments !== undefined)
			patch.restrictToAssignments = data.restrict_to_assignments;
		if (Object.keys(patch).length > 0) {
			await db.update(spaceGroups).set(patch).where(eq(spaceGroups.id, id));
		}
		if (data.memberIds !== undefined) return this.setMembers(db, id, data.memberIds);
		return this.getById(db, id);
	},

	/** Member spaces fall out of the group through the foreign key (set null). */
	async delete(db: Db, id: string): Promise<boolean> {
		const deleted = await db
			.delete(spaceGroups)
			.where(eq(spaceGroups.id, id))
			.returning({ id: spaceGroups.id });
		return deleted.length > 0;
	},

	async deleteByPlaceId(db: Db, placeId: string): Promise<number> {
		const deleted = await db
			.delete(spaceGroups)
			.where(eq(spaceGroups.placeId, placeId))
			.returning({ id: spaceGroups.id });
		return deleted.length;
	},

	/** A space has at most one group, so this is zero or one group. */
	async getGroupsForSpace(db: Db, spaceId: string): Promise<SpaceGroup[]> {
		const [space] = await db
			.select({ groupId: spaces.groupId })
			.from(spaces)
			.where(eq(spaces.id, spaceId))
			.limit(1);
		const group = space?.groupId ? await this.getById(db, space.groupId) : null;
		return group ? [group] : [];
	},

	async addMember(db: Db, id: string, spaceId: string): Promise<SpaceGroup | null> {
		return this.addMembers(db, id, [spaceId]);
	},

	/** Joining a group leaves any previous one, since membership is one column. */
	async addMembers(db: Db, id: string, spaceIds: string[]): Promise<SpaceGroup | null> {
		const group = await row(db, id);
		if (!group) return null;
		if (spaceIds.length > 0) await join(db, group, spaceIds);
		return (await withMembers(db, [group]))[0] ?? null;
	},

	async removeMember(db: Db, id: string, spaceId: string): Promise<SpaceGroup | null> {
		const group = await row(db, id);
		if (!group) return null;
		await db
			.update(spaces)
			.set({ groupId: null })
			.where(and(eq(spaces.id, spaceId), eq(spaces.groupId, id)));
		return (await withMembers(db, [group]))[0] ?? null;
	},

	async setMembers(db: Db, id: string, spaceIds: string[]): Promise<SpaceGroup | null> {
		const group = await row(db, id);
		if (!group) return null;
		await db.batch([
			db
				.update(spaces)
				.set({ groupId: null })
				.where(and(eq(spaces.groupId, id), sql`NOT ${inList(spaces.id, spaceIds)}`)),
			join(db, group, spaceIds),
		]);
		return (await withMembers(db, [group]))[0] ?? null;
	},

	async removeSpaceFromAllGroups(db: Db, spaceId: string): Promise<number> {
		const cleared = await db
			.update(spaces)
			.set({ groupId: null })
			.where(and(eq(spaces.id, spaceId), isNotNull(spaces.groupId)))
			.returning({ id: spaces.id });
		return cleared.length;
	},
};
