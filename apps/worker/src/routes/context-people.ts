import type { Hono } from "hono";
import type { AppEnv } from "../app";
import { auditLogsRoutes } from "./audit-logs";
import { avatarPresetsRoutes } from "./avatar-presets";
import { rolesRoutes } from "./roles";
import { userDepartmentsRoutes } from "./user-departments";
import { userGroupsRoutes } from "./user-groups";
import { usersRoutes } from "./users";
import { usersImportRoutes } from "./users-import";

export function register(app: Hono<AppEnv>): void {
	app.route("/api/users/import", usersImportRoutes);
	app.route("/api/users", usersRoutes);
	app.route("/api/roles", rolesRoutes);
	app.route("/api/user-groups", userGroupsRoutes);
	app.route("/api/user-departments", userDepartmentsRoutes);
	app.route("/api/avatar-presets", avatarPresetsRoutes);
	app.route("/api/audit-logs", auditLogsRoutes);
}
