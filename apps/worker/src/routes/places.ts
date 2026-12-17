import {
	DateExceptionSchema,
	FLOOR_HOURS_ERROR,
	PlaceTypeSchema,
	WorkingHoursConfigSchema,
	isFloorHoursOverride,
} from "@app/core-domain";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { audit, buildChanges } from "../lib/audit";
import { HttpError, badRequest, conflict, notFound } from "../lib/errors";
import { deleteFileByUrl, putFile, readImage } from "../lib/files";
import { isValidTimezone } from "../lib/time";
import { body, query } from "../lib/validate";
import { placeRepository } from "../repos/places";

const PLACE_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

const HoursBody = WorkingHoursConfigSchema;

const CreateBody = z.object({
	name: z.string().min(1),
	type: PlaceTypeSchema,
	parent_id: z.string().nullable(),
	display_picture: z.string().nullable().optional(),
	is_hidden: z.boolean().optional(),
	is_available: z.boolean().optional(),
	is_24_hour: z.boolean().optional(),
	space_type_policies: z.record(z.string(), z.any()).optional(),
	working_hours_config: HoursBody.optional(),
});

const UpdateBody = CreateBody.omit({ type: true, parent_id: true }).partial();

const PARENT_TYPE = { Site: null, Building: "Site", Floor: "Building" } as const;

function checkTimezone(config: { timezone?: string } | undefined): void {
	if (config?.timezone && !isValidTimezone(config.timezone)) throw badRequest("Unknown timezone");
}

export const placesRoutes = new Hono<AppEnv>();

placesRoutes.get("/", can("view_maps"), async (c) => {
	const { type } = query(c, z.object({ type: PlaceTypeSchema.optional() }));
	const db = c.get("db");
	return c.json(
		type ? await placeRepository.getByType(db, type) : await placeRepository.getAll(db),
	);
});

placesRoutes.get("/:id", can("view_maps"), async (c) => {
	const place = await placeRepository.getById(c.get("db"), c.req.param("id"));
	if (!place) throw notFound("Place not found");
	return c.json(place);
});

placesRoutes.get("/:id/children", can("view_maps"), async (c) =>
	c.json(await placeRepository.getChildren(c.get("db"), c.req.param("id"))),
);

placesRoutes.get("/:id/hierarchy", can("view_maps"), async (c) =>
	c.json(await placeRepository.getHierarchy(c.get("db"), c.req.param("id"))),
);

placesRoutes.get("/:id/working-hours", can("view_maps"), async (c) =>
	c.json(await placeRepository.getEffectiveWorkingHours(c.get("db"), c.req.param("id"))),
);

placesRoutes.post("/", can("manage_places"), async (c) => {
	const db = c.get("db");
	const data = await body(c, CreateBody);
	if (data.type === "Floor" && isFloorHoursOverride(data.working_hours_config)) {
		throw new HttpError(422, FLOOR_HOURS_ERROR);
	}
	checkTimezone(data.working_hours_config);

	const expected = PARENT_TYPE[data.type];
	if (expected === null) {
		if (data.parent_id !== null) throw badRequest("A site has no parent");
	} else {
		const parent = data.parent_id ? await placeRepository.getById(db, data.parent_id) : null;
		if (!parent || parent.type !== expected)
			throw badRequest(`A ${data.type.toLowerCase()} belongs to a ${expected.toLowerCase()}`);
	}

	const place = await placeRepository.create(db, data);
	await audit(c, {
		action: "place.created",
		category: "places",
		resource: { type: "place", id: place._id, name: place.name },
	});
	return c.json(place, 201);
});

