import { Hono } from "hono";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { organizationStats } from "../repos/organization-stats";

export const organizationStatsRoutes = new Hono<AppEnv>();

organizationStatsRoutes.get("/", can("view_admin"), async (c) =>
	c.json(await organizationStats(c.get("db"))),
);
