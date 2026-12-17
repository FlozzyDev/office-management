import type { SpaceType } from "@app/core-domain";
import { asc, eq } from "drizzle-orm";
import type { Db } from "../db";
import { spaceTypes } from "../db/schema";
import { inList } from "../lib/sql";

type Row = typeof spaceTypes.$inferSelect;

function toSpaceType(row: Row): SpaceType {
	return {
		_id: row.id,
		name: row.name,
		prefix: row.prefix,
		category: row.category,
		description: row.description,
		is_single_capacity: row.isSingleCapacity,
		is_reservable_default: row.isReservableDefault,
		booking_policy: (row.bookingPolicy ?? undefined) as SpaceType["booking_policy"],
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

// Space types are fixed base data; nothing here writes.
export const spaceTypeRepository = {
	async getAll(db: Db): Promise<SpaceType[]> {
		return (await db.select().from(spaceTypes).orderBy(asc(spaceTypes.id))).map(toSpaceType);
	},

	async getById(db: Db, id: string): Promise<SpaceType | null> {
		const [row] = await db.select().from(spaceTypes).where(eq(spaceTypes.id, id)).limit(1);
		return row ? toSpaceType(row) : null;
	},

	async getByIds(db: Db, ids: string[]): Promise<SpaceType[]> {
		if (ids.length === 0) return [];
		return (await db.select().from(spaceTypes).where(inList(spaceTypes.id, ids))).map(toSpaceType);
	},
};
