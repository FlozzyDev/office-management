import type { WorkingHoursConfig } from "@/lib/api";
import { getLocalDateString, parseLocalDate } from "@/lib/utils";
import {
	getNearestWorkingDay,
	getNextWorkingDay,
	getPreviousWorkingDay,
	isWorkingDay,
} from "@/lib/working-days";
import { useCallback, useMemo } from "react";

interface DateNavigatorProps {
	/** Selected date in YYYY-MM-DD format */
	date: string;
	/** Handler when date changes */
	onChange: (date: string) => void;
	/** Optional: show today button */
	showTodayButton?: boolean;
	/** Site working hours - when provided, navigation skips non-working days */
	workingHoursConfig?: WorkingHoursConfig;
}

/**
 * DateNavigator - Simple date navigator with prev/next buttons
 *
 * When workingHoursConfig is provided, prev/next buttons skip non-working days.
 */
export function DateNavigator({
	date,
	onChange,
	showTodayButton = true,
	workingHoursConfig,
}: DateNavigatorProps) {
	// Parse the date as LOCAL time (not UTC)
	const dateObj = useMemo(() => parseLocalDate(date), [date]);
	// Get today as local date string
	const today = useMemo(() => getLocalDateString(), []);
	const isToday = date === today;

	// Check if current date is a non-working day
	const isNonWorkingDay = useMemo(() => {
		if (!workingHoursConfig) return false;
		return !isWorkingDay(dateObj, workingHoursConfig);
	}, [dateObj, workingHoursConfig]);

	// Format for display
	const displayDate = useMemo(() => {
		return dateObj.toLocaleDateString("en-US", {
			weekday: "short",
			month: "short",
			day: "numeric",
		});
	}, [dateObj]);

	const goToPrev = useCallback(() => {
		if (workingHoursConfig) {
			// Skip to previous working day
			const prev = getPreviousWorkingDay(dateObj, workingHoursConfig);
			onChange(getLocalDateString(prev));
		} else {
			// Simple previous day
			const prev = new Date(dateObj);
			prev.setDate(prev.getDate() - 1);
			onChange(getLocalDateString(prev));
		}
	}, [dateObj, onChange, workingHoursConfig]);

	const goToNext = useCallback(() => {
		if (workingHoursConfig) {
			// Skip to next working day
			const next = getNextWorkingDay(dateObj, workingHoursConfig);
			onChange(getLocalDateString(next));
		} else {
			// Simple next day
			const next = new Date(dateObj);
			next.setDate(next.getDate() + 1);
			onChange(getLocalDateString(next));
		}
	}, [dateObj, onChange, workingHoursConfig]);

	const goToToday = useCallback(() => {
		const todayDate = new Date();
		if (workingHoursConfig) {
			// Go to nearest working day (today if it's a working day)
			const nearest = getNearestWorkingDay(todayDate, workingHoursConfig);
			onChange(getLocalDateString(nearest));
		} else {
			onChange(getLocalDateString());
		}
	}, [onChange, workingHoursConfig]);

	// Check if today is a working day (for showing Today button)
	const isTodayWorkingDay = useMemo(() => {
		if (!workingHoursConfig) return true;
		return isWorkingDay(new Date(), workingHoursConfig);
	}, [workingHoursConfig]);

	return (
		<div className="flex items-center gap-2">
			{/* Previous day button */}
			<button
				type="button"
				onClick={goToPrev}
				className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground transition-colors"
				aria-label={workingHoursConfig ? "Previous working day" : "Previous day"}
			>
				<svg
					className="w-4 h-4"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					aria-hidden="true"
				>
					<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
				</svg>
			</button>

			{/* Date display */}
			<div className="flex items-center gap-2">
				<span
					className={`text-sm font-medium min-w-[100px] text-center ${isNonWorkingDay ? "text-orange-600" : "text-foreground"}`}
				>
					{displayDate}
				</span>
				{isToday && (
					<span className="text-xs bg-pop-100 text-pop-700 px-1.5 py-0.5 rounded-full">Today</span>
				)}
				{isNonWorkingDay && (
					<span className="text-xs bg-orange-100 text-orange-700 px-1.5 py-0.5 rounded-full">
						Closed
					</span>
				)}
			</div>

			{/* Next day button */}
			<button
				type="button"
				onClick={goToNext}
				className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground transition-colors"
				aria-label={workingHoursConfig ? "Next working day" : "Next day"}
			>
				<svg
					className="w-4 h-4"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					aria-hidden="true"
				>
					<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M9 5l7 7-7 7" />
				</svg>
			</button>

			{/* Today button - changes label when today isn't a working day */}
			{showTodayButton && !isToday && (
				<button
					type="button"
					onClick={goToToday}
					className="ml-2 px-2 py-1 text-xs font-medium text-pop-600 hover:bg-pop-50 rounded-lg transition-colors"
				>
					{isTodayWorkingDay ? "Today" : "Nearest"}
				</button>
			)}
		</div>
	);
}
