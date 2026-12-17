import type { Role } from "@app/core-domain";
import { z } from "zod";
import { type Actor, hasPermission } from "../auth/middleware";
import { newId } from "../db/ids";
import type { users } from "../db/schema";
import { CsvError, parseCsv, toCsv } from "../lib/csv";
import { badRequest, forbidden } from "../lib/errors";
import type { ImportContext, ImportWrites } from "../repos/user-imports";
import { toRole } from "../repos/roles";
import { mayAssignRole } from "./role-rules";

export const IMPORT_COLUMNS = [
	"email",
	"first_name",
	"last_name",
	"name",
	"title",
	"department",
	"groups",
	"role",
	"manager_email",
	"site",
	"building",
	"employee_id",
	"cost_center",
	"phone",
] as const;
type Column = (typeof IMPORT_COLUMNS)[number];

export const MAX_BYTES = 1024 * 1024;
export const MAX_ROWS = 2000;
export const PREVIEW_MINUTES = 30;

const MAX_LENGTH: Record<Column, number> = {
	email: 254,
	first_name: 100,
	last_name: 100,
	name: 200,
	title: 200,
	department: 200,
	groups: 1000,
	role: 100,
	manager_email: 254,
	site: 200,
	building: 200,
	employee_id: 100,
	cost_center: 100,
	phone: 50,
};

export const ImportOptionsSchema = z
	.object({
		reactivate: z.boolean().default(false),
		groups_mode: z.enum(["replace", "add"]).default("replace"),
		create_departments: z.boolean().default(false),
		create_groups: z.boolean().default(false),
	})
	.default({});
export type ImportOptions = z.infer<typeof ImportOptionsSchema>;

export type ImportAction = "create" | "update" | "unchanged" | "skip" | "error";

export interface ImportRowResult {
	row: number;
	email: string;
	action: ImportAction;
	changes: Record<string, { from: unknown; to: unknown }>;
	errors: string[];
	warnings: string[];
}

export interface ImportSummary {
	rows: number;
	create: number;
	update: number;
	unchanged: number;
	skip: number;
	error: number;
}

export interface ParsedFile {
	headers: Column[];
	rows: { line: number; cells: string[] }[];
}

type UserRow = typeof users.$inferSelect;
type UserInsert = typeof users.$inferInsert;

interface PlannedRow extends ImportRowResult {
	userId: string;
	isNew: boolean;
	set: Partial<UserInsert>;
	/** Final group ids to hold, when the row changes them. */
	groupIds?: string[];
	clearGroups: boolean;
	/** Manager email to set, null to clear, undefined to leave. */
	manager?: string | null;
}

export interface ImportPlan {
	rows: PlannedRow[];
	summary: ImportSummary;
	newDepartments: { id: string; name: string }[];
	newGroups: { id: string; name: string }[];
}

const Email = z.string().email();
const key = (value: string) => value.trim().toLowerCase();

/** Reads the CSV text into rows. File-level problems are 400 errors. */
export function parseImportFile(csv: string): ParsedFile {
	if (new TextEncoder().encode(csv).length > MAX_BYTES)
		throw badRequest("too_large", { max_bytes: MAX_BYTES });
	let records: ReturnType<typeof parseCsv>;
	try {
		records = parseCsv(csv);
	} catch (err) {
		if (err instanceof CsvError)
			throw badRequest("invalid_csv", { line: err.line, message: err.message });
		throw err;
	}
	const header = records[0];
	if (!header) throw badRequest("empty_file");
	const headers = header.cells.map(key);
	const unknown = headers.filter((h) => !(IMPORT_COLUMNS as readonly string[]).includes(h));
	if (unknown.length > 0) throw badRequest("unknown_column", { columns: unknown });
	const repeated = headers.filter((h, i) => headers.indexOf(h) !== i);
	if (repeated.length > 0) throw badRequest("duplicate_column", { columns: repeated });
	if (!headers.includes("email")) throw badRequest("missing_email_column");
	const rows = records
		.slice(1)
		.filter((r) => r.cells.some((c) => c.trim() !== ""))
		.map((r) => ({ line: r.line, cells: r.cells.map((c) => c.trim()) }));
	if (rows.length > MAX_ROWS)
		throw badRequest("too_many_rows", { rows: rows.length, max_rows: MAX_ROWS });
	return { headers: headers as Column[], rows };
}

export function importEmails(file: ParsedFile): string[] {
	const at = file.headers.indexOf("email");
	return [...new Set(file.rows.map((r) => key(r.cells[at] ?? "")).filter(Boolean))];
}

