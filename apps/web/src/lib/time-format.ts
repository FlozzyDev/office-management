/**
 * Shared time formatting utilities.
 *
 * All functions produce en-US 12-hour formatted strings
 * (e.g. "2:30 PM", "9:00 AM - 5:30 PM", "1 hour 30 minutes").
 */

/** Format a date/string to "h:mm AM/PM" with optional IANA timezone. */
export function formatTime(dateOrString: string | Date, timezone?: string): string {
	const date = typeof dateOrString === "string" ? new Date(dateOrString) : dateOrString;
	return date.toLocaleTimeString("en-US", {
		hour: "numeric",
		minute: "2-digit",
		hour12: true,
		...(timezone ? { timeZone: timezone } : {}),
	});
}

/** Format a start/end pair to "h:mm AM - h:mm PM" with optional timezone. */
export function formatTimeRange(
	start: string | Date,
	end: string | Date,
	timezone?: string,
): string {
	return `${formatTime(start, timezone)} - ${formatTime(end, timezone)}`;
}

/** Convert a number of minutes into a human-readable string. */
export function formatMinutes(minutes: number): string {
	if (minutes >= 60) {
		const h = Math.floor(minutes / 60);
		const m = minutes % 60;
		if (m === 0) return `${h} hour${h !== 1 ? "s" : ""}`;
		return `${h}h ${m}m`;
	}
	return `${minutes} min`;
}
