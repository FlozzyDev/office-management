import { Hono } from "hono";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { notFound } from "../lib/errors";
import { spaceTypeRepository } from "../repos/space-types";

// Space types are fixed base data, so there are no write routes.
export const spaceTypesRoutes = new Hono<AppEnv>();

spaceTypesRoutes.get("/", can("view_maps"), async (c) =>
	c.json(await spaceTypeRepository.getAll(c.get("db"))),
);

spaceTypesRoutes.get("/:id", can("view_maps"), async (c) => {
	const spaceType = await spaceTypeRepository.getById(c.get("db"), c.req.param("id"));
	if (!spaceType) throw notFound("Space type not found");
	return c.json(spaceType);
});