placesRoutes.patch("/:id", can("manage_places"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const data = await body(c, UpdateBody);
	const before = await placeRepository.getById(db, id);
	if (!before) throw notFound("Place not found");
	if (before.type === "Floor" && isFloorHoursOverride(data.working_hours_config)) {
		throw new HttpError(422, FLOOR_HOURS_ERROR);
	}
	checkTimezone(data.working_hours_config);
	const place = await placeRepository.update(db, id, data);
	if (!place) throw notFound("Place not found");
	await audit(c, {
		action: "place.updated",
		category: "places",
		resource: { type: "place", id: place._id, name: place.name },
		changes: buildChanges(before as Record<string, unknown>, place as Record<string, unknown>, [
			"name",
			"is_hidden",
			"is_available",
			"display_picture",
		]),
	});
	return c.json(place);
});

placesRoutes.post("/:id/image", can("manage_places"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const form = await c.req.parseBody();
	const image = await readImage(form.file, PLACE_IMAGE_MAX_BYTES);
	const place = await placeRepository.getById(db, id);
	if (!place) throw notFound("Place not found");
	const url = await putFile(c.env, `places/${id}`, image);
	await placeRepository.update(db, id, { display_picture: url });
	await audit(c, {
		action: "place.updated",
		category: "places",
		resource: { type: "place", id, name: place.name },
	});
	return c.json({ url });
});

placesRoutes.delete("/:id/image", can("manage_places"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const place = await placeRepository.getById(db, id);
	if (!place) throw notFound("Place not found");
	if (!place.display_picture) throw notFound("Place has no display picture.");
	await deleteFileByUrl(c.env, place.display_picture);
	await placeRepository.update(db, id, { display_picture: null });
	await audit(c, {
		action: "place.updated",
		category: "places",
		resource: { type: "place", id, name: place.name },
	});
	return c.json({ success: true });
});

placesRoutes.put("/:id/working-hours", can("manage_places"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const data = await body(c, HoursBody.partial());
	const current = await placeRepository.getById(db, id);
	if (!current) throw notFound("Place not found");
	if (current.type === "Floor" && isFloorHoursOverride(data))
		throw new HttpError(422, FLOOR_HOURS_ERROR);
	checkTimezone(data);
	const place = await placeRepository.updateWorkingHoursConfig(db, id, data);
	if (!place) throw notFound("Place not found");
	await audit(c, {
		action: "place.updated",
		category: "places",
		resource: { type: "place", id, name: place.name },
	});
	return c.json(place);
});

placesRoutes.post("/:id/exceptions", can("manage_places"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const data = await body(c, DateExceptionSchema);
	const current = await placeRepository.getById(db, id);
	if (!current) throw notFound("Place not found");
	if (current.type === "Floor") throw new HttpError(422, FLOOR_HOURS_ERROR);
	const place = await placeRepository.addException(db, id, data);
	await audit(c, {
		action: "place.updated",
		category: "places",
		resource: { type: "place", id, name: current.name },
	});
	return c.json(place, 201);
});

placesRoutes.delete("/:id/exceptions/:date", can("manage_places"), async (c) => {
	const place = await placeRepository.removeException(
		c.get("db"),
		c.req.param("id"),
		c.req.param("date"),
	);
	if (!place) throw notFound("Place not found");
	await audit(c, {
		action: "place.updated",
		category: "places",
		resource: { type: "place", id: place._id, name: place.name },
	});
	return c.json(place);
});

placesRoutes.patch("/:id/reposition", can("manage_places"), async (c) => {
	const { newPosition } = await body(c, z.object({ newPosition: z.number().int().min(1) }));
	const place = await placeRepository.reposition(c.get("db"), c.req.param("id"), newPosition);
	if (!place) throw badRequest("Invalid position or place not found");
	return c.json(place);
});

placesRoutes.delete("/:id", can("manage_places"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const place = await placeRepository.getById(db, id);
	if (!place) throw notFound("Place not found");
	if (await placeRepository.hasChildren(db, id))
		throw conflict("Delete the places inside this one first");
	if (await placeRepository.hasLiveSpaces(db, id))
		throw conflict("Delete the spaces on this floor first");
	await placeRepository.delete(db, id);
	await audit(c, {
		action: "place.deleted",
		category: "places",
		resource: { type: "place", id, name: place.name },
	});
	return c.json({ success: true });
});
