import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { can } from "../auth/middleware";
import { calendarConfigured, listResourceCalendars } from "../calendar/bot";
import { GoogleApiError } from "../calendar/google-auth";
import { queuePulls } from "../jobs/calendar";
import { audit } from "../lib/audit";
import { HttpError, badRequest, conflict, notFound } from "../lib/errors";
import { addDays, todayIn } from "../lib/time";
import { calendarSyncRepository } from "../repos/calendar-sync";
import { placeRepository } from "../repos/places";
import { spaceTypeRepository } from "../repos/space-types";
import { spaceRepository } from "../repos/spaces";
import { pushToCalendar } from "../services/reservations/effects";
import { body } from "../lib/validate";

export const calendarSyncRoutes = new Hono<AppEnv>();

const LinkSchema = z.object({
	resourceId: z.string().trim().max(200).default(""),
	calendarId: z.string().trim().min(3).max(320),
});

function requireConfigured(c: { env: AppEnv["Bindings"] }) {
	if (!calendarConfigured(c.env))
		throw new HttpError(
			400,
			"Google Calendar is not configured. Set the GOOGLE_SA_KEY and GOOGLE_BOT_USER secrets with wrangler.",
		);
}

calendarSyncRoutes.get("/status", can("manage_settings"), (c) =>
	c.json({
		configured: calendarConfigured(c.env),
		botUser: c.env.GOOGLE_BOT_USER || null,
		adminUser: c.env.GOOGLE_ADMIN_USER || c.env.GOOGLE_BOT_USER || null,
	}),
);

calendarSyncRoutes.get("/resource-calendars", can("manage_settings"), async (c) => {
	requireConfigured(c);
	let calendars: Awaited<ReturnType<typeof listResourceCalendars>>;
	try {
		calendars = await listResourceCalendars(c.env);
	} catch (err) {
		console.error("listing room calendars failed", err);
		const status = err instanceof GoogleApiError ? err.status : 0;
		throw new HttpError(
			502,
			status === 401 || status === 403
				? "Google refused to list the room calendars. Check the Directory scope in domain-wide delegation and that the admin user can read Buildings and resources."
				: "Could not list the room calendars from Google",
		);
	}
	const linked = await calendarSyncRepository.linkedCalendars(c.get("db"));
	return c.json({
		calendars: calendars.map((cal) => {
			const space = linked.get(cal.calendarId);
			return { ...cal, linkedSpaceId: space?.id ?? null, linkedSpaceName: space?.name ?? null };
		}),
	});
});

calendarSyncRoutes.put("/spaces/:spaceId/calendar", can("manage_settings"), async (c) => {
	requireConfigured(c);
	const db = c.get("db");
	const input = await body(c, LinkSchema);
	const space = await spaceRepository.getById(db, c.req.param("spaceId"));
	if (!space) throw notFound("Space not found");
	const spaceType = await spaceTypeRepository.getById(db, space.space_type_id);
	if (spaceType?.category !== "room")
		throw badRequest("Google Calendar sync is only available for meeting rooms");
	const taken = await spaceRepository.findByCalendarId(db, input.calendarId);
	if (taken && taken._id !== space._id)
		throw conflict(`This calendar is already linked to "${taken.label || taken.name}"`);

	await calendarSyncRepository.link(
		db,
		space._id,
		input.resourceId || input.calendarId,
		input.calendarId,
	);
	// Upcoming app bookings go to the calendar too, then the first pull reads Google's.
	const timezone = await placeRepository.getTimezone(db, space.place_id);
	const upcoming = await calendarSyncRepository.upcomingAppBookings(
		db,
		space._id,
		addDays(todayIn(timezone), -1),
	);
	await calendarSyncRepository.markPending(db, upcoming);
	await pushToCalendar(c.env, upcoming, "create");
	await queuePulls(c.env, [space._id]);
	await audit(c, {
		action: "space.google_calendar_linked",
		category: "places",
		resource: { type: "space", id: space._id, name: space.label },
		changes: [
			{
				field: "google_calendar",
				from: space.google_calendar_sync?.calendarId ?? null,
				to: input.calendarId,
			},
		],
	});
	return c.json({ success: true });
});

calendarSyncRoutes.delete("/spaces/:spaceId/calendar", can("manage_settings"), async (c) => {
	const db = c.get("db");
	const space = await spaceRepository.getById(db, c.req.param("spaceId"));
	if (!space?.google_calendar_sync) throw notFound("No calendar mapping found");
	await calendarSyncRepository.unlink(db, space._id);
	await audit(c, {
		action: "space.google_calendar_unlinked",
		category: "places",
		resource: { type: "space", id: space._id, name: space.label },
		changes: [{ field: "google_calendar", from: space.google_calendar_sync.calendarId, to: null }],
	});
	return c.json({ success: true });
});

calendarSyncRoutes.post("/spaces/:spaceId/calendar/sync", can("manage_settings"), async (c) => {
	requireConfigured(c);
	const space = await calendarSyncRepository.getLinkedSpace(c.get("db"), c.req.param("spaceId"));
	if (!space) throw badRequest("Calendar sync is not enabled for this space");
	await queuePulls(c.env, [space.id]);
	return c.json({ success: true });
});

calendarSyncRoutes.post("/sync", can("manage_settings"), async (c) => {
	requireConfigured(c);
	const ids = await calendarSyncRepository.linkedSpaceIds(c.get("db"));
	await queuePulls(c.env, ids);
	return c.json({ success: true, spaces: ids.length });
});

calendarSyncRoutes.get("/spaces/:spaceId/calendar/status", can("manage_settings"), async (c) => {
	const space = await spaceRepository.getById(c.get("db"), c.req.param("spaceId"));
	const sync = space?.google_calendar_sync;
	if (!sync) return c.json({ linked: false });
	return c.json({
		linked: true,
		enabled: sync.enabled,
		calendarId: sync.calendarId,
		resourceId: sync.resourceId,
		lastSyncAt: sync.lastSyncAt,
		lastSyncError: sync.lastSyncError,
	});
});
