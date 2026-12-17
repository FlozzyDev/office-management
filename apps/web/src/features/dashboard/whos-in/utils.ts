/**
 * Date helpers for the Who's In grid. All parsing is local-timezone
 * (YYYY-MM-DD strings are treated as local calendar days, matching the
 * rest of the dashboard).
 */

/** Parse a YYYY-MM-DD string as a LOCAL date (no UTC shift) */
export function parseLocalDate(dateStr: string): Date {
	const [year, month, day] = dateStr.split("-").map(Number);
	return new Date(year, month - 1, day);
}

/** Format a Date as YYYY-MM-DD using local timezone */
export function formatLocalDate(d: Date): string {
	return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

/** Today as a local YYYY-MM-DD string */
export function todayLocal(): string {
	return formatLocalDate(new Date());
}

/** "Mon" + "2" style header parts for a day column */
export function formatDayHeader(dateStr: string): { weekday: string; dayOfMonth: string } {
	const date = parseLocalDate(dateStr);
	return {
		weekday: date.toLocaleDateString("en-US", { weekday: "short" }),
		dayOfMonth: String(date.getDate()),
	};
}

/** "Mon, Mar 2" for tooltips */
export function formatDateLong(dateStr: string): string {
	return parseLocalDate(dateStr).toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
	});
}

/** "Mar 2 – 8" label for a month-view week column */
export function formatWeekLabel(weekDays: string[]): string {
	if (weekDays.length === 0) return "";
	const first = parseLocalDate(weekDays[0]);
	const last = parseLocalDate(weekDays[weekDays.length - 1]);
	const firstLabel = first.toLocaleDateString("en-US", { month: "short", day: "numeric" });
	const lastLabel =
		first.getMonth() === last.getMonth()
			? String(last.getDate())
			: last.toLocaleDateString("en-US", { month: "short", day: "numeric" });
	return `${firstLabel} – ${lastLabel}`;
}

/**
 * Chunk a contiguous list of days into week columns for the month view.
 * A new chunk starts whenever the configured week-start day comes around.
 */
export function chunkIntoWeeks(
	days: string[],
	weekStartDay: "sunday" | "monday" = "monday",
): string[][] {
	const startDow = weekStartDay === "monday" ? 1 : 0;
	const weeks: string[][] = [];
	let current: string[] = [];

	for (const day of days) {
		if (current.length > 0 && parseLocalDate(day).getDay() === startDow) {
			weeks.push(current);
			current = [];
		}
		current.push(day);
	}
	if (current.length > 0) {
		weeks.push(current);
	}
	return weeks;
}
