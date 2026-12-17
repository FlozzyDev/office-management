import { useMemo } from "react";

/**
 * US & Canada timezones with human-readable labels.
 * UTC offsets are computed dynamically to handle DST correctly.
 */
const TIMEZONES = [
	{ value: "America/New_York", label: "Eastern Time (New York)" },
	{ value: "America/Chicago", label: "Central Time (Chicago)" },
	{ value: "America/Denver", label: "Mountain Time (Denver)" },
	{ value: "America/Los_Angeles", label: "Pacific Time (Los Angeles)" },
	{ value: "America/Anchorage", label: "Alaska Time (Anchorage)" },
	{ value: "Pacific/Honolulu", label: "Hawaii Time (Honolulu)" },
	{ value: "America/Phoenix", label: "Arizona (no DST)" },
	{ value: "America/Toronto", label: "Eastern Time (Toronto)" },
	{ value: "America/Vancouver", label: "Pacific Time (Vancouver)" },
	{ value: "America/Edmonton", label: "Mountain Time (Edmonton)" },
	{ value: "America/Winnipeg", label: "Central Time (Winnipeg)" },
	{ value: "America/Halifax", label: "Atlantic Time (Halifax)" },
	{ value: "America/St_Johns", label: "Newfoundland Time (St. John's)" },
];

/**
 * Get the current UTC offset string for a timezone (e.g., "UTC-5", "UTC-3:30")
 */
function getUtcOffset(timezone: string): string {
	try {
		const now = new Date();
		const formatter = new Intl.DateTimeFormat("en-US", {
			timeZone: timezone,
			timeZoneName: "shortOffset",
		});
		const parts = formatter.formatToParts(now);
		const offsetPart = parts.find((p) => p.type === "timeZoneName");
		if (offsetPart) {
			// "GMT-5" → "UTC-5", "GMT-3:30" → "UTC-3:30"
			return offsetPart.value.replace("GMT", "UTC");
		}
	} catch {
		// Fallback if timezone is not recognized
	}
	return "";
}

interface TimezoneSelectProps {
	/** Current timezone value (IANA format) */
	value: string;
	/** Change handler */
	onChange: (timezone: string) => void;
	/** Whether the select is disabled */
	disabled?: boolean;
	/** Additional CSS classes */
	className?: string;
}

/**
 * TimezoneSelect - Dropdown for selecting US & Canada timezones.
 *
 * Displays timezone names with current UTC offsets (DST-aware).
 * Collapsed by default — shows selected value, opens on click.
 */
export function TimezoneSelect({
	value,
	onChange,
	disabled = false,
	className = "",
}: TimezoneSelectProps) {
	// Compute labels with current UTC offsets (updates with DST)
	const options = useMemo(() => {
		return TIMEZONES.map((tz) => {
			const offset = getUtcOffset(tz.value);
			return {
				value: tz.value,
				label: offset ? `${tz.label} — ${offset}` : tz.label,
			};
		});
	}, []);

	// If the current value isn't in our curated list, add it as a fallback option
	const hasValue = TIMEZONES.some((tz) => tz.value === value);
	const fallbackOption = useMemo(() => {
		if (hasValue) return null;
		const offset = getUtcOffset(value);
		const label = value.replace(/_/g, " ");
		return {
			value,
			label: offset ? `${label} — ${offset}` : label,
		};
	}, [value, hasValue]);

	return (
		<div className={`relative ${className}`}>
			<select
				value={value}
				onChange={(e) => onChange(e.target.value)}
				disabled={disabled}
				className="w-full h-10 px-3 pr-8 text-sm bg-background border border-input rounded-xl appearance-none focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 disabled:opacity-50 disabled:cursor-not-allowed"
			>
				{fallbackOption && (
					<option key={fallbackOption.value} value={fallbackOption.value}>
						{fallbackOption.label}
					</option>
				)}
				{options.map((tz) => (
					<option key={tz.value} value={tz.value}>
						{tz.label}
					</option>
				))}
			</select>
			<div className="absolute right-3 top-1/2 -translate-y-1/2 pointer-events-none">
				<svg
					className="w-4 h-4 text-muted-foreground"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					aria-hidden="true"
				>
					<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
				</svg>
			</div>
		</div>
	);
}

/**
 * Get a human-readable label for a timezone
 */
export function getTimezoneLabel(timezone: string): string {
	const found = TIMEZONES.find((tz) => tz.value === timezone);
	if (found) {
		const offset = getUtcOffset(timezone);
		return offset ? `${found.label} — ${offset}` : found.label;
	}
	return timezone;
}
