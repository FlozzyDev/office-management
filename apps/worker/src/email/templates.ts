import {
	type MessageContext,
	eventSentence,
	eventTitle,
	locationText,
	spaceDisplayName,
	whenText,
} from "../services/notification-text";

export interface EmailBrand {
	orgName: string;
	/** Absolute URL, or null to show the name only */
	logoUrl: string | null;
	appUrl: string;
}

export interface EmailData {
	userName?: string | null;
	context: MessageContext;
	brand: EmailBrand;
}

export interface RenderedEmail {
	subject: string;
	html: string;
	text: string;
}

const COLOR = "#2f6f4f";
const MUTED = "#6b7280";
const BORDER = "#e5e7eb";

export function escapeHtml(text: string): string {
	return text
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#039;");
}

function button(label: string, url: string | undefined): string {
	if (!url) return "";
	return `
    <div style="text-align: center; margin: 30px 0;">
      <a href="${escapeHtml(url)}" style="background: ${COLOR}; color: white; padding: 14px 32px; border-radius: 8px; text-decoration: none; font-weight: 600; display: inline-block;">${escapeHtml(label)}</a>
    </div>`;
}

type Tone = "plain" | "warning" | "danger";

const TONES: Record<Tone, { bg: string; border: string; text: string }> = {
	plain: { bg: "#f3f4f6", border: "#e5e7eb", text: "#374151" },
	warning: { bg: "#fef3c7", border: "#fde68a", text: "#92400e" },
	danger: { bg: "#fef2f2", border: "#fecaca", text: "#991b1b" },
};

function bookingBox(ctx: MessageContext, tone: Tone, struck = false): string {
	const c = TONES[tone];
	return `
    <div style="background: ${c.bg}; border: 1px solid ${c.border}; border-radius: 8px; padding: 16px; margin: 20px 0;">
      <p style="margin: 0 0 8px 0; font-weight: 600; font-size: 16px; color: ${c.text};${struck ? " text-decoration: line-through;" : ""}">${escapeHtml(spaceDisplayName(ctx))}</p>
      <p style="margin: 0 0 4px 0; color: ${c.text}; font-size: 14px;">${escapeHtml(locationText(ctx))}</p>
      <p style="margin: 0; color: ${c.text}; font-size: 14px;"><strong>${escapeHtml(ctx.dateText ?? "")}</strong> &middot; ${escapeHtml(ctx.timeText ?? "")}</p>
    </div>`;
}

function note(text: string): string {
	return `<p style="color: ${MUTED}; font-size: 14px;">${escapeHtml(text)}</p>`;
}

