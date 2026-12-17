import type { Hono } from "hono";
import type { AppEnv } from "../app";
import { adminReservationsRoutes } from "./admin-reservations";
import { qrCheckinRoutes } from "./qr-checkin";
import { reservationsRoutes } from "./reservations";

export function register(app: Hono<AppEnv>): void {
	app.route("/api/reservations", reservationsRoutes);
	app.route("/api/qr-checkin", qrCheckinRoutes);
	app.route("/api/admin/reservations", adminReservationsRoutes);
}
