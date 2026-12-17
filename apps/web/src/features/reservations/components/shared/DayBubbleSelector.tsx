import { useMemo } from "react";
import { cn } from "@/lib/utils";

const WEEKDAY_LABELS = ["M", "T", "W", "T", "F", "S", "S"];
const WEEKDAY_NAMES = [
	"Monday",
	"Tuesday",
	"Wednesday",
	"Thursday",
	"Friday",
	"Saturday",
	"Sunday",
];

interface DayBubbleSelectorProps {
	/** Selected day indices (0=Mon, 1=Tue, ..., 6=Sun) */
	selectedDays: number[];
	/** Callback when selection changes */
	onSelectedDaysChange: (days: number[]) => void;
	/** Start date of the current week (Monday), used for tooltips */
	weekStartDate: Date;
}

/**
 * Interactive day-of-week selector with 7 clickable bubbles (M T W T F S S).
 * Multi-select: click toggles individual days.
 * When all or none are selected, all reservations are shown.
 */
export function DayBubbleSelector({
	selectedDays,
	onSelectedDaysChange,
	weekStartDate,
}: DayBubbleSelectorProps) {
	// Whether no specific filter is active (show all days)
	const allActive = selectedDays.length === 0 || selectedDays.length === 7;

	// Compute actual dates for each day of the week
	const dayDates = useMemo(() => {
		return WEEKDAY_LABELS.map((_, i) => {
			const date = new Date(weekStartDate);
			date.setDate(date.getDate() + i);
			return date;
		});
	}, [weekStartDate]);

	const handleDayClick = (dayIndex: number) => {
		if (allActive) {
			// All are shown — deselect clicked day (keep the other 6)
			const allDays = [0, 1, 2, 3, 4, 5, 6];
			onSelectedDaysChange(allDays.filter((d) => d !== dayIndex));
		} else if (selectedDays.includes(dayIndex)) {
			// Deselect this day
			const next = selectedDays.filter((d) => d !== dayIndex);
			onSelectedDaysChange(next);
		} else {
			// Add this day
			onSelectedDaysChange([...selectedDays, dayIndex]);
		}
	};

	return (
		<div className="flex items-center gap-1">
			{WEEKDAY_LABELS.map((label, i) => {
				const isSelected = allActive || selectedDays.includes(i);
				const dateStr = dayDates[i].toLocaleDateString("en-US", {
					month: "short",
					day: "numeric",
				});

				return (
					<button
						key={WEEKDAY_NAMES[i]}
						type="button"
						onClick={() => handleDayClick(i)}
						className={cn(
							"w-8 h-8 rounded-full flex items-center justify-center text-sm font-medium transition-all duration-150",
							isSelected
								? "bg-pop-500 text-white shadow-sm"
								: "bg-muted text-muted-foreground hover:bg-muted/80",
						)}
						title={`${WEEKDAY_NAMES[i]}, ${dateStr}`}
					>
						{label}
					</button>
				);
			})}
		</div>
	);
}
