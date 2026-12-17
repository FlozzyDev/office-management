import type { Reservation } from "@app/core-domain";
import type { Db } from "../db";
import { newId } from "../db/ids";
import { emailSubject } from "../email/templates";
import type { Env } from "../env";
import { enqueue } from "../jobs/queue";
import { formatDate, formatTime, formatTimezone, todayIn } from "../lib/time";
import {
	type NotificationInsert,
	type OrgForNotifications,
	type Recipient,
	notificationLookups,
	notificationRepository,
	notificationSettingsRepository,
} from "../repos/notifications";
import {
	type NotifyEvent,
	configuredChannels,
	getReminderMinutes,
	resolveChannels,
} from "./notification-preferences";
import { type MessageContext, eventTitle, previewText, reasonText } from "./notification-text";

export interface NotifyDeps {
	env: Env;
	db: Db;
}

export const DELIVER_JOB = "notification.deliver";

// Each function writes the in-app notification and queues email and Slack
// delivery for the people involved, following their preferences. Callers
// await them: they do no slow work, the queue does.

function appUrl(env: Env): string {
	return (env.APP_URL ?? "").replace(/\/+$/, "");
}

/** The booking described in the timezone of the place it is in. */
export async function buildReservationContext(
	{ env, db }: NotifyDeps,
	reservation: Reservation,
	org?: OrgForNotifications,
): Promise<MessageContext | null> {
	const location = await notificationLookups.spaceLocation(
		db,
		reservation.space_id,
		reservation.place_id,
	);
	if (!location) return null;
	const settings = org ?? (await notificationSettingsRepository.getOrg(db));
	const timezone = location.timezone ?? settings.timezone;
	const start = reservation.start_datetime;
	const end = reservation.end_datetime;
	const timed = !reservation.is_all_day && start && end;
	const date = timed ? todayIn(timezone, start) : reservation.date;
	const timezoneLabel = formatTimezone(
		timed ? start : new Date(`${reservation.date}T12:00:00Z`),
		timezone,
	);
	const startTime = timed ? formatTime(start, timezone) : undefined;
	const endTime = timed ? formatTime(end, timezone) : undefined;
	return {
		reservationId: reservation._id,
		spaceId: location.spaceId,
		spaceName: location.spaceName,
		spaceLabel: location.spaceLabel,
		spaceTypeName: location.spaceTypeName ?? undefined,
		floorId: location.floorId,
		floorName: location.floorName,
		buildingName: location.buildingName ?? undefined,
		siteName: location.siteName ?? undefined,
		date,
		dateText: formatDate(date),
		startTime,
		endTime,
		timeText: timed ? `${startTime} - ${endTime} ${timezoneLabel}` : "All day",
		timezone,
		timezoneLabel,
		isAllDay: !timed,
		checkInRequired: reservation.check_in_required,
		viewUrl: `${appUrl(env)}/maps/${location.floorId}?date=${date}&highlight=${location.spaceId}`,
	};
}

interface Delivery {
	userId: string;
	context: MessageContext;
}

async function send(
	{ env, db }: NotifyDeps,
	event: NotifyEvent,
	deliveries: Delivery[],
	reference: { id?: string; type: "reservation" | "space" },
	org: OrgForNotifications,
): Promise<void> {
	if (deliveries.length === 0) return;
	const people = await notificationLookups.recipients(db, [
		...new Set(deliveries.map((d) => d.userId)),
	]);
	const configured = configuredChannels(env);
	const rows: NotificationInsert[] = [];
	const queued: string[] = [];

	for (const { userId, context } of deliveries) {
		const person: Recipient | undefined = people.get(userId);
		if (!person) continue;
		for (const channel of resolveChannels(event, org.config, person.preferences, configured)) {
			const id = newId();
			const inApp = channel === "in_app";
			rows.push({
				id,
				userId: person.id,
				userEmail: person.email,
				userName: person.name,
				eventType: event,
				channel,
				status: inApp ? "sent" : "pending",
				subject: channel === "email" ? emailSubject(event, context) : eventTitle(event),
				textPreview: previewText(event, context),
				referenceId: reference.id,
				referenceType: reference.type,
				context: context as unknown as Record<string, unknown>,
				sentAt: inApp ? new Date() : undefined,
			});
			if (!inApp) queued.push(id);
		}
	}

	await notificationRepository.createMany(db, rows);
	for (const id of queued) await enqueue(env, { type: DELIVER_JOB, id });
}

async function notifyOrganizer(
	deps: NotifyDeps,
	event: NotifyEvent,
	reservation: Reservation,
	extra: Partial<MessageContext> = {},
): Promise<void> {
	const org = await notificationSettingsRepository.getOrg(deps.db);
	const context = await buildReservationContext(deps, reservation, org);
	if (!context) return;
	await send(
		deps,
		event,
		[{ userId: reservation.organizer.user_id, context: { ...context, ...extra } }],
		{ id: reservation._id, type: "reservation" },
		org,
	);
}

