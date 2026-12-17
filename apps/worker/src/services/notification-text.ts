import type { NotifyEvent } from "./notification-preferences";

/** Everything a message needs, stored on the notification row. Times are already in the place's timezone. */
export interface MessageContext {
	reservationId?: string;
	spaceId?: string;
	spaceName: string;
	spaceLabel?: string;
	spaceTypeName?: string;
	floorId?: string;
	floorName?: string;
	buildingName?: string;
	siteName?: string;
	/** YYYY-MM-DD in the place's timezone */
	date?: string;
	dateText?: string;
	startTime?: string;
	endTime?: string;
	/** "9:00 AM - 10:00 AM PDT" or "All day" */
	timeText?: string;
	timezone?: string;
	timezoneLabel?: string;
	isAllDay?: boolean;
	checkInRequired?: boolean;
	viewUrl?: string;
	cancelledBy?: string;
	cancellationReason?: string;
	minutesUntilStart?: number;
	reassignedTo?: string;
	cancelledReservationCount?: number;
}

const TITLES: Record<NotifyEvent, string> = {
	reservation_confirmed: "Reservation confirmed",
	reservation_cancelled: "Reservation cancelled",
	reservation_updated: "Reservation updated",
	reservation_reassigned: "Reservation reassigned",
	reservation_released: "Reservation released",
	check_in_reminder: "Check-in reminder",
	check_in_success: "Checked in",
	space_deleted: "Space removed",
};

const REASONS: Record<string, string> = {
	admin: "Cancelled by an administrator",
	failed_check_in: "Nobody checked in",
	external_sync: "Removed from the calendar",
	space_deleted: "The space was removed",
	place_deleted: "The location was removed",
	user_suspended: "The account was suspended",
	user_removed: "The account was removed",
};

export function reasonText(reason: string | undefined): string | undefined {
	if (!reason || reason === "manual") return undefined;
	return REASONS[reason] ?? reason;
}

export function eventTitle(event: string): string {
	return TITLES[event as NotifyEvent] ?? "Notification";
}

export function spaceDisplayName(ctx: MessageContext): string {
	const name = ctx.spaceLabel || ctx.spaceName;
	return ctx.spaceTypeName ? `${ctx.spaceTypeName} - ${name}` : name;
}

export function locationText(ctx: MessageContext): string {
	return [ctx.floorName, ctx.buildingName, ctx.siteName].filter(Boolean).join(", ");
}

export function whenText(ctx: MessageContext): string {
	return [ctx.dateText, ctx.timeText].filter(Boolean).join(" · ");
}

export function startsInText(minutes: number | undefined): string {
	if (minutes === undefined) return "soon";
	if (minutes <= 0) return "now";
	if (minutes === 1) return "in 1 minute";
	if (minutes < 60) return `in ${minutes} minutes`;
	const hours = Math.round(minutes / 60);
	return hours === 1 ? "in 1 hour" : `in ${hours} hours`;
}

/** One sentence saying what happened. */
export function eventSentence(event: string, ctx: MessageContext): string {
	const space = spaceDisplayName(ctx);
	switch (event as NotifyEvent) {
		case "reservation_confirmed":
			return `Your reservation for ${space} is confirmed.`;
		case "reservation_cancelled":
			return ctx.cancelledBy
				? `Your reservation for ${space} was cancelled by ${ctx.cancelledBy}.`
				: `Your reservation for ${space} was cancelled.`;
		case "reservation_updated":
			return `Your reservation for ${space} was updated.`;
		case "reservation_reassigned":
			return ctx.reassignedTo
				? `Your reservation for ${space} now belongs to ${ctx.reassignedTo}.`
				: `A reservation for ${space} was assigned to you.`;
		case "reservation_released":
			return `Your reservation for ${space} was released because nobody checked in.`;
		case "check_in_reminder":
			return `Your reservation for ${space} starts ${startsInText(ctx.minutesUntilStart)}. Remember to check in.`;
		case "check_in_success":
			return `You are checked in to ${space}.`;
		case "space_deleted": {
			const n = ctx.cancelledReservationCount ?? 1;
			return `${space} was removed, so ${n === 1 ? "your reservation there was" : `your ${n} reservations there were`} cancelled.`;
		}
		default:
			return "You have a new notification.";
	}
}

/** The lines shown under the title in the bell. */
export function previewText(event: string, ctx: MessageContext): string {
	if (event === "space_deleted") return eventSentence(event, ctx);
	const place = [ctx.buildingName, spaceDisplayName(ctx)].filter(Boolean).join(" - ");
	return [place, whenText(ctx), "Click to view on map"].filter(Boolean).join("\n").slice(0, 500);
}