function layout(
	brand: EmailBrand,
	title: string,
	userName: string | null | undefined,
	body: string,
): string {
	const logo = brand.logoUrl
		? `<img src="${escapeHtml(brand.logoUrl)}" alt="${escapeHtml(brand.orgName)}" height="32" style="display: block; margin-bottom: 12px; max-height: 32px;">`
		: "";
	return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
</head>
<body style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif; line-height: 1.6; color: #333; max-width: 600px; margin: 0 auto; padding: 20px;">
  <div style="background: ${COLOR}; padding: 30px; border-radius: 12px 12px 0 0;">
    ${logo}
    <span style="font-size: 14px; font-weight: 600; color: white; opacity: 0.9; display: block; margin-bottom: 8px;">${escapeHtml(brand.orgName)}</span>
    <h1 style="color: white; margin: 0; font-size: 24px;">${escapeHtml(title)}</h1>
  </div>
  <div style="background: #f9fafb; padding: 30px; border-radius: 0 0 12px 12px; border: 1px solid ${BORDER}; border-top: none;">
    <p style="margin-top: 0;">Hi ${escapeHtml(userName || "there")},</p>
    ${body}
    <hr style="border: none; border-top: 1px solid ${BORDER}; margin: 24px 0;">
    <p style="color: #9ca3af; font-size: 12px; margin-bottom: 0;">Sent by <a href="${escapeHtml(brand.appUrl)}" style="color: ${COLOR}; text-decoration: none;">${escapeHtml(brand.orgName)}</a></p>
  </div>
</body>
</html>`;
}

function plain(userName: string | null | undefined, lines: (string | undefined | false)[]): string {
	return [`Hi ${userName || "there"},`, ...lines.filter(Boolean)].join("\n\n");
}

const bookingLines = (ctx: MessageContext) =>
	[spaceDisplayName(ctx), locationText(ctx), whenText(ctx)].filter(Boolean).join("\n");

const CHECK_IN_NOTE =
	"Check-in is required for this reservation. You will get a reminder before it starts.";
const CHANGE_NOTE = "If you need to make changes, open the reservation in the app.";
const RELEASE_WARNING =
	"Check in when you arrive, or the reservation may be released for someone else.";
const CANNOT_MAKE_IT = "If you can no longer make it, cancel so the space is free for others.";

export function reservationConfirmedEmail({ userName, context, brand }: EmailData): RenderedEmail {
	const sentence = "Your reservation is confirmed.";
	return {
		subject: `Confirmed: ${spaceDisplayName(context)} on ${context.dateText}`,
		html: layout(
			brand,
			"Reservation confirmed",
			userName,
			`<p>${sentence}</p>
    ${bookingBox(context, "plain")}
    ${context.checkInRequired ? note(CHECK_IN_NOTE) : ""}
    ${button("View reservation", context.viewUrl)}
    ${note(CHANGE_NOTE)}`,
		),
		text: plain(userName, [
			sentence,
			bookingLines(context),
			context.checkInRequired && CHECK_IN_NOTE,
			context.viewUrl && `View your reservation: ${context.viewUrl}`,
			CHANGE_NOTE,
		]),
	};
}

export function reservationCancelledEmail({ userName, context, brand }: EmailData): RenderedEmail {
	const sentence = context.cancelledBy
		? `This reservation was cancelled by ${context.cancelledBy}.`
		: "Your reservation was cancelled.";
	const reason = context.cancellationReason;
	return {
		subject: `Cancelled: ${spaceDisplayName(context)} on ${context.dateText}`,
		html: layout(
			brand,
			"Reservation cancelled",
			userName,
			`<p>${escapeHtml(sentence)}</p>
    ${bookingBox(context, "danger", true)}
    ${reason ? `<p style="color: ${MUTED}; font-size: 14px;"><strong>Reason:</strong> ${escapeHtml(reason)}</p>` : ""}
    ${note("Need another space?")}
    ${button("Book now", context.viewUrl)}`,
		),
		text: plain(userName, [
			sentence,
			bookingLines(context),
			reason && `Reason: ${reason}`,
			context.viewUrl && `Book another space: ${context.viewUrl}`,
		]),
	};
}

export function reservationUpdatedEmail({ userName, context, brand }: EmailData): RenderedEmail {
	const sentence = "Your reservation was updated. These are the current details.";
	return {
		subject: `Updated: ${spaceDisplayName(context)} on ${context.dateText}`,
		html: layout(
			brand,
			"Reservation updated",
			userName,
			`<p>${sentence}</p>
    ${bookingBox(context, "plain")}
    ${button("View reservation", context.viewUrl)}
    ${note(CHANGE_NOTE)}`,
		),
		text: plain(userName, [
			sentence,
			bookingLines(context),
			context.viewUrl && `View your reservation: ${context.viewUrl}`,
			CHANGE_NOTE,
		]),
	};
}

export function checkInReminderEmail({ userName, context, brand }: EmailData): RenderedEmail {
	const sentence = eventSentence("check_in_reminder", context);
	return {
		subject: `Reminder: check in to ${spaceDisplayName(context)}`,
		html: layout(
			brand,
			"Check-in reminder",
			userName,
			`<p>${escapeHtml(sentence)}</p>
    ${bookingBox(context, "warning")}
    ${note(RELEASE_WARNING)}
    ${button("Open reservation", context.viewUrl)}
    ${note(CANNOT_MAKE_IT)}`,
		),
		text: plain(userName, [
			sentence,
			bookingLines(context),
			RELEASE_WARNING,
			context.viewUrl && `Open your reservation: ${context.viewUrl}`,
			CANNOT_MAKE_IT,
		]),
	};
}

export function reservationReleasedEmail({ userName, context, brand }: EmailData): RenderedEmail {
	const sentence = "Your reservation was released because nobody checked in.";
	return {
		subject: `Released: ${spaceDisplayName(context)} on ${context.dateText}`,
		html: layout(
			brand,
			"Reservation released",
			userName,
			`<p>${sentence}</p>
    ${bookingBox(context, "danger", true)}
    ${note("The space is free for others now. You can book again if you still need it.")}
    ${button("Book now", context.viewUrl)}`,
		),
		text: plain(userName, [
			sentence,
			bookingLines(context),
			context.viewUrl && `Book again: ${context.viewUrl}`,
		]),
	};
}

const TEMPLATES: Record<string, (data: EmailData) => RenderedEmail> = {
	reservation_confirmed: reservationConfirmedEmail,
	reservation_cancelled: reservationCancelledEmail,
	reservation_updated: reservationUpdatedEmail,
	reservation_released: reservationReleasedEmail,
	check_in_reminder: checkInReminderEmail,
};

export function hasEmailTemplate(event: string): boolean {
	return event in TEMPLATES;
}

export function renderEmail(event: string, data: EmailData): RenderedEmail | null {
	return TEMPLATES[event]?.(data) ?? null;
}

export function emailSubject(event: string, context: MessageContext): string {
	const brand = { orgName: "", logoUrl: null, appUrl: "" };
	return TEMPLATES[event]?.({ context, brand }).subject ?? eventTitle(event);
}
