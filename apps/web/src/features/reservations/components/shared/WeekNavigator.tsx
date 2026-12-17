import { useMemo } from "react";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { getWeekDateRange } from "../../hooks/useReservationsUrlState";

interface WeekNavigatorProps {
	weekOffset: number;
	onWeekOffsetChange: (offset: number) => void;
	/** Called when "Today" button is clicked (in addition to navigating to week 0) */
	onTodayClick?: () => void;
}

/**
 * Format date as short string (e.g., "Jan 27")
 */
function formatShortDate(date: Date): string {
	return date.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
	});
}

/**
 * Week navigation component with left/right arrows, date range label,
 * and a "This Week" badge or "Today" jump button.
 * Week starts on Monday (ISO week).
 */
export function WeekNavigator({
	weekOffset,
	onWeekOffsetChange,
	onTodayClick,
}: WeekNavigatorProps) {
	const { dateRangeLabel, isCurrentWeek } = useMemo(() => {
		const { weekStart } = getWeekDateRange(weekOffset);
		const weekEnd = new Date(weekStart);
		weekEnd.setDate(weekEnd.getDate() + 6);

		const label = `${formatShortDate(weekStart)} - ${formatShortDate(weekEnd)}`;
		return { dateRangeLabel: label, isCurrentWeek: weekOffset === 0 };
	}, [weekOffset]);

	return (
		<div className="flex items-center gap-2">
			<button
				type="button"
				onClick={() => onWeekOffsetChange(weekOffset - 1)}
				className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
				title="Previous week"
			>
				<ChevronLeftIcon className="w-4 h-4" />
			</button>

			<span className="text-sm text-muted-foreground min-w-[150px] text-center">
				{dateRangeLabel}
			</span>

			<button
				type="button"
				onClick={() => onWeekOffsetChange(weekOffset + 1)}
				className="p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground"
				title="Next week"
			>
				<ChevronRightIcon className="w-4 h-4" />
			</button>

			{isCurrentWeek ? (
				<span className="px-2.5 py-1 text-xs font-bold rounded-full bg-pop-500 text-white uppercase tracking-wide">
					This Week
				</span>
			) : (
				<button
					type="button"
					onClick={() => {
						onWeekOffsetChange(0);
						onTodayClick?.();
					}}
					className="px-2.5 py-1 text-xs font-medium rounded-full bg-muted text-muted-foreground hover:bg-muted/80 transition-colors"
				>
					Today
				</button>
			)}
		</div>
	);
}