export function templateCsv(): string {
	return toCsv([[...IMPORT_COLUMNS]]);
}

/** A short stable hash of a row's outcome, to tell whether it changed. */
export function fingerprint(row: ImportRowResult): string {
	const text = `${row.action}|${JSON.stringify(row.changes)}|${row.errors.join(",")}`;
	let h = 0x811c9dc5;
	for (let i = 0; i < text.length; i++) {
		h ^= text.charCodeAt(i);
		h = Math.imul(h, 0x01000193);
	}
	return (h >>> 0).toString(16);
}

function summarize(rows: ImportRowResult[]): ImportSummary {
	const summary: ImportSummary = {
		rows: rows.length,
		create: 0,
		update: 0,
		unchanged: 0,
		skip: 0,
		error: 0,
	};
	for (const row of rows) summary[row.action]++;
	return summary;
}

function sameSet(a: string[], b: string[]): boolean {
	if (a.length !== b.length) return false;
	const set = new Set(a);
	return b.every((v) => set.has(v));
}

/**
 * Works out what each row would do against the given snapshot of the
 * database. Pure: the same file and snapshot always give the same plan.
 */
export function planImport(
	file: ParsedFile,
	ctx: ImportContext,
	options: ImportOptions,
	actor: Actor,
	/** Fingerprints from the preview, in row order, when applying. */
	previewed?: string[],
): ImportPlan {
	const column = new Map(file.headers.map((h, i) => [h, i]));
	const has = (name: Column) => column.has(name);
	const groupsAt = column.get("groups");
	if (
		groupsAt !== undefined &&
		!hasPermission(actor, "manage_user_groups") &&
		file.rows.some((r) => (r.cells[groupsAt] ?? "") !== "")
	)
		throw forbidden("groups_not_allowed");

	const rolesById = new Map(ctx.roles.map((r) => [r.id, toRole(r)]));
	const rolesByName = new Map([...rolesById.values()].map((r) => [key(r.name), r]));
	const defaultRole = [...rolesById.values()].find((r) => r.isDefault);

	const departmentsById = new Map(ctx.departments.map((d) => [d.id, d]));
	const departmentsByName = new Map<string, { id: string; name: string }>();
	for (const d of ctx.departments)
		if (!departmentsByName.has(key(d.name))) departmentsByName.set(key(d.name), d);
	const groupsById = new Map(ctx.groups.map((g) => [g.id, g]));
	const groupsByName = new Map(ctx.groups.map((g) => [key(g.name), g]));
	const newDepartments = new Map<string, { id: string; name: string }>();
	const newGroups = new Map<string, { id: string; name: string }>();

	const placesById = new Map(ctx.places.map((p) => [p.id, p]));
	const sites = ctx.places.filter((p) => p.type === "Site");
	const buildings = ctx.places.filter((p) => p.type === "Building");
	const usable = (p: { isHidden: boolean; isAvailable: boolean }) => p.isAvailable && !p.isHidden;
	const firstBuilding = (siteId: string) =>
		buildings.find((b) => b.parentId === siteId && usable(b))?.id;
	const autoSite = sites.find(usable)?.id;

	// A live user wins over a deleted one with the same email.
	const existingByEmail = new Map<string, UserRow>();
	for (const u of ctx.existing) {
		const current = existingByEmail.get(u.email);
		if (!current || current.status === "deleted") existingByEmail.set(u.email, u);
	}
	const directoryById = new Map(ctx.directory.map((u) => [u.id, u]));
	const directoryByEmail = new Map(ctx.directory.map((u) => [u.email, u]));

	const emailAt = column.get("email") as number;
	const seen = new Map<string, number>();
	for (const r of file.rows) {
		const email = key(r.cells[emailAt] ?? "");
		seen.set(email, (seen.get(email) ?? 0) + 1);
	}

	const planned: PlannedRow[] = [];
	const usedDepartments = new Map<PlannedRow, string>();
	const usedGroups = new Map<PlannedRow, string[]>();
	const managerCells = new Map<PlannedRow, string>();

	for (const record of file.rows) {
		const cell = (name: Column) => record.cells[column.get(name) ?? -1] ?? "";
		const email = key(cell("email"));
		const existing = existingByEmail.get(email);
		const row: PlannedRow = {
			row: record.line,
			email,
			action: "error",
			changes: {},
			errors: [],
			warnings: [],
			userId: existing?.id ?? newId(),
			isNew: !existing,
			set: {},
			clearGroups: false,
		};
		planned.push(row);
		const fail = (code: string) => {
			if (!row.errors.includes(code)) row.errors.push(code);
		};

		if (!Email.safeParse(email).success) fail("invalid_email");
		else if ((seen.get(email) ?? 0) > 1) fail("duplicate_in_file");
		for (const name of file.headers) if (cell(name).length > MAX_LENGTH[name]) fail("too_long");
		if (record.cells.slice(file.headers.length).some((c) => c !== "")) fail("invalid_row");
		if (row.errors.length > 0) continue;

		const existingRole = existing?.roleId ? rolesById.get(existing.roleId) : undefined;
		if (existingRole?.isOwner) {
			row.action = "skip";
			row.errors.push("owner_protected");
			continue;
		}
		if (existing && existing.status !== "active") {
			if (!options.reactivate) {
				row.action = "skip";
				row.errors.push(existing.status === "deleted" ? "user_deleted" : "user_suspended");
				continue;
			}
			row.set.status = "active";
			row.set.deletedAt = null;
			row.set.deletedBy = null;
			row.changes.status = { from: existing.status, to: "active" };
		}

		const change = (name: string, from: unknown, to: unknown) => {
			row.changes[name] = { from: from ?? null, to: to ?? null };
		};

		const text = (
			name: Column,
			field: "firstName" | "lastName" | "name" | "title" | "employeeId" | "costCenter",
		) => {
			const value = cell(name);
			if (value === "") return;
			const to = value === "-" ? null : value;
			const from = existing?.[field] ?? null;
			if (from === to) return;
			row.set[field] = to;
			change(name, from, to);
		};
		text("first_name", "firstName");
		text("last_name", "lastName");
		text("name", "name");
		text("title", "title");
		text("employee_id", "employeeId");
		text("cost_center", "costCenter");
		if (!existing && !row.set.name) {
			const full = [row.set.firstName, row.set.lastName].filter(Boolean).join(" ");
			row.set.name = full || (email.split("@")[0] as string);
			change("name", null, row.set.name);
		}

		const phone = cell("phone");
		if (phone !== "") {
			const current = (existing?.phones as { value: string }[] | undefined)?.[0]?.value ?? null;
			const to = phone === "-" ? null : phone;
			if (current !== to) {
				row.set.phones = to ? [{ value: to, type: "work", primary: true }] : [];
				change("phone", current, to);
			}
		}

		const roleName = cell("role");
		let role: Role | undefined;
		if (roleName !== "") {
			role = rolesByName.get(key(roleName));
			if (!role) fail("unknown_role");
		} else if (!existing) {
			role = defaultRole;
		}
		if (role && role._id !== existing?.roleId) {
			const allowed =
				!role.isOwner &&
				mayAssignRole(actor, role) &&
				(!existingRole || mayAssignRole(actor, existingRole));
			if (!allowed) fail("role_not_allowed");
			row.set.roleId = role._id;
			change("role", existingRole?.name, role.name);
		}

		const department = cell("department");
		if (department !== "") {
			const from = existing?.departmentId
				? (departmentsById.get(existing.departmentId)?.name ?? null)
				: null;
			if (department === "-") {
				if (existing?.departmentId) {
					row.set.departmentId = null;
					change("department", from, null);
				}
			} else {
				let target = departmentsByName.get(key(department));
				if (!target && options.create_departments) {
					target = newDepartments.get(key(department)) ?? { id: newId(), name: department };
					newDepartments.set(key(department), target);
					usedDepartments.set(row, key(department));
				}
				if (!target) fail("unknown_department");
				else if (target.id !== existing?.departmentId) {
					row.set.departmentId = target.id;
					change("department", from, target.name);
				}
			}
		}

		const groupsCell = cell("groups");
		if (has("groups") && groupsCell !== "") {
			const names =
				groupsCell === "-"
					? []
					: [...new Set(groupsCell.split(";").map((g) => g.trim()))].filter(Boolean);
			const wanted: { id: string; name: string }[] = [];
			const created: string[] = [];
			for (const name of names) {
				let target = groupsByName.get(key(name));
				if (!target && options.create_groups) {
					target = newGroups.get(key(name)) ?? { id: newId(), name };
					newGroups.set(key(name), target);
					created.push(key(name));
				}
				const found = target;
				if (!found) fail("unknown_group");
				else if (!wanted.some((g) => g.id === found.id)) wanted.push(found);
			}
			if (created.length > 0) usedGroups.set(row, created);
			const current = existing ? (ctx.memberships.get(existing.id) ?? []) : [];
			const target =
				options.groups_mode === "add" && groupsCell !== "-"
					? [...new Set([...current, ...wanted.map((g) => g.id)])]
					: wanted.map((g) => g.id);
			if (!sameSet(current, target)) {
				const nameOf = (id: string) =>
					groupsById.get(id)?.name ?? wanted.find((g) => g.id === id)?.name ?? id;
				row.groupIds = target;
				row.clearGroups = current.some((id) => !target.includes(id));
				change("groups", current.map(nameOf).sort(), target.map(nameOf).sort());
			}
		}

		const siteCell = cell("site");
		const buildingCell = cell("building");
		let siteId: string | null | undefined;
		let buildingId: string | null | undefined;
		if (siteCell === "-") {
			siteId = null;
			buildingId = null;
		} else if (siteCell !== "") {
			siteId = sites.find((s) => key(s.name) === key(siteCell))?.id;
			if (!siteId) fail("unknown_site");
		}
		if (buildingCell === "-") {
			buildingId = null;
		} else if (buildingCell !== "" && siteCell !== "-") {
			const named = buildings.filter((b) => key(b.name) === key(buildingCell));
			if (siteCell !== "") {
				if (siteId) {
					buildingId = named.find((b) => b.parentId === siteId)?.id;
					if (!buildingId) fail(named.length > 0 ? "building_not_in_site" : "unknown_building");
				}
			} else if (named.length === 1) {
				buildingId = (named[0] as (typeof named)[number]).id;
				siteId = (named[0] as (typeof named)[number]).parentId;
			} else {
				if (named.length > 1) row.warnings.push("building name is used in more than one site");
				fail("unknown_building");
			}
		}
		if (!existing && siteId === undefined && buildingId === undefined) siteId = autoSite;
		if (siteId && buildingId === undefined) {
			// Keep the current building when it is in the site, else pick one.
			const current = existing?.assignedBuildingId
				? placesById.get(existing.assignedBuildingId)
				: undefined;
			if (!current || current.parentId !== siteId) buildingId = firstBuilding(siteId) ?? null;
		}
		const placeName = (id: string | null | undefined) => (id ? placesById.get(id)?.name : null);
		if (siteId !== undefined && siteId !== (existing?.assignedSiteId ?? null)) {
			row.set.assignedSiteId = siteId;
			change("site", placeName(existing?.assignedSiteId), placeName(siteId));
		}
		if (buildingId !== undefined && buildingId !== (existing?.assignedBuildingId ?? null)) {
			row.set.assignedBuildingId = buildingId;
			change("building", placeName(existing?.assignedBuildingId), placeName(buildingId));
		}

		const manager = cell("manager_email");
		if (manager !== "") managerCells.set(row, manager === "-" ? "-" : key(manager));
	}

	// Managers, second pass: a manager may be a row further down the file.
	const rowsByEmail = new Map(
		planned.filter((r) => r.errors.length === 0).map((r) => [r.email, r]),
	);
	const emailOfId = (id: string | null | undefined) =>
		id ? (directoryById.get(id)?.email ?? null) : null;
	for (const [row, manager] of managerCells) {
		if (row.errors.length > 0) continue;
		const from = row.isNew ? null : emailOfId(existingByEmail.get(row.email)?.managerId);
		if (manager === "-") {
			if (from !== null) {
				row.manager = null;
				row.changes.manager_email = { from, to: null };
			}
			continue;
		}
		if (manager === row.email) {
			row.errors.push("self_manager");
			continue;
		}
		if (!rowsByEmail.has(manager) && directoryByEmail.has(manager))
			row.warnings.push("manager_email outside this file resolved to existing user");
		if (manager !== from) {
			row.manager = manager;
			row.changes.manager_email = { from, to: manager };
		} else {
			// Unchanged, but still checked below in case the manager row fails.
			row.manager = undefined;
		}
	}

	// A manager must exist once the import is done: a user already there, or
	// a row of this file that will be written.
	const firstByEmail = new Map<string, PlannedRow>();
	for (const row of planned) if (!firstByEmail.has(row.email)) firstByEmail.set(row.email, row);
	const willExist = (email: string): boolean => {
		const fileRow = firstByEmail.get(email);
		if (fileRow?.isNew) return fileRow.errors.length === 0;
		const known = existingByEmail.get(email);
		if (known && known.status === "deleted")
			return fileRow !== undefined && fileRow.errors.length === 0 && fileRow.action !== "skip";
		return directoryByEmail.has(email);
	};
	const checkManagersExist = () => {
		let again = true;
		while (again) {
			again = false;
			for (const [row, manager] of managerCells) {
				if (row.errors.length > 0 || manager === "-" || willExist(manager)) continue;
				row.errors.push("unknown_manager");
				if (row.isNew) again = true;
			}
		}
	};
	checkManagersExist();

	// Cycles: follow each new link upwards through the chain as it would be
	// after the import.
	const managerOf = new Map<string, string | null>();
	for (const u of ctx.directory) managerOf.set(u.email, emailOfId(u.managerId));
	for (const row of planned)
		if (row.errors.length === 0 && row.manager !== undefined) managerOf.set(row.email, row.manager);
	const inCycle: PlannedRow[] = [];
	for (const row of planned) {
		if (row.errors.length > 0 || !row.manager) continue;
		let at: string | null | undefined = row.manager;
		for (let steps = 0; at && steps <= managerOf.size + 1; steps++) {
			if (at === row.email) {
				inCycle.push(row);
				break;
			}
			at = managerOf.get(at);
		}
	}
	for (const row of inCycle) row.errors.push("manager_cycle");
	if (inCycle.length > 0) checkManagersExist();

	const settle = () => {
		for (const row of planned) {
			if (row.action === "skip") continue;
			if (row.errors.length > 0) row.action = "error";
			else if (row.isNew) row.action = "create";
			else row.action = Object.keys(row.changes).length > 0 ? "update" : "unchanged";
		}
	};
	settle();

	// When applying, a row whose outcome is no longer what the preview showed
	// is refused. A row that is already in its target state is fine.
	if (previewed) {
		let stale = false;
		for (const [i, row] of planned.entries()) {
			if (row.action === "unchanged" || fingerprint(row) === previewed[i]) continue;
			row.action = "error";
			row.errors = ["stale"];
			stale = true;
		}
		if (stale) {
			checkManagersExist();
			settle();
		}
	}

	// Only departments and groups that a row being written still needs.
	const keptDepartments = new Set<string>();
	const keptGroups = new Set<string>();
	for (const row of planned) {
		if (row.action !== "create" && row.action !== "update") continue;
		const department = usedDepartments.get(row);
		if (department) keptDepartments.add(department);
		for (const g of usedGroups.get(row) ?? []) keptGroups.add(g);
	}

	return {
		rows: planned,
		summary: summarize(planned),
		newDepartments: [...newDepartments].filter(([k]) => keptDepartments.has(k)).map(([, d]) => d),
		newGroups: [...newGroups].filter(([k]) => keptGroups.has(k)).map(([, g]) => g),
	};
}

