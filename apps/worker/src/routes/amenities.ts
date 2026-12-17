import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { audit } from "../lib/audit";
import { conflict, notFound } from "../lib/errors";
import { body, query } from "../lib/validate";
import { amenityRepository } from "../repos/amenities";

const CreateBody = z.object({
	name: z.string().trim().min(1),
	description: z.string().optional(),
});

export const amenitiesRoutes = new Hono<AppEnv>();

amenitiesRoutes.get("/", can("view_maps"), async (c) =>
	c.json(await amenityRepository.getAll(c.get("db"))),
);

amenitiesRoutes.get("/search", can("view_maps"), async (c) => {
	const { q } = query(c, z.object({ q: z.string().optional() }));
	return c.json(await amenityRepository.search(c.get("db"), q ?? ""));
});

amenitiesRoutes.get("/:id", can("view_maps"), async (c) => {
	const amenity = await amenityRepository.getById(c.get("db"), c.req.param("id"));
	if (!amenity) throw notFound("Amenity not found");
	return c.json(amenity);
});

// A lookup, sent as POST only because the id list can be long.
amenitiesRoutes.post("/by-ids", can("view_maps"), async (c) => {
	const { ids } = await body(c, z.object({ ids: z.array(z.string()) }));
	return c.json(await amenityRepository.getByIds(c.get("db"), ids));
});

amenitiesRoutes.post("/", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const data = await body(c, CreateBody);
	if (await amenityRepository.getByName(db, data.name))
		throw conflict("An amenity with this name already exists");
	const amenity = await amenityRepository.create(db, data);
	await audit(c, {
		action: "amenity.created",
		category: "places",
		resource: { type: "amenity", id: amenity._id, name: amenity.name },
	});
	return c.json(amenity, 201);
});

amenitiesRoutes.patch("/:id", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const data = await body(c, CreateBody.partial());
	if (data.name) {
		const same = await amenityRepository.getByName(db, data.name);
		if (same && same._id !== id) throw conflict("An amenity with this name already exists");
	}
	const amenity = await amenityRepository.update(db, id, data);
	if (!amenity) throw notFound("Amenity not found");
	await audit(c, {
		action: "amenity.updated",
		category: "places",
		resource: { type: "amenity", id, name: amenity.name },
	});
	return c.json(amenity);
});

amenitiesRoutes.delete("/:id", can("manage_spaces"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const amenity = await amenityRepository.getById(db, id);
	if (!amenity || !(await amenityRepository.delete(db, id))) throw notFound("Amenity not found");
	await audit(c, {
		action: "amenity.deleted",
		category: "places",
		resource: { type: "amenity", id, name: amenity.name },
	});
	return c.json({ success: true });
});
