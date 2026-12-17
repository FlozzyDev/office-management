import type { User } from "@app/core-domain";
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { audit } from "../lib/audit";
import { badRequest, notFound } from "../lib/errors";
import { todayIn } from "../lib/time";
import { body, query } from "../lib/validate";
import { placeRepository } from "../repos/places";
import { reservationRepository } from "../repos/reservations";
import { spaceTypeRepository } from "../repos/space-types";
import { spaceRepository } from "../repos/spaces";
import { userRepository } from "../repos/users";
import { bulkCancel } from "../services/reservations/cancel";
import { adminList } from "../services/reservations/queries";
import {
	bulkReassignSpace,
	reassignUser,
	validateUserReassignment,
} from "../services/reservations/update";
import { bookingDeps } from "./reservations";

const BULK_CANCEL_LIMIT = 25;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

const ListQuery = z.object({
	date_from: z.string().regex(DATE).optional(),
	date_to: z.string().regex(DATE).optional(),
	status: z.string().optional(),
	space_type_id: z.string().optional(),
	place_id: z.string().optional(),
	user_id: z.string().optional(),
	sort: z.string().optional(),
	order: z.enum(["asc", "desc"]).optional(),
	limit: z.coerce.number().int().optional(),
	cursor: z.string().optional(),
});

const Ids = z.object({ ids: z.array(z.string()) });

function personName(user: User): string {
	return user.name ?? (`${user.firstName ?? ""} ${user.lastName ?? ""}`.trim() || user.email);
}

function requireIds(ids: string[]): void {
	if (ids.length === 0) throw badRequest("No reservation IDs provided");
}

export const adminReservationsRoutes = new Hono<AppEnv>();

adminReservationsRoutes.get("/", can("manage_reservations"), async (c) => {
	return c.json(await adminList(c.get("db"), query(c, ListQuery)));
});

adminReservationsRoutes.get("/stats", can("manage_reservations"), async (c) => {
	const db = c.get("db");
	const q = query(
		c,
		z.object({
			date_from: z.string().regex(DATE).optional(),
			date_to: z.string().regex(DATE).optional(),
		}),
	);
	const today = todayIn(await userRepository.getTimezone(db, c.get("actor").user));
	const counts = await reservationRepository.countByStatus(
		db,
		q.date_from ?? today,
		q.date_to ?? today,
	);
	const confirmed = counts.confirmed ?? 0;
	const tentative = counts.tentative ?? 0;
	const cancelled = counts.cancelled ?? 0;
	return c.json({ confirmed, tentative, cancelled, total: confirmed + tentative + cancelled });
});

adminReservationsRoutes.get("/users/search", can("manage_reservations"), async (c) => {
	const q = c.req.query("q");
	if (!q || q.length < 2) return c.json({ users: [] });
	const users = await userRepository.getAll(c.get("db"), { search: q, limit: 20 });
	return c.json({
		users: users.map((u) => ({ _id: u._id, name: personName(u), email: u.email })),
	});
});

adminReservationsRoutes.get("/filter-options", can("manage_reservations"), async (c) => {
	const db = c.get("db");
	const [floors, spaceTypes, users] = await Promise.all([
		placeRepository.getByType(db, "Floor"),
		spaceTypeRepository.getAll(db),
		userRepository.getAll(db, { limit: 30 }),
	]);
	return c.json({
		floors: floors.map((f) => ({ _id: f._id, name: f.name })),
		spaceTypes: spaceTypes.map((t) => ({ _id: t._id, name: t.name })),
		users: users.map((u) => ({ _id: u._id, name: personName(u), email: u.email })),
		hasMoreUsers: true,
	});
});

adminReservationsRoutes.post("/bulk-cancel", can("manage_reservations"), async (c) => {
	const { ids } = await body(c, Ids);
	requireIds(ids);
	if (ids.length > BULK_CANCEL_LIMIT) {
		throw badRequest(`Cannot cancel more than ${BULK_CANCEL_LIMIT} reservations at once`);
	}
	const cancelled = await bulkCancel(bookingDeps(c), c.get("actor"), ids);
	if (cancelled.length > 0) {
		await audit(c, {
			action: "reservation.bulk_cancelled",
			category: "reservations",
			resource: {
				type: "reservation",
				id: cancelled.map((r) => r._id).join(","),
				name: `${cancelled.length} reservations`,
			},
		});
	}
	return c.json({ cancelled: cancelled.length });
});

adminReservationsRoutes.patch("/bulk/reassign-space", can("manage_reservations"), async (c) => {
	const { ids, space_id } = await body(c, Ids.extend({ space_id: z.string() }));
	requireIds(ids);
	const space = await spaceRepository.getById(c.get("db"), space_id);
	if (!space) throw notFound("Space not found");
	const result = await bulkReassignSpace(bookingDeps(c), ids, space_id);
	if (result.updated > 0) {
		await audit(c, {
			action: "reservation.bulk_reassigned_space",
			category: "reservations",
			resource: { type: "space", id: space_id, name: space.label },
			changes: [{ field: "space_id", from: null, to: space_id }],
			reason: `${result.updated} moved, ${result.skipped.length} skipped`,
		});
	}
	return c.json(result);
});

adminReservationsRoutes.delete("/bulk", can("manage_reservations"), async (c) => {
	const { ids } = await body(c, Ids);
	requireIds(ids);
	const deleted = await reservationRepository.bulkDelete(c.get("db"), ids);
	if (deleted > 0) {
		await audit(c, {
			action: "reservation.purged",
			category: "reservations",
			resource: { type: "reservation", id: ids.join(","), name: `${deleted} reservations` },
		});
	}
	return c.json({ deleted });
});

adminReservationsRoutes.post(
	"/:id/validate-reassign-user",
	can("manage_reservations"),
	async (c) => {
		const { user_id } = await body(c, z.object({ user_id: z.string() }));
		return c.json(await validateUserReassignment(bookingDeps(c), c.req.param("id"), user_id));
	},
);

adminReservationsRoutes.post("/:id/reassign-user", can("manage_reservations"), async (c) => {
	const input = await body(c, z.object({ user_id: z.string(), override: z.boolean().optional() }));
	const id = c.req.param("id");
	const before = await reservationRepository.getById(c.get("db"), id);
	const result = await reassignUser(bookingDeps(c), id, input.user_id, input.override ?? false);
	if (result.kind === "warnings") return c.json({ success: false, warnings: result.warnings }, 409);
	if (result.kind === "error") return c.json({ error: result.error }, 400);
	await audit(c, {
		action: "reservation.reassigned",
		category: "reservations",
		resource: { type: "reservation", id, name: result.reservation.space_id },
		changes: [{ field: "organizer", from: before?.organizer.user_id ?? null, to: input.user_id }],
		reason: result.warnings.length
			? `override: ${result.warnings.map((w) => w.code).join(", ")}`
			: undefined,
	});
	return c.json({
		success: true,
		reservation: result.reservation,
		warnings: result.warnings.length ? result.warnings : undefined,
	});
});