export function publicRow(row: ImportRowResult): ImportRowResult {
	return {
		row: row.row,
		email: row.email,
		action: row.action,
		changes: row.changes,
		errors: row.errors,
		warnings: row.warnings,
	};
}

/** Turns the rows that will be written into database writes. */
export function buildWrites(
	plan: ImportPlan,
	ctx: ImportContext,
	statusDefaultsBySite: Map<string, Record<string, string>>,
): ImportWrites {
	const writes: ImportWrites = {
		departments: plan.newDepartments,
		groups: plan.newGroups,
		creates: [],
		updates: [],
		clearGroupsFor: [],
		memberships: [],
		managers: [],
	};
	const idByEmail = new Map(ctx.directory.map((u) => [u.email, u.id]));
	for (const row of plan.rows) idByEmail.set(row.email, row.userId);

	for (const row of plan.rows) {
		if (row.action !== "create" && row.action !== "update") continue;
		if (row.isNew) {
			const site = row.set.assignedSiteId;
			writes.creates.push({
				...row.set,
				id: row.userId,
				email: row.email,
				directorySource: "csv",
				statusDefaults: site ? statusDefaultsBySite.get(site) : undefined,
			});
		} else if (Object.keys(row.set).length > 0) {
			writes.updates.push({ id: row.userId, set: row.set });
		}
		if (row.groupIds) {
			if (row.clearGroups) writes.clearGroupsFor.push(row.userId);
			for (const groupId of row.groupIds) writes.memberships.push({ userId: row.userId, groupId });
		}
		if (row.manager !== undefined) {
			writes.managers.push({
				userId: row.userId,
				managerId: row.manager ? (idByEmail.get(row.manager) ?? null) : null,
			});
		}
	}
	return writes;
}

// A spreadsheet runs a cell that starts with one of these as a formula.
const safeCell = (value: string) => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

export function errorsCsv(rows: ImportRowResult[]): string {
	return toCsv([
		["row", "email", "action", "errors"],
		...rows
			.filter((r) => r.errors.length > 0)
			.map((r) => [String(r.row), safeCell(r.email), r.action, r.errors.join(";")]),
	]);
}
