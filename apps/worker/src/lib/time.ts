import { getDateInTimezone, parseDateTimeInTimezone } from "@app/map-core";

// The Worker runs in UTC. Every date shown to a person or compared with
// "today" must go through these helpers with the place's timezone.

export function todayIn(timezone: string, now: Date = new Date()): string {
	return getDateInTimezone(now, timezone);
}

/** The UTC instants where a local calendar day starts and ends. */
export function dayBoundsIn(timezone: string, date: string): { start: Date; end: Date } {
	const start = parseDateTimeInTimezone(date, "00:00", timezone);
	const end = parseDateTimeInTimezone(addDays(date, 1), "00:00", timezone);
	return { start, end };
}

/** Calendar arithmetic on YYYY-MM-DD strings, independent of any timezone. */
export function addDays(date: string, days: number): string {
	const [y, m, d] = date.split("-").map(Number) as [number, number, number];
	const next = new Date(Date.UTC(y, m - 1, d + days));
	return next.toISOString().slice(0, 10);
}

export function formatDate(date: string, locale = "en-US"): string {
	const [y, m, d] = date.split("-").map(Number) as [number, number, number];
	return new Intl.DateTimeFormat(locale, {
		timeZone: "UTC",
		weekday: "short",
		month: "short",
		day: "numeric",
		year: "numeric",
	}).format(new Date(Date.UTC(y, m - 1, d)));
}

export function formatTime(instant: Date, timezone: string, locale = "en-US"): string {
	return new Intl.DateTimeFormat(locale, {
		timeZone: timezone,
		hour: "numeric",
		minute: "2-digit",
	}).format(instant);
}

export function isValidTimezone(timezone: string): boolean {
	try {
		new Intl.DateTimeFormat("en-US", { timeZone: timezone });
		return true;
	} catch {
		return false;
	}
}

/** Short zone name at that instant, such as "PDT" or "GMT+12". */
export function formatTimezone(instant: Date, timezone: string, locale = "en-US"): string {
	const parts = new Intl.DateTimeFormat(locale, {
		timeZone: timezone,
		timeZoneName: "short",
	}).formatToParts(instant);
	return parts.find((p) => p.type === "timeZoneName")?.value ?? timezone;
}
