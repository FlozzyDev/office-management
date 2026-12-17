import {
	getDateInTimezone,
	getInitialsAvatarUrl,
	getLocalDateString,
	parseDateTimeInTimezone,
	parseLocalDate,
} from "@app/map-core";
import { type ClassValue, clsx } from "clsx";
import { twMerge } from "tailwind-merge";

/**
 * Timezone-aware date helpers + deterministic initials avatars are implemented
 * in `@app/map-core` so the PixiJS canvas and the
 * DOM share one implementation. Re-exported here because every call site
 * imports them from `@/lib/utils`.
 */
export {
	getInitialsAvatarUrl,
	getLocalDateString,
	parseLocalDate,
	getDateInTimezone,
	parseDateTimeInTimezone,
};

export function cn(...inputs: ClassValue[]) {
	return twMerge(clsx(inputs));
}

/**
 * JS gate for motion that CSS media queries can't reach (PIXI camera tweens,
 * setTimeout-choreographed navigation). CSS animations are clamped globally
 * in styles/_animations.css.
 */
export function prefersReducedMotion(): boolean {
	return (
		typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches
	);
}

/**
 * @deprecated Use {@link getInitialsAvatarUrl} directly. Retained for
 * compatibility with older call sites; will be removed.
 */
export function getAvatarUrl(displayName?: string, email?: string): string {
	return getInitialsAvatarUrl(displayName, email);
}

export function formatDate(dateString: string): string {
	return new Date(dateString).toLocaleDateString("en-US", {
		year: "numeric",
		month: "short",
		day: "numeric",
	});
}

export function formatDateTime(dateString: string): string {
	return new Date(dateString).toLocaleString("en-US", {
		year: "numeric",
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
	});
}

export function getPlaceTypeLabel(type: string): string {
	const labels: Record<string, string> = {
		site: "Site",
		building: "Building",
		floor: "Floor",
		room: "Room",
	};
	return labels[type] || type;
}

// ============================================================================
// Date Tab Utilities (for Reservations filtering)
// ============================================================================

export type DateTab = "past" | "week" | "future";

/**
 * Extract the LOCAL date (YYYY-MM-DD) from a reservation.
 *
 * With the flat schema, reservations always have a `date` field (YYYY-MM-DD
 * in the Place's timezone). This function now simply returns it.
 *
 * The overloaded signatures support both:
 * - Direct string: `getReservationLocalDate(reservation.date)`
 * - Object with date field: `getReservationLocalDate(reservation)`
 */
export function getReservationLocalDate(
	dateInfo: string | { date: string } | undefined,
	_timezone?: string,
): string {
	if (!dateInfo) return "";
	if (typeof dateInfo === "string") return dateInfo;
	return dateInfo.date ?? "";
}

/**
 * Format a Date's time in a specific IANA timezone (e.g., "2:30 PM")
 */
export function formatTimeInTimezone(date: Date, timezone: string): string {
	return date.toLocaleTimeString("en-US", {
		timeZone: timezone,
		hour: "numeric",
		minute: "2-digit",
	});
}

/**
 * Format a Date as full date string in a specific timezone
 * (e.g., "Thursday, February 5, 2026")
 */
export function formatDateInTimezone(
	date: Date,
	timezone: string,
	options?: Intl.DateTimeFormatOptions,
): string {
	return date.toLocaleDateString("en-US", {
		timeZone: timezone,
		...options,
	});
}

/**
 * Get UTC day boundaries for a date in a specific IANA timezone.
 *
 * Example: getDayBoundariesUTC("2026-02-05", "America/New_York")
 * → { startUTC: "2026-02-05T05:00:00.000Z", endUTC: "2026-02-06T05:00:00.000Z" }
 *
 * Used by the backend to correctly filter reservations for a calendar day
 * in the site's timezone.
 */
export function getDayBoundariesUTC(
	date: string,
	timezone: string,
): { startUTC: string; endUTC: string } {
	const dayStart = parseDateTimeInTimezone(date, "00:00", timezone);

	// End = start of next day
	const [year, month, day] = date.split("-").map(Number);
	const nextDay = new Date(year, month - 1, day + 1);
	const nextDayStr = `${nextDay.getFullYear()}-${String(nextDay.getMonth() + 1).padStart(2, "0")}-${String(nextDay.getDate()).padStart(2, "0")}`;
	const dayEnd = parseDateTimeInTimezone(nextDayStr, "00:00", timezone);

	return {
		startUTC: dayStart.toISOString(),
		endUTC: dayEnd.toISOString(),
	};
}

/**
 * Get yesterday's date as ISO string
 */
export function getYesterday(): string {
	const d = new Date();
	d.setDate(d.getDate() - 1);
	return getLocalDateString(d);
}

/**
 * Get tomorrow's date as ISO string
 */
export function getTomorrow(): string {
	const d = new Date();
	d.setDate(d.getDate() + 1);
	return getLocalDateString(d);
}

/**
 * Get the Monday and Sunday bounds of the current week
 */
export function getWeekBounds(): { start: string; end: string } {
	const today = new Date();
	const day = today.getDay();

	// Monday of current week (Sunday = 0, so adjust)
	const monday = new Date(today);
	monday.setDate(today.getDate() - (day === 0 ? 6 : day - 1));

	// Sunday of current week
	const sunday = new Date(monday);
	sunday.setDate(monday.getDate() + 6);

	return {
		start: getLocalDateString(monday),
		end: getLocalDateString(sunday),
	};
}

/**
 * Get the date range and input constraints for a given tab
 */
export function getDateRangeForTab(tab: DateTab): {
	date_from?: string;
	date_to?: string;
	minDate?: string;
	maxDate?: string;
} {
	switch (tab) {
		case "past":
			return {
				date_to: getYesterday(),
				maxDate: getYesterday(),
			};
		case "week": {
			const { start, end } = getWeekBounds();
			return {
				date_from: start,
				date_to: end,
				minDate: start,
				maxDate: end,
			};
		}
		case "future":
			return {
				date_from: getTomorrow(),
				minDate: getTomorrow(),
			};
	}
}
