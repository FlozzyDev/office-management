import { cn } from "@/lib/utils";
import type { StatusDefaults, DailyStatusType } from "@app/core-domain";

// Monday-first ordering for display
const WEEKDAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"];
const WEEKDAY_FULL_LABELS = [
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
	"Sunday",
];
const WEEKDAYS = [
	"monday",
	"tuesday",
	"wednesday",
	"thursday",
	"friday",
	"saturday",
	"sunday",
] as const;

/**
 * Colors for each status type
 * - remote: Blue (working from home)
 * - in_office: Orange (coming to office)
 * - ooo: Light gray (out of office)
 * - na: Very light gray (not set)
 */
const STATUS_COLORS: Record<DailyStatusType, string> = {
	remote: "bg-blue-500 text-white",
	in_office: "bg-orange-500 text-white",
	ooo: "bg-gray-200 text-gray-500",
	na: "bg-gray-100 text-gray-400",
	disabled: "", // Not shown in read-only mode
};

const STATUS_LABELS: Record<DailyStatusType | "undefined", string> = {
	remote: "Remote",
	in_office: "In Office",
	ooo: "Out of Office",
	na: "Not Set",
	disabled: "Closed",
	undefined: "Not Set",
};

/** Click cycle: undefined/na → in_office → remote → undefined */
function getNextStatus(current: DailyStatusType | undefined): DailyStatusType | undefined {
	if (!current || current === "na") return "in_office";
	if (current === "in_office") return "remote";
	return undefined;
}

interface WorkingDaysBubblesProps {
	/** User's status defaults for each day of the week */
	statusDefaults?: StatusDefaults;
	/** Size variant */
	size?: "sm" | "md";
	/** Additional class name */
	className?: string;
	/** Whether the bubbles are clickable to cycle status */
	editable?: boolean;
	/** Called when a day's status changes (editable mode) */
	onChange?: (day: string, newStatus: DailyStatusType | undefined) => void;
	/** Days that are closed at the site level (non-clickable) */
	closedDays?: string[];
}

/**
 * Display component for a user's weekly schedule.
 * Shows 7 day bubbles (M T W T F S S) colored by status, starting with Monday.
 *
 * Status colors:
 * - remote: Blue (working from home)
 * - in_office: Orange (coming to office)
 * - ooo: Light gray (out of office)
 * - na: Very light gray (not set)
 * - disabled: Hidden (read-only) / Strikethrough (editable)
 *
 * When editable, clicking cycles: gray (none) → orange (in office) → blue (remote) → gray.
 * Days in closedDays are shown with strikethrough and are not clickable.
 */
export function WorkingDaysBubbles({
	statusDefaults,
	size = "sm",
	className,
	editable = false,
	onChange,
	closedDays = [],
}: WorkingDaysBubblesProps) {
	const bubbleSize = size === "sm" ? "w-5 h-5 text-xs" : "w-6 h-6 text-sm";

	return (
		<div className={cn("flex gap-0.5", className)}>
			{WEEKDAYS.map((day, i) => {
				const isClosed = closedDays.includes(day);
				const status = statusDefaults?.[day] ?? "na";
				const fullLabel = WEEKDAY_FULL_LABELS[i];

				// In read-only mode, hide disabled days (original behavior)
				if (!editable && status === "disabled") {
					return null;
				}

				// Closed day (site schedule) — show as strikethrough, not clickable
				if (editable && isClosed) {
					return (
						<span
							key={day}
							className={cn(
								"rounded-full flex items-center justify-center font-medium",
								bubbleSize,
								"bg-gray-100 text-gray-300 cursor-not-allowed line-through",
							)}
							title={`${fullLabel}: Closed (site schedule)`}
						>
							{WEEKDAY_LABELS[i]}
						</span>
					);
				}

				// Editable, non-closed day
				if (editable && onChange) {
					const displayStatus = status === "disabled" ? "na" : status;
					return (
						<button
							key={day}
							type="button"
							onClick={() => {
								const next = getNextStatus(displayStatus === "na" ? undefined : displayStatus);
								onChange(day, next);
							}}
							className={cn(
								"rounded-full flex items-center justify-center font-medium",
								bubbleSize,
								STATUS_COLORS[displayStatus],
								"cursor-pointer hover:ring-2 hover:ring-brand-pop/30 transition-all focus:outline-none focus:ring-2 focus:ring-brand-pop/30",
							)}
							title={`${fullLabel}: ${STATUS_LABELS[displayStatus]} (click to change)`}
						>
							{WEEKDAY_LABELS[i]}
						</button>
					);
				}

				// Read-only mode (unchanged)
				return (
					<span
						key={day}
						className={cn(
							"rounded-full flex items-center justify-center font-medium",
							bubbleSize,
							STATUS_COLORS[status],
						)}
						title={`${fullLabel}: ${STATUS_LABELS[status] ?? status.replace("_", " ")}`}
					>
						{WEEKDAY_LABELS[i]}
					</span>
				);
			})}
		</div>
	);
}
