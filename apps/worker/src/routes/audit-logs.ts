import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { decodeCursor, encodeCursor } from "../lib/cursor";
import { query } from "../lib/validate";
import { auditLogRepository } from "../repos/audit-logs";

const Instant = z
	.string()
	.refine((v) => !Number.isNaN(Date.parse(v)), "Not a date")
	.transform((v) => new Date(v));

const ListQuery = z.object({
	category: z.string().max(100).optional(),
	resourceType: z.string().max(100).optional(),
	resourceId: z.string().max(100).optional(),
	action: z.string().max(100).optional(),
	actorId: z.string().max(100).optional(),
	startDate: Instant.optional(),
	endDate: Instant.optional(),
	limit: z.coerce.number().int().min(1).max(200).default(50),
	cursor: z.string().optional(),
});

export const auditLogsRoutes = new Hono<AppEnv>();

// The log holds every admin action and who did it, so it needs more than view_admin.
auditLogsRoutes.get("/", can("manage_settings"), async (c) => {
	const q = query(c, ListQuery);
	const { logs, hasMore } = await auditLogRepository.list(c.get("db"), {
		category: q.category,
		resourceType: q.resourceType,
		resourceId: q.resourceId,
		action: q.action,
		actorUserId: q.actorId,
		from: q.startDate,
		to: q.endDate,
		limit: q.limit,
		after: decodeCursor<{ timestamp: number; id: string }>(q.cursor) ?? undefined,
	});
	const last = logs[logs.length - 1];
	return c.json({
		logs,
		hasMore,
		nextCursor:
			hasMore && last ? encodeCursor({ timestamp: last.timestamp.getTime(), id: last._id }) : null,
	});
});
