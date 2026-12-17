import type { Hono } from "hono";
import type { AppEnv } from "../app";
import {
	notificationConfigRoutes,
	notificationPreferencesRoutes,
	notificationsRoutes,
} from "./notifications";

export function register(app: Hono<AppEnv>): void {
	app.route("/api/notifications", notificationsRoutes);
	app.route("/api/me/notification-preferences", notificationPreferencesRoutes);
	app.route("/api/settings/notification-config", notificationConfigRoutes);
}
