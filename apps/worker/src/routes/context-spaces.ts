import type { Hono } from "hono";
import type { AppEnv } from "../app";
import { amenitiesRoutes } from "./amenities";
import { organizationStatsRoutes } from "./organization-stats";
import { qrCodesRoutes } from "./qr-codes";
import { spaceGroupsRoutes } from "./space-groups";
import { spaceTypesRoutes } from "./space-types";
import { spacesRoutes } from "./spaces";

export function register(app: Hono<AppEnv>): void {
	app.route("/api/spaces", spacesRoutes);
	app.route("/api/space-types", spaceTypesRoutes);
	app.route("/api/space-groups", spaceGroupsRoutes);
	app.route("/api/amenities", amenitiesRoutes);
	app.route("/api/qr-codes", qrCodesRoutes);
	app.route("/api/organization/stats", organizationStatsRoutes);
}
