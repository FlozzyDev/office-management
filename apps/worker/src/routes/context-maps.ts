import type { Hono } from "hono";
import type { AppEnv } from "../app";
import {
	floorIconsRoutes,
	floorLabelsRoutes,
	floorObjectsRoutes,
	iconTemplatesRoutes,
	layoutsRoutes,
	mapSetupRoutes,
	mapsRoutes,
	objectTemplatesRoutes,
	spaceVisualObjectsRoutes,
	tracesRoutes,
} from "./maps";

export function register(app: Hono<AppEnv>): void {
	app.route("/api/maps", mapsRoutes);
	app.route("/api/traces", tracesRoutes);
	app.route("/api/layouts", layoutsRoutes);
	app.route("/api/floor-objects", floorObjectsRoutes);
	app.route("/api/floor-icons", floorIconsRoutes);
	app.route("/api/floor-labels", floorLabelsRoutes);
	app.route("/api/space-visual-objects", spaceVisualObjectsRoutes);
	app.route("/api/object-templates", objectTemplatesRoutes);
	app.route("/api/icon-templates", iconTemplatesRoutes);
	app.route("/api/setup", mapSetupRoutes);
}
