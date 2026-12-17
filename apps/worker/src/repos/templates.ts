import type { IconTemplate, ObjectTemplate, SpaceVisualObject } from "@app/core-domain";
import { asc, eq } from "drizzle-orm";
import type { Db } from "../db";
import { iconTemplates, objectTemplates, spaceVisualObjects } from "../db/schema";

// Library art. Rows come from `syncLibrary`; nothing here writes.

function toSpaceVisual(row: typeof spaceVisualObjects.$inferSelect): SpaceVisualObject {
	return {
		_id: row.id,
		key: row.key,
		name: row.name,
		family: row.family,
		family_name: row.familyName,
		variant: row.variant,
		category: row.category as SpaceVisualObject["category"],
		order: row.order,
		space_type_id: row.spaceTypeId,
		svg_data: row.svgData,
		width: row.width,
		height: row.height,
		seat_anchor: { x: row.seatAnchorX, y: row.seatAnchorY },
		reservable_option: row.reservableOption,
		deprecated: row.deprecated ?? undefined,
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

function toObjectTemplate(row: typeof objectTemplates.$inferSelect): ObjectTemplate {
	return {
		_id: row.id,
		key: row.key,
		name: row.name,
		type: row.type,
		variant: row.variant ?? undefined,
		order: row.order ?? undefined,
		category: row.category as ObjectTemplate["category"],
		svg_data: row.svgData,
		width: row.width,
		height: row.height,
		reservable_option: row.reservableOption ?? undefined,
		themeable: row.themeable ?? undefined,
		seat_anchor:
			row.seatAnchorX !== null && row.seatAnchorY !== null
				? { x: row.seatAnchorX, y: row.seatAnchorY }
				: undefined,
		deprecated: row.deprecated ?? undefined,
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

function toIconTemplate(row: typeof iconTemplates.$inferSelect): IconTemplate {
	return {
		_id: row.id,
		key: row.key,
		name: row.name,
		category: row.category as IconTemplate["category"],
		svg_data: row.svgData ?? undefined,
		order: row.order ?? undefined,
		width: row.width,
		height: row.height,
		deprecated: row.deprecated ?? undefined,
		created_at: row.createdAt,
		updated_at: row.updatedAt,
	};
}

export const spaceVisualObjectRepository = {
	async getAll(db: Db): Promise<SpaceVisualObject[]> {
		const rows = await db
			.select()
			.from(spaceVisualObjects)
			.orderBy(asc(spaceVisualObjects.family), asc(spaceVisualObjects.order));
		return rows.map(toSpaceVisual);
	},

	async getById(db: Db, id: string): Promise<SpaceVisualObject | null> {
		const [row] = await db
			.select()
			.from(spaceVisualObjects)
			.where(eq(spaceVisualObjects.id, id))
			.limit(1);
		return row ? toSpaceVisual(row) : null;
	},
};

export const objectTemplateRepository = {
	async getAll(db: Db): Promise<ObjectTemplate[]> {
		const rows = await db
			.select()
			.from(objectTemplates)
			.orderBy(
				asc(objectTemplates.category),
				asc(objectTemplates.name),
				asc(objectTemplates.order),
			);
		return rows.map(toObjectTemplate);
	},

	async getById(db: Db, id: string): Promise<ObjectTemplate | null> {
		const [row] = await db
			.select()
			.from(objectTemplates)
			.where(eq(objectTemplates.id, id))
			.limit(1);
		return row ? toObjectTemplate(row) : null;
	},
};

export const iconTemplateRepository = {
	async getAll(db: Db): Promise<IconTemplate[]> {
		const rows = await db
			.select()
			.from(iconTemplates)
			.orderBy(asc(iconTemplates.category), asc(iconTemplates.name));
		return rows.map(toIconTemplate);
	},

	async getById(db: Db, id: string): Promise<IconTemplate | null> {
		const [row] = await db.select().from(iconTemplates).where(eq(iconTemplates.id, id)).limit(1);
		return row ? toIconTemplate(row) : null;
	},
};
