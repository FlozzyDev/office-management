import {
	AttendeeSchema,
	ConferenceDataSchema,
	CreateReservationInputSchema,
	UpdateReservationInputSchema,
} from "@app/core-domain";
import { type Context, Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { audit } from "../lib/audit";
import { addDays, todayIn } from "../lib/time";
import { body, query } from "../lib/validate";
import { reservationRepository } from "../repos/reservations";
import { userRepository } from "../repos/users";
import { cancelReservation } from "../services/reservations/cancel";
import { checkIn, checkOut } from "../services/reservations/check-in";
import { createMultiDayReservation, createReservation } from "../services/reservations/create";
import type { Deps } from "../services/reservations/effects";
import { fail, reservationErrorHandler } from "../services/reservations/errors";
import {
	getSpaceAvailability,
	withCheckInContext,
	withPeople,
} from "../services/reservations/queries";
import { updateReservation } from "../services/reservations/update";

export function bookingDeps(c: Context<AppEnv>): Deps {
	return {
		db: c.get("db"),
		env: c.env,
		defer: (work) => c.executionCtx.waitUntil(work),
	};
}

const DATE = /^\d{4}-\d{2}-\d{2}$/;

function requireDate(value: string | undefined): string {
	if (!value || !DATE.test(value)) {
		fail("MISSING_PARAMETER", "date query parameter is required (YYYY-MM-DD format)", {
			field: "date",
		});
	}
	return value;
}

const MultiDayBody = z.object({
	space_id: z.string(),
	organizer_user_id: z.string().optional(),
	title: z.string().optional(),
	description: z.string().optional(),
	is_all_day: z.boolean(),
	dates: z.array(z.string().regex(DATE)),
	start_time: z
		.string()
		.regex(/^\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z?$/)
		.optional(),
	end_time: z
		.string()
		.regex(/^\d{2}:\d{2}(:\d{2}(\.\d{1,3})?)?Z?$/)
		.optional(),
	attendees: z
		.array(
			z.object({
				email: z.string().email(),
				display_name: z.string().optional(),
				response_status: z.string().optional(),
			}),
		)
		.optional(),
});

const UpdateBody = UpdateReservationInputSchema.extend({
	conference_data: ConferenceDataSchema.nullable().optional(),
	attendees: z.array(AttendeeSchema).optional(),
});

const MyQuery = z.object({
	status: z.string().optional(),
	upcoming: z.string().optional(),
	past: z.string().optional(),
	limit: z.coerce.number().int().min(1).max(500).optional(),
	date_from: z.string().regex(DATE).optional(),
	date_to: z.string().regex(DATE).optional(),
});

export const reservationsRoutes = new Hono<AppEnv>();
reservationsRoutes.onError(reservationErrorHandler);

reservationsRoutes.get("/by-space/:spaceId", can("view_maps"), async (c) => {
	const date = requireDate(c.req.query("date"));
	const startRaw = c.req.query("start_datetime");
	const endRaw = c.req.query("end_datetime");
	const start = startRaw ? new Date(startRaw) : undefined;
	const end = endRaw ? new Date(endRaw) : undefined;
	if (
		(start && Number.isNaN(start.getTime())) ||
		(end && Number.isNaN(end.getTime())) ||
		!!start !== !!end
	) {
		fail("INVALID_PARAMETER", "start_datetime and end_datetime must both be ISO datetimes", {
			field: "start_datetime/end_datetime",
		});
	}
	const range = start && end ? { start, end } : undefined;
	return c.json(await getSpaceAvailability(c.get("db"), c.req.param("spaceId"), date, range));
});

// The map polls this every 30 seconds: one indexed query plus the attendees.
reservationsRoutes.get("/by-place/:placeId", can("view_maps"), async (c) => {
	const date = requireDate(c.req.query("date"));
	const db = c.get("db");
	return c.json(
		await withPeople(
			db,
			await reservationRepository.getByPlaceId(db, c.req.param("placeId"), date),
		),
	);
});

// Open to every signed-in user: the caller's own bookings.
reservationsRoutes.get("/my", async (c) => {
	const db = c.get("db");
	const q = query(c, MyQuery);
	const { user } = c.get("actor");
	const now = new Date();
	const today = todayIn(await userRepository.getTimezone(db, user));
	const list = await reservationRepository.getByUserId(db, user.id, {
		statuses: q.status
			?.split(",")
			.map((s) => s.trim())
			.filter(Boolean),
		dateRange: q.date_from && q.date_to ? { start: q.date_from, end: q.date_to } : undefined,
		upcoming: q.upcoming === "true" ? { now, fromDate: today } : undefined,
		past: q.past === "true" ? { now, beforeDate: addDays(today, -1) } : undefined,
		limit: q.limit,
	});
	return c.json(await withCheckInContext(db, await withPeople(db, list)));
});

reservationsRoutes.get("/:id", can("view_maps"), async (c) => {
	const db = c.get("db");
	const id = c.req.param("id");
	const reservation = await reservationRepository.getById(db, id);
	if (!reservation) {
		fail("RESERVATION_NOT_FOUND", `Reservation '${id}' not found`, { field: "id", value: id });
	}
	const [view] = await withPeople(db, [reservation]);
	return c.json(view);
});

// Booking for someone else also needs book_for_others, checked in the service.
reservationsRoutes.post("/", can("book_spaces"), async (c) => {
	const input = await body(c, CreateReservationInputSchema);
	const reservation = await createReservation(bookingDeps(c), c.get("actor"), input);
	await audit(c, {
		action: "reservation.created",
		category: "reservations",
		resource: { type: "reservation", id: reservation._id, name: reservation.space_id },
	});
	const [view] = await withPeople(c.get("db"), [reservation]);
	return c.json(view, 201);
});

reservationsRoutes.post("/multi-day", can("book_spaces"), async (c) => {
	const input = await body(c, MultiDayBody);
	const created = await createMultiDayReservation(bookingDeps(c), c.get("actor"), input);
	await audit(c, {
		action: "reservation.created",
		category: "reservations",
		resource: {
			type: "reservation",
			id: created.map((r) => r._id).join(","),
			name: `${created.length} reservations on ${input.space_id}`,
		},
	});
	return c.json({ reservations: await withPeople(c.get("db"), created) }, 201);
});

// Open to every signed-in user: the service allows the organizer, the
// creator, or a holder of manage_reservations, and moving a booking also
// needs book_spaces.
reservationsRoutes.put("/:id", async (c) => {
	const input = await body(c, UpdateBody);
	const reservation = await updateReservation(
		bookingDeps(c),
		c.get("actor"),
		c.req.param("id"),
		input,
	);
	await audit(c, {
		action: "reservation.updated",
		category: "reservations",
		resource: { type: "reservation", id: reservation._id, name: reservation.space_id },
	});
	const [view] = await withPeople(c.get("db"), [reservation]);
	return c.json(view);
});

// Open to every signed-in user: organizer, creator or manage_reservations.
reservationsRoutes.delete("/:id", async (c) => {
	const cancelled = await cancelReservation(bookingDeps(c), c.get("actor"), c.req.param("id"));
	await audit(c, {
		action: "reservation.cancelled",
		category: "reservations",
		resource: { type: "reservation", id: cancelled._id, name: cancelled.space_id },
		reason: cancelled.cancellation?.reason,
	});
	return c.json({ success: true });
});

// Open to every signed-in user: organizer, creator, attendee or manage_reservations.
reservationsRoutes.post("/:id/check-in", async (c) => {
	const reservation = await checkIn(bookingDeps(c), c.get("actor"), c.req.param("id"));
	await audit(c, {
		action: "reservation.checked_in",
		category: "reservations",
		resource: { type: "reservation", id: reservation._id },
	});
	return c.json({ success: true, checked_in_at: reservation.checked_in_at });
});

// Open to every signed-in user: organizer, creator, attendee or manage_reservations.
reservationsRoutes.post("/:id/check-out", async (c) => {
	const reservation = await checkOut(bookingDeps(c), c.get("actor"), c.req.param("id"));
	await audit(c, {
		action: "reservation.checked_out",
		category: "reservations",
		resource: { type: "reservation", id: reservation._id },
	});
	return c.json({ success: true, checked_out_at: reservation.checked_out_at });
});
