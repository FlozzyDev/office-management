import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { useClickOutside } from "@/hooks";
import type { WorkingHoursConfig } from "@/lib/api";
import { cn } from "@/lib/utils";
import { getLocalDateString, parseLocalDate } from "@/lib/utils";
import {
	formatWorkingDaysDescription,
	getDayName,
	getExceptionForDate,
	isWorkingDay,
} from "@/lib/working-days";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";

interface DatePickerWithWorkingDaysProps {
	/** Selected date in YYYY-MM-DD format */
	value: string;
	/** Handler when date changes */
	onChange: (date: string) => void;
	/** Working hours configuration (if undefined, all days are enabled) */
	workingHoursConfig?: WorkingHoursConfig;
	/** Additional CSS classes for the trigger button */
	className?: string;
	/** Additional CSS classes for the outer wrapper (the relative container). */
	wrapperClassName?: string;
	/** First day of the week */
	weekStartDay?: "sunday" | "monday";
	/** Disabled state */
	disabled?: boolean;
	/** Aria label for accessibility */
	"aria-label"?: string;
	/** Maximum selectable date in YYYY-MM-DD format (from booking_window_days policy) */
	maxDate?: string;
	/** Show short weekday name (e.g. "Tue, Jan 15, 2024") */
	showWeekday?: boolean;
	/** Controlled open state. When provided, parent owns open/close. */
	open?: boolean;
	/** Called whenever the dropdown should open or close (controlled mode). */
	onOpenChange?: (open: boolean) => void;
	/**
	 * Render a custom trigger node in place of the default pill. Receives
	 * `{ open, toggle, close }` so the parent can wire its own button.
	 * The trigger still renders inside the click-outside-aware wrapper.
	 */
	renderTrigger?: (api: {
		open: boolean;
		toggle: () => void;
		close: () => void;
	}) => React.ReactNode;
}

const WEEKDAYS_SUNDAY_START = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAYS_MONDAY_START = ["M", "T", "W", "T", "F", "S", "S"];

/**
 * DatePickerWithWorkingDays - Date picker that disables non-working days
 *
 * Shows a calendar dropdown where non-working days (based on working hours config)
 * are grayed out and not selectable. Supports date exceptions (holidays, special hours).
 */
