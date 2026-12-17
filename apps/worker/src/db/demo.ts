import { DEFAULT_WORKING_HOURS_CONFIG } from "@app/core-domain";
import { and, desc, eq, isNull } from "drizzle-orm";
import { generateKeyBetween, generateNKeysBetween } from "fractional-indexing";
import { importShellMap, loadShellImportContext } from "../services/floor-map";
import { ensureBaseData } from "./bootstrap";
import { newId } from "./ids";
import type { Db } from "./index";
import { syncLibrary } from "./library";
import maps from "./sample-maps.generated.json";
import { places, settings, traces } from "./schema";

export const SAMPLE_MAPS = maps as unknown as { name: string; map: unknown }[];

const SITE = "Demo Office";
const BUILDING = "Main Building";

export interface DemoSeedResult {
	site: { _id: string; name: string };
	building: { _id: string; name: string };
	floors: { _id: string; name: string; map: string; imported: boolean }[];
}

/**
 * Creates the demo site with one floor per sample map. Safe to run again: it
 * adds only what is missing and leaves a floor that already has a map alone.
 */
export async function seedDemo(db: Db, importedBy = "demo-seed"): Promise<DemoSeedResult> {
	await ensureBaseData(db);
	await syncLibrary(db);

	const live = await db
		.select({ id: places.id, name: places.name, type: places.type, parentId: places.parentId })
		.from(places)
		.where(isNull(places.deletedAt));
	const find = (type: string, name: string, parentId: string | null) =>
		live.find((p) => p.type === type && p.name === name && p.parentId === parentId)?.id;

	const inserts: (typeof places.$inferInsert)[] = [];
	let siteId = find("Site", SITE, null);
	if (!siteId) {
		const [org] = await db.select({ timezone: settings.timezone }).from(settings).limit(1);
		const [last] = await db
			.select({ orderKey: places.orderKey })
			.from(places)
			.where(isNull(places.parentId))
			.orderBy(desc(places.orderKey))
			.limit(1);
		siteId = newId();
		inserts.push({
			id: siteId,
			type: "Site",
			name: SITE,
			parentId: null,
			orderKey: generateKeyBetween(last?.orderKey ?? null, null),
			workingHoursConfig: { ...DEFAULT_WORKING_HOURS_CONFIG, timezone: org?.timezone ?? "UTC" },
		});
	}
	const [site] = inserts[0]
		? [inserts[0]]
		: await db.select().from(places).where(eq(places.id, siteId)).limit(1);
	const timezone = (site?.workingHoursConfig as { timezone?: string } | null)?.timezone ?? "UTC";
	const inherited = { timezone, inherits: true, exceptions: [] };

	let buildingId = find("Building", BUILDING, siteId);
	if (!buildingId) {
		buildingId = newId();
		inserts.push({
			id: buildingId,
			type: "Building",
			name: BUILDING,
			parentId: siteId,
			orderKey: generateKeyBetween(null, null),
			workingHoursConfig: inherited,
		});
	}

	const floors = SAMPLE_MAPS.map((sample, index) => {
		const name = `Floor ${index + 1}`;
		return { name, map: sample.name, id: find("Floor", name, buildingId), sample };
	});
	const missing = floors.filter((floor) => !floor.id);
	if (missing.length > 0) {
		const [last] = await db
			.select({ orderKey: places.orderKey })
			.from(places)
			.where(eq(places.parentId, buildingId))
			.orderBy(desc(places.orderKey))
			.limit(1);
		const keys = generateNKeysBetween(last?.orderKey ?? null, null, missing.length);
		for (const [index, floor] of missing.entries()) {
			floor.id = newId();
			inserts.push({
				id: floor.id,
				type: "Floor",
				name: floor.name,
				parentId: buildingId,
				orderKey: keys[index] as string,
				workingHoursConfig: inherited,
			});
		}
	}
	if (inserts.length > 0) {
		const statements = inserts.map((row) => db.insert(places).values(row));
		await db.batch(statements as [(typeof statements)[number], ...typeof statements]);
	}

	const drawn = new Set(
		(
			await db
				.select({ placeId: traces.placeId })
				.from(traces)
				.innerJoin(places, and(eq(places.id, traces.placeId), eq(places.parentId, buildingId)))
		).map((row) => row.placeId),
	);
	const context = await loadShellImportContext(db);
	if (Array.isArray(context)) throw new Error(context.join("; "));

	const result: DemoSeedResult["floors"] = [];
	for (const floor of floors) {
		const id = floor.id as string;
		const imported = !drawn.has(id);
		if (imported) {
			const done = await importShellMap(db, id, floor.sample.map, importedBy, context);
			if (done.status !== "imported")
				throw new Error(
					`Sample map ${floor.map}: ${done.status === "invalid" ? done.problems.join("; ") : done.status}`,
				);
		}
		result.push({ _id: id, name: floor.name, map: floor.map, imported });
	}
	return {
		site: { _id: siteId, name: SITE },
		building: { _id: buildingId, name: BUILDING },
		floors: result,
	};
}
