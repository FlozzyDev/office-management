import { DEFAULT_WEEKLY_SCHEDULE, generateStatusDefaultsFromSchedule } from "@app/core-domain";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import type { Db } from "../db";
import { auditRow } from "../lib/audit";
import { HttpError, badRequest, conflict, notFound } from "../lib/errors";
import { body } from "../lib/validate";
import { placeRepository } from "../repos/places";
import { userImportRepository } from "../repos/user-imports";
import {
	type ImportOptions,
	ImportOptionsSchema,
	type ImportPlan,
	PREVIEW_MINUTES,
	type ParsedFile,
	buildWrites,
	errorsCsv,
	fingerprint,
	importEmails,
	parseImportFile,
	planImport,
	publicRow,
	templateCsv,
} from "../services/user-import";

// What is kept of a preview: the header row, then one entry per data row
// with its line number, its cells and a fingerprint of its outcome.
type StoredRow = [line: number, cells: string[], fingerprint: string];

function csvResponse(text: string, filename: string): Response {
	return new Response(text, {
		headers: {
			"content-type": "text/csv; charset=utf-8",
			"content-disposition": `attachment; filename="${filename}"`,
		},
	});
}

async function sha256(text: string): Promise<string> {
	const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(text));
	return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
}

async function statusDefaultsFor(db: Db, plan: ImportPlan) {
	const siteIds = new Set<string>();
	for (const row of plan.rows)
		if (row.action === "create" && row.set.assignedSiteId) siteIds.add(row.set.assignedSiteId);
	const out = new Map<string, Record<string, string>>();
	for (const siteId of siteIds) {
		const { config } = await placeRepository.getEffectiveWorkingHours(db, siteId);
		out.set(siteId, generateStatusDefaultsFromSchedule(config.schedule ?? DEFAULT_WEEKLY_SCHEDULE));
	}
	return out;
}

/** A preview belongs to the person who made it. */
async function loadImport(db: Db, id: string, userId: string) {
	const record = await userImportRepository.getById(db, id);
	if (!record || record.createdBy !== userId) throw notFound("Import not found");
	return record;
}

function storedFile(rows: unknown[]): { file: ParsedFile; fingerprints: string[] } {
	const [headers, ...data] = rows as [ParsedFile["headers"], ...StoredRow[]];
	return {
		file: { headers, rows: data.map(([line, cells]) => ({ line, cells })) },
		fingerprints: data.map((r) => r[2]),
	};
}

export const usersImportRoutes = new Hono<AppEnv>();

usersImportRoutes.get("/template", can("manage_users"), () =>
	csvResponse(templateCsv(), "users-template.csv"),
);

usersImportRoutes.post("/preview", can("manage_users"), async (c) => {
	const db = c.get("db");
	const { csv, options } = await body(
		c,
		z.object({ csv: z.string(), options: ImportOptionsSchema }),
	);
	const file = parseImportFile(csv);
	const ctx = await userImportRepository.loadContext(db, importEmails(file));
	const plan = planImport(file, ctx, options, c.get("actor"));

	const stored: unknown[] = [
		file.headers,
		...file.rows.map(
			(r, i): StoredRow => [
				r.line,
				r.cells,
				fingerprint(plan.rows[i] as ImportPlan["rows"][number]),
			],
		),
	];
	const expiresAt = new Date(Date.now() + PREVIEW_MINUTES * 60 * 1000);
	const id = await userImportRepository.createPreview(db, {
		createdBy: c.get("actor").user.id,
		fileHash: await sha256(csv),
		options,
		rows: stored,
		summary: plan.summary,
		expiresAt,
	});
	return c.json({
		import_id: id,
		expires_at: expiresAt,
		summary: plan.summary,
		new_departments: plan.newDepartments.map((d) => d.name),
		new_groups: plan.newGroups.map((g) => g.name),
		rows: plan.rows.map(publicRow),
	});
});

usersImportRoutes.get("/:id/errors", can("manage_users"), async (c) => {
	const db = c.get("db");
	const record = await loadImport(db, c.req.param("id"), c.get("actor").user.id);
	if (record.status === "applied") throw conflict("import_applied");
	const { file } = storedFile(record.rows);
	const ctx = await userImportRepository.loadContext(db, importEmails(file));
	const plan = planImport(file, ctx, record.options as ImportOptions, c.get("actor"));
	return csvResponse(errorsCsv(plan.rows), "import-errors.csv");
});

usersImportRoutes.post("/:id/apply", can("manage_users"), async (c) => {
	const db = c.get("db");
	const actor = c.get("actor");
	const text = await c.req.text();
	let raw: unknown = {};
	if (text.trim() !== "") {
		try {
			raw = JSON.parse(text);
		} catch {
			throw badRequest("Body must be JSON");
		}
	}
	const parsed = z.object({ valid_rows_only: z.boolean().default(false) }).safeParse(raw);
	if (!parsed.success) throw badRequest("Validation failed");

	const record = await loadImport(db, c.req.param("id"), actor.user.id);
	// Applying twice does nothing the second time.
	if (record.status === "applied")
		return c.json({ summary: record.summary, already_applied: true });
	if (record.expiresAt.getTime() <= Date.now()) throw new HttpError(410, "import_expired");

	const { file, fingerprints } = storedFile(record.rows);
	const ctx = await userImportRepository.loadContext(db, importEmails(file));
	const plan = planImport(file, ctx, record.options as ImportOptions, actor, fingerprints);

	const failed = plan.rows.filter((r) => r.action === "error");
	if (failed.length > 0 && !parsed.data.valid_rows_only) {
		const stale = failed.some((r) => r.errors.includes("stale"));
		throw conflict(stale ? "import_stale" : "import_has_errors", {
			summary: plan.summary,
			rows: failed.slice(0, 100).map(publicRow),
		});
	}

	const writes = buildWrites(plan, ctx, await statusDefaultsFor(db, plan));
	const stats = await userImportRepository.applyWrites(db, writes);
	const { summary } = plan;
	await userImportRepository.markApplied(
		db,
		record.id,
		summary,
		auditRow({
			action: "user.imported",
			category: "user-management",
			resource: {
				type: "user-import",
				id: record.id,
				name: `${summary.create} created, ${summary.update} updated`,
			},
			changes: [
				{ field: "created", from: null, to: summary.create },
				{ field: "updated", from: null, to: summary.update },
				{ field: "unchanged", from: null, to: summary.unchanged },
				{ field: "skipped", from: null, to: summary.skip },
				{ field: "errors", from: null, to: summary.error },
			],
			actor: {
				userId: actor.user.id,
				email: actor.user.email,
				name: actor.user.name,
				type: "user",
			},
		}),
	);
	return c.json({ summary, ...stats });
});