export async function emitReservationConfirmed(
	deps: NotifyDeps,
	reservation: Reservation,
): Promise<void> {
	await notifyOrganizer(deps, "reservation_confirmed", reservation);
}

export async function emitReservationCancelled(
	deps: NotifyDeps,
	reservation: Reservation,
	opts?: { cancelledByUserId?: string; reason?: string },
): Promise<void> {
	const byOther =
		opts?.cancelledByUserId && opts.cancelledByUserId !== reservation.organizer.user_id;
	const cancelledBy = byOther
		? ((await notificationLookups.userName(deps.db, opts.cancelledByUserId as string)) ?? undefined)
		: undefined;
	await notifyOrganizer(deps, "reservation_cancelled", reservation, {
		cancelledBy,
		cancellationReason: reasonText(opts?.reason ?? reservation.cancellation?.reason),
	});
}

export async function emitReservationUpdated(
	deps: NotifyDeps,
	reservation: Reservation,
	_before?: Reservation,
): Promise<void> {
	await notifyOrganizer(deps, "reservation_updated", reservation);
}

/** Tells the new organizer about the booking and the previous one that it moved. */
export async function emitReservationReassigned(
	deps: NotifyDeps,
	reservation: Reservation,
	previousOrganizerUserId: string,
): Promise<void> {
	const org = await notificationSettingsRepository.getOrg(deps.db);
	const context = await buildReservationContext(deps, reservation, org);
	if (!context) return;
	const organizerId = reservation.organizer.user_id;
	const deliveries: Delivery[] = [{ userId: organizerId, context }];
	if (previousOrganizerUserId && previousOrganizerUserId !== organizerId) {
		const reassignedTo =
			reservation.organizer.display_name ||
			(await notificationLookups.userName(deps.db, organizerId)) ||
			reservation.organizer.email;
		deliveries.push({ userId: previousOrganizerUserId, context: { ...context, reassignedTo } });
	}
	await send(
		deps,
		"reservation_reassigned",
		deliveries,
		{ id: reservation._id, type: "reservation" },
		org,
	);
}

export async function emitCheckInReminder(
	deps: NotifyDeps,
	reservation: Reservation,
	opts?: { now?: Date },
): Promise<void> {
	const start = reservation.start_datetime;
	const now = opts?.now ?? new Date();
	await notifyOrganizer(deps, "check_in_reminder", reservation, {
		minutesUntilStart:
			start && !reservation.is_all_day
				? Math.max(0, Math.round((start.getTime() - now.getTime()) / 60_000))
				: undefined,
	});
}

export async function emitCheckInSuccess(
	deps: NotifyDeps,
	reservation: Reservation,
): Promise<void> {
	await notifyOrganizer(deps, "check_in_success", reservation);
}

/** The booking was released because nobody checked in. */
export async function emitReservationReleased(
	deps: NotifyDeps,
	reservation: Reservation,
): Promise<void> {
	await notifyOrganizer(deps, "reservation_released", reservation, {
		cancellationReason: reasonText("failed_check_in"),
	});
}

/** Bookings cancelled because their space was removed. One notice per person. */
export async function emitSpaceDeleted(
	deps: NotifyDeps,
	reservations: Reservation[],
	spaceName: string,
): Promise<void> {
	const counts = new Map<string, number>();
	for (const reservation of reservations) {
		if (reservation.source === "google_calendar") continue;
		const userId = reservation.organizer.user_id;
		counts.set(userId, (counts.get(userId) ?? 0) + 1);
	}
	if (counts.size === 0) return;
	const org = await notificationSettingsRepository.getOrg(deps.db);
	const spaceId = reservations[0]?.space_id;
	await send(
		deps,
		"space_deleted",
		[...counts].map(([userId, count]) => ({
			userId,
			context: { spaceId, spaceName, cancelledReservationCount: count },
		})),
		{ id: spaceId, type: "space" },
		org,
	);
}

/** How many minutes before the start each person wants the check-in reminder. */
export async function reminderMinutesFor(
	{ db }: NotifyDeps,
	userIds: string[],
): Promise<Map<string, number>> {
	const org = await notificationSettingsRepository.getOrg(db);
	const people = await notificationLookups.recipients(db, [...new Set(userIds)]);
	const fallback = getReminderMinutes(org.config, null);
	return new Map(
		userIds.map((id) => {
			const person = people.get(id);
			return [id, person ? getReminderMinutes(org.config, person.preferences) : fallback];
		}),
	);
}
