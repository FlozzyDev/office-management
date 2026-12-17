import { MAP_RECORD_KINDS, type MapCommitSummary } from "@app/core-domain";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { seedDemo } from "../db/demo";
import { floorRoom } from "../do/floor-room";
import { syncLibrary } from "../db/library";
import { type AuditChange, audit } from "../lib/audit";
import { badRequest, notFound } from "../lib/errors";
import { deleteFileByUrl, putFile, readImage } from "../lib/files";
import { imageSize } from "../lib/image-size";
import { body } from "../lib/validate";
import {
	floorIconRepository,
	floorLabelRepository,
	floorMapRepository,
	floorObjectRepository,
	layoutRepository,
	traceRepository,
} from "../repos/floor-map";
import { placeRepository } from "../repos/places";
import {
	iconTemplateRepository,
	objectTemplateRepository,
	spaceVisualObjectRepository,
} from "../repos/templates";
import type { DeletedSpaceResult } from "../services/floor-map";
import { notifySpaceDeleted } from "../services/reservations/space-deleted";
import { getFloorDeletionImpact } from "../services/space-deletion";

const FLOORPLAN_MAX_BYTES = 10 * 1024 * 1024;
const MAP_FILE_MAX_BYTES = 5 * 1024 * 1024;

/** The audit entry's changes: one line per kind that was touched. */
function summaryChanges(summary: MapCommitSummary): AuditChange[] {
	const changes: AuditChange[] = [];
	for (const kind of MAP_RECORD_KINDS) {
		const counts = summary[kind];
		if (counts.created + counts.updated + counts.deleted > 0)
			changes.push({ field: kind, from: undefined, to: counts });
	}
	if (summary.cancelledReservations > 0)
		changes.push({
			field: "cancelledReservations",
			from: undefined,
			to: summary.cancelledReservations,
		});
	return changes;
}

async function floorOr404(c: { get: (key: "db") => AppEnv["Variables"]["db"] }, id: string) {
	const place = await placeRepository.getById(c.get("db"), id);
	if (!place || place.type !== "Floor") throw notFound("Floor not found");
	return place;
}

// One floor's map as a whole: its trace, the default layout's positions and
// its spaces, objects, icons and labels. The Map Builder saves through PUT.
export const mapsRoutes = new Hono<AppEnv>();

mapsRoutes.get("/:floorId", can("view_maps"), async (c) => {
	const floor = await floorMapRepository.load(c.get("db"), c.req.param("floorId"));
	if (!floor) throw notFound("Floor not found");
	return c.json(floor);
});

// A list in the body, because a save can drop more ids than a query string holds.
mapsRoutes.post("/:floorId/deletion-impact", can("manage_places"), async (c) => {
	const { space_ids } = await body(c, z.object({ space_ids: z.array(z.string()) }));
	return c.json(await getFloorDeletionImpact(c.get("db"), c.req.param("floorId"), space_ids));
});

function deletedForNotice(deleted: DeletedSpaceResult[]) {
	return deleted.map((s) => ({ name: s.label, reservationIds: s.reservationIds }));
}

mapsRoutes.put("/:floorId", can("manage_places"), async (c) => {
	const db = c.get("db");
	const floorId = c.req.param("floorId");
	let raw: unknown;
	try {
		raw = await c.req.json();
	} catch {
		throw badRequest("Body must be JSON");
	}

	const result = await floorRoom(c.env, floorId).commitMap(floorId, raw, c.get("actor").user.id);
	if (result.status === "not_found") throw notFound("Floor not found");
	if (result.status === "invalid") {
		// The Map Builder reads the reasons from this shape.
		return c.json(
			{
				error: {
					code: "invalid_map",
					message: "The map was not saved",
					details: result.issues,
				},
			},
			400,
		);
	}

	await notifySpaceDeleted({ db, env: c.env }, deletedForNotice(result.deletedSpaces));
	const place = await placeRepository.getById(db, floorId);
	await audit(c, {
		action: "map.saved",
		category: "places",
		resource: { type: "floor", id: floorId, name: place?.name },
		changes: summaryChanges(result.summary),
	});
	return c.json({ floor: await floorMapRepository.load(db, floorId), summary: result.summary });
});

// Replaces the floor with a map.json. The body is the map itself, or { map }.
mapsRoutes.post("/:floorId/import", can("manage_places"), async (c) => {
	const db = c.get("db");
	const floorId = c.req.param("floorId");
	const text = await c.req.text();
	if (text.length > MAP_FILE_MAX_BYTES)
		throw badRequest("The map file is too large. Maximum size is 5MB.");
	let map: unknown;
	try {
		map = JSON.parse(text);
	} catch {
		throw badRequest("The map file is not valid JSON.");
	}
	const wrapped = map as { format?: unknown; map?: unknown } | null;
	if (wrapped && typeof wrapped === "object" && wrapped.format === undefined && wrapped.map)
		map = wrapped.map;

	const result = await floorRoom(c.env, floorId).importMap(floorId, map, c.get("actor").user.id);
	if (result.status === "not_found") throw notFound("Floor not found");
	if (result.status === "invalid") throw badRequest("The map cannot be imported.", result.problems);

	for (const url of result.orphanedImageUrls) await deleteFileByUrl(c.env, url);
	await notifySpaceDeleted({ db, env: c.env }, deletedForNotice(result.deletedSpaces));
	const place = await placeRepository.getById(db, floorId);
	await audit(c, {
		action: "map.imported",
		category: "places",
		resource: { type: "floor", id: floorId, name: place?.name },
		changes: summaryChanges(result.summary),
	});
	return c.json({
		floor: await floorMapRepository.load(db, floorId),
		ids: result.ids,
		summary: result.summary,
	});
});

