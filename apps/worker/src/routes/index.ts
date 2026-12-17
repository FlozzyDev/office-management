import type { Hono } from "hono";
import type { AppEnv } from "../app";
import { calendarSyncRoutes } from "./calendar-sync";
import { register as registerMaps } from "./context-maps";
import { register as registerNotifications } from "./context-notifications";
import { register as registerPeople } from "./context-people";
import { register as registerReservations } from "./context-reservations";
import { register as registerSpaces } from "./context-spaces";
import { files } from "./files";
import { me } from "./me";
import { placesRoutes } from "./places";
import { settingsRoutes } from "./settings";

export function registerRoutes(app: Hono<AppEnv>): void {
	app.route("/api/me", me);
	app.route("/api/files", files);
	app.route("/api/places", placesRoutes);
	app.route("/api/settings", settingsRoutes);
	app.route("/api/admin/google-calendar-sync", calendarSyncRoutes);
	registerSpaces(app);
	registerMaps(app);
	registerPeople(app);
	registerNotifications(app);
	registerReservations(app);
}
