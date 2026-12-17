import type { Amenity, CreateAmenityInput, UpdateAmenityInput } from "@app/core-domain";
import { asc, eq, sql } from "drizzle-orm";
import type { Db } from "../db";
import { amenities } from "../db/schema";
import { inList, likePattern } from "../lib/sql";

type Row = typeof amenities.$inferSelect;

function toAmenity(row: Row): Amenity {
	return {
		_id: row.id,
		name: row.name,
		description: row.description,
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

export const amenityRepository = {
	async getAll(db: Db): Promise<Amenity[]> {
		// Ids made in the same second do not sort by creation, so the list is by name.
		const rows = await db.select().from(amenities).orderBy(asc(amenities.name), asc(amenities.id));
		return rows.map(toAmenity);
	},

	async getById(db: Db, id: string): Promise<Amenity | null> {
		const [row] = await db.select().from(amenities).where(eq(amenities.id, id)).limit(1);
		return row ? toAmenity(row) : null;
	},

	async getByIds(db: Db, ids: string[]): Promise<Amenity[]> {
		if (ids.length === 0) return [];
		return (await db.select().from(amenities).where(inList(amenities.id, ids))).map(toAmenity);
	},

	async getByName(db: Db, name: string): Promise<Amenity | null> {
		const [row] = await db
			.select()
			.from(amenities)
			.where(sql`lower(${amenities.name}) = ${name.trim().toLowerCase()}`)
			.limit(1);
		return row ? toAmenity(row) : null;
	},

	async create(db: Db, data: CreateAmenityInput): Promise<Amenity> {
		const [row] = await db
			.insert(amenities)
			.values({ name: data.name, description: data.description ?? "" })
			.returning();
		return toAmenity(row as Row);
	},

	async update(db: Db, id: string, data: UpdateAmenityInput): Promise<Amenity | null> {
		const patch: Partial<typeof amenities.$inferInsert> = {};
		if (data.name !== undefined) patch.name = data.name;
		if (data.description !== undefined) patch.description = data.description;
		if (Object.keys(patch).length === 0) return this.getById(db, id);
		const [row] = await db.update(amenities).set(patch).where(eq(amenities.id, id)).returning();
		return row ? toAmenity(row) : null;
	},

	/** Links to spaces go with the amenity (cascade). */
	async delete(db: Db, id: string): Promise<boolean> {
		const deleted = await db
			.delete(amenities)
			.where(eq(amenities.id, id))
			.returning({ id: amenities.id });
		return deleted.length > 0;
	},

	async search(db: Db, term: string): Promise<Amenity[]> {
		const rows = await db
			.select()
			.from(amenities)
			.where(sql`${amenities.name} LIKE ${likePattern(term)} ESCAPE '\\'`)
			.orderBy(asc(amenities.name));
		return rows.map(toAmenity);
	},
};
