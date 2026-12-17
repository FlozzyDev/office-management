import {
	IconCategorySchema,
	OBJECT_TEMPLATE_SVG_MAX_LENGTH,
	ObjectCategorySchema,
	SpaceVisualCategorySchema,
	TEMPLATE_SVG_MAX_LENGTH,
} from "@app/core-domain";
import { type SQL, getTableColumns, sql } from "drizzle-orm";
import type { SQLiteTable } from "drizzle-orm/sqlite-core";
import { chunk, rowsPerInsert } from "../lib/sql";
import { SPACE_TYPE_IDS } from "./bootstrap";
import type { BatchItem } from "drizzle-orm/batch";
import type { Db } from "./index";
import items from "./library.generated.json";
import { iconTemplates, objectTemplates, spaceVisualObjects } from "./schema";

/** One entry of library.generated.json: a manifest item with its SVG inlined. */
export interface LibraryItem {
	id: string;
	key: string;
	kind: "space" | "object" | "icon";
	category: string;
	spaceType?: string;
	family: string;
	familyName: string;
	variant: string;
	name: string;
	order: number;
	width: number;
	height: number;
	reservableOption?: boolean;
	/** Seat positions in pixels from the piece centre. */
	nodeAnchors?: number[][];
	themeable?: boolean;
	svg: string;
}

export const LIBRARY = items as LibraryItem[];

type SpaceVisualRow = typeof spaceVisualObjects.$inferInsert;
type ObjectRow = typeof objectTemplates.$inferInsert;
type IconRow = typeof iconTemplates.$inferInsert;

export interface LibraryRows {
	spaceVisuals: SpaceVisualRow[];
	objects: ObjectRow[];
	icons: IconRow[];
}

function fail(item: LibraryItem, message: string): never {
	throw new Error(`Library item "${item.key}": ${message}`);
}

function seatAnchor(item: LibraryItem): { x: number; y: number } | undefined {
	const anchors = item.nodeAnchors;
	if (!anchors || anchors.length === 0) return undefined;
	if (anchors.length > 1) fail(item, "has more than one seat anchor; one piece is one seat");
	const [x, y] = anchors[0] as number[];
	if (!Number.isFinite(x) || !Number.isFinite(y)) fail(item, "seat anchor is not a number pair");
	return { x: x as number, y: y as number };
}

/** Checks every library item and turns it into a template row. Throws on the first bad item. */
export function buildLibraryRows(library: LibraryItem[] = LIBRARY): LibraryRows {
	const rows: LibraryRows = { spaceVisuals: [], objects: [], icons: [] };
	const seen = new Set<string>();
	const now = new Date();

	for (const item of library) {
		if (seen.has(item.key)) fail(item, "duplicate key");
		seen.add(item.key);
		for (const field of ["width", "height"] as const) {
			if (!Number.isFinite(item[field]) || item[field] <= 0)
				fail(item, `"${field}" must be a positive number of pixels`);
		}
		const limit = item.kind === "object" ? OBJECT_TEMPLATE_SVG_MAX_LENGTH : TEMPLATE_SVG_MAX_LENGTH;
		if (item.svg.length > limit) fail(item, `SVG is longer than ${limit} characters`);

		const order = Number.isInteger(item.order) && item.order >= 0 ? item.order : 0;
		const base = {
			id: item.id,
			key: item.key,
			category: item.category,
			order,
			svgData: item.svg,
			width: item.width,
			height: item.height,
			deprecated: null,
			createdAt: now,
			updatedAt: now,
		};
		const seat = seatAnchor(item);

		if (item.kind === "space") {
			if (!SpaceVisualCategorySchema.safeParse(item.category).success)
				fail(item, `unknown category "${item.category}"`);
			const spaceTypeId = SPACE_TYPE_IDS[item.spaceType as keyof typeof SPACE_TYPE_IDS];
			if (!spaceTypeId) fail(item, `unknown space type "${item.spaceType}"`);
			if (!seat) fail(item, "a space piece needs a seat anchor");
			rows.spaceVisuals.push({
				...base,
				name: item.name,
				family: item.family,
				familyName: item.familyName,
				variant: item.variant,
				spaceTypeId,
				seatAnchorX: seat.x,
				seatAnchorY: seat.y,
				reservableOption: item.reservableOption !== false,
			});
		} else if (item.kind === "object") {
			if (item.category === "Custom" || !ObjectCategorySchema.safeParse(item.category).success)
				fail(item, `unknown category "${item.category}"`);
			rows.objects.push({
				...base,
				name: item.familyName,
				type: item.family,
				variant: item.variant,
				reservableOption: item.reservableOption === true,
				themeable: item.themeable === true,
				seatAnchorX: seat?.x ?? null,
				seatAnchorY: seat?.y ?? null,
			});
		} else if (item.kind === "icon") {
			if (!IconCategorySchema.safeParse(item.category).success)
				fail(item, `unknown category "${item.category}"`);
			rows.icons.push({ ...base, name: item.name });
		} else {
			fail(item, `unknown kind "${String(item.kind)}"`);
		}
	}
	return rows;
}

/** Every column takes the new value on conflict, except the id, the key and the creation time. */
function takeNew(table: SQLiteTable): Record<string, SQL> {
	const set: Record<string, SQL> = {};
	for (const [field, column] of Object.entries(getTableColumns(table))) {
		if (field === "id" || field === "key" || field === "createdAt") continue;
		set[field] = sql`excluded.${sql.identifier(column.name)}`;
	}
	return set;
}

export interface LibrarySyncResult {
	spaceVisuals: number;
	objects: number;
	icons: number;
}

/**
 * Loads the library into the three template tables in one batch. Rows are
 * matched by key, so ids never change; a template that left the library stays,
 * marked deprecated, because floors may still use it.
 */
export async function syncLibrary(
	db: Db,
	library: LibraryItem[] = LIBRARY,
): Promise<LibrarySyncResult> {
	const rows = buildLibraryRows(library);
	const statements: BatchItem<"sqlite">[] = [];

	const upsert = <
		T extends typeof spaceVisualObjects | typeof objectTemplates | typeof iconTemplates,
	>(
		table: T,
		values: T["$inferInsert"][],
	) => {
		const columns = Object.keys(getTableColumns(table)).length;
		for (const part of chunk(values, rowsPerInsert(columns))) {
			statements.push(
				db
					.insert(table as typeof iconTemplates)
					.values(part as IconRow[])
					.onConflictDoUpdate({ target: table.key, set: takeNew(table) }),
			);
		}
		const keys = JSON.stringify(values.map((v) => v.key));
		statements.push(
			db
				.update(table as typeof iconTemplates)
				.set({ deprecated: true })
				.where(sql`${table.key} NOT IN (SELECT value FROM json_each(${keys}))`),
		);
	};
	upsert(spaceVisualObjects, rows.spaceVisuals);
	upsert(objectTemplates, rows.objects);
	upsert(iconTemplates, rows.icons);

	await db.batch(statements as [BatchItem<"sqlite">, ...BatchItem<"sqlite">[]]);
	return {
		spaceVisuals: rows.spaceVisuals.length,
		objects: rows.objects.length,
		icons: rows.icons.length,
	};
}