export const tracesRoutes = new Hono<AppEnv>();

tracesRoutes.get("/by-place/:placeId", can("view_maps"), async (c) => {
	const trace = await traceRepository.getByPlaceId(c.get("db"), c.req.param("placeId"));
	// The map viewer reads a floor with no trace from a 200 with this body.
	return c.json(trace ?? { error: "Trace not found" });
});

// The floor plan picture is stored on its own, not as part of a map save.
tracesRoutes.post("/by-place/:placeId/floorplan", can("manage_places"), async (c) => {
	const db = c.get("db");
	const placeId = c.req.param("placeId");
	const form = await c.req.parseBody();
	const image = await readImage(form.file, FLOORPLAN_MAX_BYTES);
	const place = await floorOr404(c, placeId);

	// The browser may send the size; otherwise it is read from the file header.
	const sent = (name: string) => {
		const value = Number(form[name]);
		return Number.isFinite(value) && value > 0 ? value : null;
	};
	const header = imageSize(image.bytes, image.contentType);
	const width = sent("naturalWidth") ?? header?.width ?? null;
	const height = sent("naturalHeight") ?? header?.height ?? null;

	const url = await putFile(c.env, `floorplans/${placeId}`, image);
	await traceRepository.setBackgroundImage(db, placeId, { url, width, height });
	await audit(c, {
		action: "trace.updated",
		category: "places",
		resource: { type: "floor", id: placeId, name: place.name },
	});
	return c.json({ url, naturalWidth: width, naturalHeight: height });
});

tracesRoutes.delete("/by-place/:placeId/floorplan", can("manage_places"), async (c) => {
	const db = c.get("db");
	const placeId = c.req.param("placeId");
	const trace = await traceRepository.getByPlaceId(db, placeId);
	if (!trace?.background_image_url) throw notFound("No floorplan image found");
	await deleteFileByUrl(c.env, trace.background_image_url);
	await traceRepository.clearBackgroundImage(db, placeId);
	await audit(c, {
		action: "trace.updated",
		category: "places",
		resource: { type: "floor", id: placeId },
	});
	return c.json({ success: true });
});

export const layoutsRoutes = new Hono<AppEnv>();

layoutsRoutes.get("/by-floor/:floorId/default", can("view_maps"), async (c) => {
	const floorId = c.req.param("floorId");
	await floorOr404(c, floorId);
	return c.json(await layoutRepository.ensureDefaultLayout(c.get("db"), floorId));
});

export const floorObjectsRoutes = new Hono<AppEnv>();
floorObjectsRoutes.get("/by-floor/:floorId", can("view_maps"), async (c) =>
	c.json(await floorObjectRepository.getByFloorId(c.get("db"), c.req.param("floorId"))),
);

export const floorIconsRoutes = new Hono<AppEnv>();
floorIconsRoutes.get("/by-floor/:floorId", can("view_maps"), async (c) =>
	c.json(await floorIconRepository.getByFloorId(c.get("db"), c.req.param("floorId"))),
);

export const floorLabelsRoutes = new Hono<AppEnv>();
floorLabelsRoutes.get("/by-floor/:floorId", can("view_maps"), async (c) =>
	c.json(await floorLabelRepository.getByFloorId(c.get("db"), c.req.param("floorId"))),
);

// Library art is read-only: it is loaded from library/ by `syncLibrary`.
function templateRoutes<T>(
	what: string,
	repo: {
		getAll: (db: AppEnv["Variables"]["db"]) => Promise<T[]>;
		getById: (db: AppEnv["Variables"]["db"], id: string) => Promise<T | null>;
	},
) {
	const routes = new Hono<AppEnv>();
	routes.get("/", can("view_maps"), async (c) => c.json(await repo.getAll(c.get("db"))));
	routes.get("/:id", can("view_maps"), async (c) => {
		const template = await repo.getById(c.get("db"), c.req.param("id"));
		if (!template) throw notFound(`${what} not found`);
		return c.json(template);
	});
	return routes;
}

export const spaceVisualObjectsRoutes = templateRoutes(
	"Space visual object",
	spaceVisualObjectRepository,
);
export const objectTemplatesRoutes = templateRoutes("Object template", objectTemplateRepository);
export const iconTemplatesRoutes = templateRoutes("Icon template", iconTemplateRepository);

export const mapSetupRoutes = new Hono<AppEnv>();

mapSetupRoutes.post("/sync-library", can("manage_organization"), async (c) => {
	const result = await syncLibrary(c.get("db"));
	await audit(c, {
		action: "library.synced",
		category: "organization",
		resource: { type: "library" },
	});
	return c.json(result);
});

mapSetupRoutes.post("/demo", can("manage_organization"), async (c) => {
	const result = await seedDemo(c.get("db"), c.get("actor").user.id);
	await audit(c, {
		action: "demo.seeded",
		category: "organization",
		resource: { type: "place", id: result.site._id, name: result.site.name },
	});
	return c.json(result);
});