export function DatePickerWithWorkingDays({
	value,
	onChange,
	workingHoursConfig,
	className,
	wrapperClassName,
	weekStartDay = "monday",
	disabled = false,
	"aria-label": ariaLabel = "Date",
	maxDate,
	showWeekday = false,
	open: controlledOpen,
	onOpenChange,
	renderTrigger,
}: DatePickerWithWorkingDaysProps) {
	const [internalOpen, setInternalOpen] = useState(false);
	const isControlled = controlledOpen !== undefined;
	const isOpen = isControlled ? controlledOpen : internalOpen;
	const setIsOpen = useCallback(
		(next: boolean) => {
			if (!isControlled) setInternalOpen(next);
			onOpenChange?.(next);
		},
		[isControlled, onOpenChange],
	);
	const containerRef = useRef<HTMLDivElement>(null);

	// Parse the current value for calendar navigation
	const selectedDate = useMemo(() => parseLocalDate(value), [value]);

	// Calendar view month (can be different from selected date when navigating)
	const [viewMonth, setViewMonth] = useState(selectedDate.getMonth());
	const [viewYear, setViewYear] = useState(selectedDate.getFullYear());

	// Reset view to selected date when value changes
	useEffect(() => {
		setViewMonth(selectedDate.getMonth());
		setViewYear(selectedDate.getFullYear());
	}, [selectedDate]);

	// Close dropdown when clicking outside
	useClickOutside(
		containerRef,
		useCallback(() => setIsOpen(false), [setIsOpen]),
	);

	// Get weekday headers based on preference
	const weekdays = weekStartDay === "monday" ? WEEKDAYS_MONDAY_START : WEEKDAYS_SUNDAY_START;

	// Navigate months
	const goToPrevMonth = useCallback(() => {
		if (viewMonth === 0) {
			setViewMonth(11);
			setViewYear((y) => y - 1);
		} else {
			setViewMonth((m) => m - 1);
		}
	}, [viewMonth]);

	const goToNextMonth = useCallback(() => {
		if (viewMonth === 11) {
			setViewMonth(0);
			setViewYear((y) => y + 1);
		} else {
			setViewMonth((m) => m + 1);
		}
	}, [viewMonth]);

	// Build calendar days
	const calendarDays = useMemo(() => {
		const days: Array<{
			date: number;
			dateStr: string;
			isCurrentMonth: boolean;
			isToday: boolean;
			isSelected: boolean;
			isWorkingDay: boolean;
			exception?: { description: string; type: "closed" | "modified" };
		}> = [];

		const today = new Date();
		const todayStr = getLocalDateString(today);

		// Helper: check if a date is enabled (working day + allowed day + within max window)
		function isDayEnabled(date: Date, dateStr: string): boolean {
			const isWorking = workingHoursConfig ? isWorkingDay(date, workingHoursConfig) : true;
			if (!isWorking) return false;
			if (maxDate && dateStr > maxDate) return false;
			return true;
		}

		const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
		const lastDayOfMonth = new Date(viewYear, viewMonth + 1, 0);
		const daysInMonth = lastDayOfMonth.getDate();
		const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

		// Get starting day index
		let startingDayIndex = firstDayOfMonth.getDay();
		if (weekStartDay === "monday") {
			startingDayIndex = startingDayIndex === 0 ? 6 : startingDayIndex - 1;
		}

		// Previous month days
		for (let i = startingDayIndex - 1; i >= 0; i--) {
			const day = daysInPrevMonth - i;
			const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
			const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
			const date = new Date(prevYear, prevMonth, day);
			const dateStr = getLocalDateString(date);
			const exc = getExceptionForDate(date, workingHoursConfig);

			days.push({
				date: day,
				dateStr,
				isCurrentMonth: false,
				isToday: dateStr === todayStr,
				isSelected: dateStr === value,
				isWorkingDay: isDayEnabled(date, dateStr),
				exception: exc ? { description: exc.description, type: exc.type } : undefined,
			});
		}

		// Current month days
		for (let day = 1; day <= daysInMonth; day++) {
			const date = new Date(viewYear, viewMonth, day);
			const dateStr = getLocalDateString(date);
			const exc = getExceptionForDate(date, workingHoursConfig);

			days.push({
				date: day,
				dateStr,
				isCurrentMonth: true,
				isToday: dateStr === todayStr,
				isSelected: dateStr === value,
				isWorkingDay: isDayEnabled(date, dateStr),
				exception: exc ? { description: exc.description, type: exc.type } : undefined,
			});
		}

		// Next month days to fill grid (6 rows)
		const remaining = 42 - days.length;
		for (let day = 1; day <= remaining; day++) {
			const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
			const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
			const date = new Date(nextYear, nextMonth, day);
			const dateStr = getLocalDateString(date);
			const exc = getExceptionForDate(date, workingHoursConfig);

			days.push({
				date: day,
				dateStr,
				isCurrentMonth: false,
				isToday: dateStr === todayStr,
				isSelected: dateStr === value,
				isWorkingDay: isDayEnabled(date, dateStr),
				exception: exc ? { description: exc.description, type: exc.type } : undefined,
			});
		}

		return days;
	}, [viewYear, viewMonth, value, workingHoursConfig, weekStartDay, maxDate]);

	// Handle day click
	const handleDayClick = useCallback(
		(dateStr: string, isWorking: boolean) => {
			if (!isWorking) return;
			onChange(dateStr);
			setIsOpen(false);
		},
		[onChange, setIsOpen],
	);

	// Format the selected date for display in the trigger
	const displayDate = useMemo(() => {
		return selectedDate.toLocaleDateString("en-US", {
			weekday: showWeekday ? "short" : undefined,
			month: "short",
			day: "numeric",
			year: "numeric",
		});
	}, [selectedDate, showWeekday]);

	// Month name for calendar header
	const monthName = useMemo(() => {
		return new Date(viewYear, viewMonth).toLocaleString("default", {
			month: "long",
			year: "numeric",
		});
	}, [viewYear, viewMonth]);

	// Check if selected date is a non-working day
	const selectedIsNonWorking = useMemo(() => {
		if (!workingHoursConfig) return false;
		return !isWorkingDay(selectedDate, workingHoursConfig);
	}, [selectedDate, workingHoursConfig]);

	// Get exception for selected date
	const selectedException = useMemo(() => {
		return getExceptionForDate(selectedDate, workingHoursConfig);
	}, [selectedDate, workingHoursConfig]);

	const triggerApi = useMemo(
		() => ({
			open: isOpen,
			toggle: () => !disabled && setIsOpen(!isOpen),
			close: () => setIsOpen(false),
		}),
		[isOpen, disabled, setIsOpen],
	);

	return (
		<div ref={containerRef} className={cn("relative", wrapperClassName)}>
			{renderTrigger ? (
				renderTrigger(triggerApi)
			) : (
				/* Trigger button */
				<button
					type="button"
					onClick={() => !disabled && setIsOpen(!isOpen)}
					disabled={disabled}
					aria-label={ariaLabel}
					className={cn(
						"flex items-center gap-2 px-3 py-1.5 text-sm bg-muted border border-border rounded-lg",
						"focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500",
						"transition-colors",
						disabled && "opacity-50 cursor-not-allowed",
						selectedIsNonWorking && "border-red-300 bg-red-50",
						className,
					)}
				>
					<svg
						className="w-4 h-4 text-muted-foreground"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						aria-hidden="true"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							strokeWidth={2}
							d="M8 7V3m8 4V3m-9 8h10M5 21h14a2 2 0 002-2V7a2 2 0 00-2-2H5a2 2 0 00-2 2v12a2 2 0 002 2z"
						/>
					</svg>
					<span className={selectedIsNonWorking ? "text-red-600" : ""}>{displayDate}</span>
					{selectedException && (
						<span className="text-xs text-muted-foreground">({selectedException.description})</span>
					)}
					<svg
						className={cn(
							"w-3 h-3 text-muted-foreground transition-transform",
							isOpen && "rotate-180",
						)}
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						aria-hidden="true"
					>
						<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M19 9l-7 7-7-7" />
					</svg>
				</button>
			)}

			{/* Dropdown calendar */}
			{isOpen && (
				<div className="absolute z-50 mt-1 w-[280px] bg-card border border-border rounded-xl shadow-lg">
					{/* Calendar header */}
					<div className="flex items-center justify-between px-3 py-2 border-b border-border">
						<button
							type="button"
							onClick={goToPrevMonth}
							className="p-1 hover:bg-muted rounded-lg transition-colors"
							aria-label="Previous month"
						>
							<ChevronLeftIcon className="w-4 h-4 text-muted-foreground" />
						</button>
						<span className="text-sm font-semibold text-foreground">{monthName}</span>
						<button
							type="button"
							onClick={goToNextMonth}
							className="p-1 hover:bg-muted rounded-lg transition-colors"
							aria-label="Next month"
						>
							<ChevronRightIcon className="w-4 h-4 text-muted-foreground" />
						</button>
					</div>

					{/* Working days info */}
					{workingHoursConfig && (
						<div className="px-3 py-1.5 text-xs text-muted-foreground border-b border-border bg-muted/30">
							Working days: {formatWorkingDaysDescription(workingHoursConfig)}
						</div>
					)}

					{/* Weekday headers */}
					<div className="grid grid-cols-7 px-2 py-1 border-b border-border">
						{weekdays.map((day, i) => (
							<div
								key={`${day}-${i}`}
								className="text-center text-xs font-medium text-muted-foreground py-1"
							>
								{day}
							</div>
						))}
					</div>

					{/* Calendar grid */}
					<div className="grid grid-cols-7 p-2 gap-0.5">
						{calendarDays.map((day) => (
							<button
								key={day.dateStr}
								type="button"
								onClick={() => handleDayClick(day.dateStr, day.isWorkingDay)}
								disabled={!day.isWorkingDay}
								title={
									day.exception
										? day.exception.description
										: !day.isWorkingDay && workingHoursConfig
											? `Office closed on ${getDayName(parseLocalDate(day.dateStr).getDay())}s`
											: undefined
								}
								className={cn(
									"w-8 h-8 text-xs rounded-lg transition-colors relative",
									"focus:outline-none focus:ring-2 focus:ring-pop-500/30",
									// Non-working days
									!day.isWorkingDay && "bg-gray-100 text-gray-400 cursor-not-allowed",
									// Working days
									day.isWorkingDay &&
										!day.isSelected &&
										day.isCurrentMonth &&
										"text-foreground hover:bg-muted",
									day.isWorkingDay &&
										!day.isSelected &&
										!day.isCurrentMonth &&
										"text-muted-foreground hover:bg-muted",
									// Today
									day.isToday &&
										day.isWorkingDay &&
										!day.isSelected &&
										"font-bold ring-1 ring-pop-500",
									day.isToday && !day.isWorkingDay && "font-bold",
									// Selected
									day.isSelected && day.isWorkingDay && "bg-pop-500 text-white hover:bg-pop-600",
									day.isSelected && !day.isWorkingDay && "bg-red-200 text-red-700",
									// Exception indicator
									day.exception && day.isCurrentMonth && "ring-1 ring-orange-400",
								)}
							>
								{day.date}
								{/* Exception dot indicator */}
								{day.exception && day.isCurrentMonth && (
									<span
										className={cn(
											"absolute bottom-0.5 left-1/2 -translate-x-1/2 w-1 h-1 rounded-full",
											day.exception.type === "closed" ? "bg-red-500" : "bg-orange-500",
										)}
									/>
								)}
							</button>
						))}
					</div>

					{/* Quick actions */}
					<div className="flex justify-between px-3 py-2 border-t border-border bg-muted/30">
						<button
							type="button"
							onClick={() => {
								const today = new Date();
								const todayStr = getLocalDateString(today);
								const isTodayWorking = workingHoursConfig
									? isWorkingDay(today, workingHoursConfig)
									: true;
								if (isTodayWorking) {
									onChange(todayStr);
									setIsOpen(false);
								}
							}}
							disabled={workingHoursConfig ? !isWorkingDay(new Date(), workingHoursConfig) : false}
							className={cn(
								"text-xs font-medium px-2 py-1 rounded-lg transition-colors",
								workingHoursConfig && !isWorkingDay(new Date(), workingHoursConfig)
									? "text-muted-foreground cursor-not-allowed"
									: "text-pop-600 hover:bg-pop-50",
							)}
						>
							Today
						</button>
						<button
							type="button"
							onClick={() => setIsOpen(false)}
							className="text-xs text-muted-foreground hover:text-foreground px-2 py-1 rounded-lg transition-colors"
						>
							Cancel
						</button>
					</div>
				</div>
			)}
		</div>
	);
}
