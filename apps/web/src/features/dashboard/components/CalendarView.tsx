import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { InfoIcon } from "@/components/icons/ui-icons";
import { ReservationCard, type ReservationCardData } from "@/components/reservations";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import type { DailyStatusType, ResolvedStatus, StatusDefaults } from "@/lib/api";
import type { WorkingHoursConfig } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatWorkingDaysDescription, getDayNameShort } from "@/lib/working-days";
import { Plus } from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { StatusDropdown, getStatusDisplay } from "./StatusDropdown";

interface CalendarViewProps {
	reservations: ReservationCardData[];
	currentUserId: string;
	onViewOnMap?: (reservation: ReservationCardData) => void;
	onCancel?: (reservation: ReservationCardData) => void;
	onCheckIn?: (reservationId: string) => void;
	onCheckOut?: (reservationId: string) => void;
	/** Optional callback when a day is selected - if provided, skips inline display */
	onDaySelect?: (dateStr: string | null) => void;
	/** Optional callback when a reservation is clicked */
	onReservationClick?: (reservationId: string) => void;
	/** External selected date (controlled mode) */
	selectedDateExternal?: string | null;
	/** Status data keyed by date string (YYYY-MM-DD) */
	statusByDate?: Map<string, ResolvedStatus>;
	/** Month offset controlled by parent (0 = current, -1 = previous, +1 = next) */
	monthOffset?: number;
	/** Hide internal month navigation (when controlled by parent) */
	hideNavigation?: boolean;
	/** First day of the week (sunday or monday) */
	weekStartDay?: "sunday" | "monday";
	/** Site working hours for disabling non-working days */
	workingHoursConfig?: WorkingHoursConfig;
	/** User's default status per day of week */
	statusDefaults?: StatusDefaults;
	/** Callback when status is changed via dropdown */
	onStatusChange?: (dateStr: string, status: DailyStatusType) => void;
	/** Callback to clear manual status (revert to auto) */
	onStatusClear?: (dateStr: string) => void;
	/**
	 * Effective favorite floor for the empty-day "Create Reservation" CTA.
	 * Undefined = no favorite and multi-floor org → CTA links to /maps.
	 */
	favoriteFloorId?: string;
}

// All weekday indices in order starting from Sunday
const ALL_WEEKDAY_INDICES_SUNDAY = [0, 1, 2, 3, 4, 5, 6];
const ALL_WEEKDAY_INDICES_MONDAY = [1, 2, 3, 4, 5, 6, 0];

// Day index to name mapping for status defaults
const DAY_INDEX_TO_KEY: Record<number, keyof StatusDefaults> = {
	0: "sunday",
	1: "monday",
	2: "tuesday",
	3: "wednesday",
	4: "thursday",
	5: "friday",
	6: "saturday",
};

/**
 * Calendar view for displaying reservations in a monthly calendar format.
 * Each day shows a dot indicator for reservations, and clicking a day
 * expands to show the reservations for that day.
 *
 * When workingHours is provided, only working days are shown (e.g., Mon-Fri).
 */
export function CalendarView({
	reservations,
	currentUserId,
	onViewOnMap,
	onCancel,
	onCheckIn,
	onCheckOut,
	onDaySelect,
	onReservationClick,
	selectedDateExternal,
	statusByDate,
	monthOffset,
	hideNavigation = false,
	weekStartDay = "monday",
	workingHoursConfig,
	statusDefaults,
	onStatusChange,
	onStatusClear,
	favoriteFloorId,
}: CalendarViewProps) {
	// Compute working day indices and labels
	const { workingDayIndices, weekdayLabels, nonWorkingDayNames } = useMemo(() => {
		const orderedIndices =
			weekStartDay === "monday" ? ALL_WEEKDAY_INDICES_MONDAY : ALL_WEEKDAY_INDICES_SUNDAY;

		// If no working hours, show all days
		if (!workingHoursConfig?.schedule) {
			return {
				workingDayIndices: orderedIndices,
				weekdayLabels: orderedIndices.map(getDayNameShort),
				nonWorkingDayNames: [] as string[],
			};
		}

		// Build working day indices from schedule
		const schedule = workingHoursConfig.schedule;
		const dayIndexMap: Record<string, number> = {
			sunday: 0,
			monday: 1,
			tuesday: 2,
			wednesday: 3,
			thursday: 4,
			friday: 5,
			saturday: 6,
		};
		const workingSet = new Set<number>();
		for (const [dayName, daySchedule] of Object.entries(schedule)) {
			if (daySchedule.isOpen) {
				workingSet.add(dayIndexMap[dayName]);
			}
		}

		const working = orderedIndices.filter((i) => workingSet.has(i));
		const nonWorking = orderedIndices.filter((i) => !workingSet.has(i));

		return {
			workingDayIndices: working,
			weekdayLabels: working.map(getDayNameShort),
			nonWorkingDayNames: nonWorking.map(getDayNameShort),
		};
	}, [weekStartDay, workingHoursConfig]);
	const [currentDateInternal, setCurrentDateInternal] = useState(new Date());
	const [selectedDateInternal, setSelectedDateInternal] = useState<string | null>(null);

	// Calculate effective current date based on monthOffset if provided
	const currentDate = useMemo(() => {
		if (monthOffset !== undefined) {
			const now = new Date();
			now.setMonth(now.getMonth() + monthOffset);
			return now;
		}
		return currentDateInternal;
	}, [monthOffset, currentDateInternal]);

	// Use external selected date if provided (controlled mode)
	const selectedDate = selectedDateExternal ?? selectedDateInternal;

	// Get the first day of the current month view
	const { year, month, firstDayOfMonth, daysInMonth, daysInPrevMonth, startingDayIndex } =
		useMemo(() => {
			const y = currentDate.getFullYear();
			const m = currentDate.getMonth();
			const firstDay = new Date(y, m, 1);
			const lastDay = new Date(y, m + 1, 0);
			const prevMonthLastDay = new Date(y, m, 0);

			// getDay() returns 0 for Sunday, 1 for Monday, etc.
			// If weekStartDay is "monday", we need to adjust so Monday = 0
			let dayIndex = firstDay.getDay();
			if (weekStartDay === "monday") {
				// Shift Sunday (0) to be 6, and all others back by 1
				dayIndex = dayIndex === 0 ? 6 : dayIndex - 1;
			}

			return {
				year: y,
				month: m,
				firstDayOfMonth: firstDay,
				daysInMonth: lastDay.getDate(),
				daysInPrevMonth: prevMonthLastDay.getDate(),
				startingDayIndex: dayIndex,
			};
		}, [currentDate, weekStartDay]);

	// Group reservations by date string (YYYY-MM-DD)
	const reservationsByDate = useMemo(() => {
		const map = new Map<string, ReservationCardData[]>();

		for (const res of reservations) {
			const dateStr = res.date;
			if (dateStr) {
				const existing = map.get(dateStr) ?? [];
				existing.push(res);
				map.set(dateStr, existing);
			}
		}

		return map;
	}, [reservations]);

	// Navigate months (only used when not controlled by parent)
	const goToPrevMonth = useCallback(() => {
		setCurrentDateInternal((prev) => {
			const newDate = new Date(prev);
			newDate.setMonth(newDate.getMonth() - 1);
			return newDate;
		});
		setSelectedDateInternal(null);
	}, []);

	const goToNextMonth = useCallback(() => {
		setCurrentDateInternal((prev) => {
			const newDate = new Date(prev);
			newDate.setMonth(newDate.getMonth() + 1);
			return newDate;
		});
		setSelectedDateInternal(null);
	}, []);

	const goToToday = useCallback(() => {
		setCurrentDateInternal(new Date());
		setSelectedDateInternal(null);
	}, []);

	// Handle day click
	const handleDayClick = useCallback(
		(dateStr: string) => {
			if (onDaySelect) {
				// Controlled mode - toggle by passing null if clicking same date
				if (selectedDateExternal === dateStr) {
					onDaySelect(null); // Deselect
				} else {
					onDaySelect(dateStr); // Select
				}
			} else {
				// Uncontrolled mode - toggle selection
				setSelectedDateInternal((prev) => (prev === dateStr ? null : dateStr));
			}
		},
		[onDaySelect, selectedDateExternal],
	);

	// Get the month name
	const monthName = firstDayOfMonth.toLocaleString("default", {
		month: "long",
		year: "numeric",
	});

	// Build calendar grid (only working days)
	const calendarDays = useMemo(() => {
		const days: Array<{
			date: number;
			dateStr: string;
			isCurrentMonth: boolean;
			isToday: boolean;
			isPast: boolean;
			reservations: ReservationCardData[];
			status?: ResolvedStatus;
			dayOfWeek: number;
		}> = [];

		const today = new Date();
		const todayStr = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;

		// Set of working day indices for quick lookup
		const workingDaySet = new Set(workingDayIndices);

		// Helper to check if a day of week is a working day
		const isWorkingDayOfWeek = (dayOfWeek: number) => workingDaySet.has(dayOfWeek);

		// Helper to create day object
		const createDay = (dayNum: number, y: number, m: number, isCurrent: boolean) => {
			const dateStr = `${y}-${String(m + 1).padStart(2, "0")}-${String(dayNum).padStart(2, "0")}`;
			const dateObj = new Date(y, m, dayNum);
			const dayOfWeek = dateObj.getDay();

			// Skip non-working days
			if (!isWorkingDayOfWeek(dayOfWeek)) return null;

			return {
				date: dayNum,
				dateStr,
				isCurrentMonth: isCurrent,
				isToday: dateStr === todayStr,
				isPast: dateStr < todayStr,
				reservations: reservationsByDate.get(dateStr) ?? [],
				status: statusByDate?.get(dateStr),
				dayOfWeek,
			};
		};

		// Previous month days to fill the first week
		for (let i = startingDayIndex - 1; i >= 0; i--) {
			const day = daysInPrevMonth - i;
			const prevMonth = month === 0 ? 11 : month - 1;
			const prevYear = month === 0 ? year - 1 : year;
			const dayObj = createDay(day, prevYear, prevMonth, false);
			if (dayObj) days.push(dayObj);
		}

		// Current month days
		for (let day = 1; day <= daysInMonth; day++) {
			const dayObj = createDay(day, year, month, true);
			if (dayObj) days.push(dayObj);
		}

		// Next month days to fill the last week
		// Calculate how many days we need to complete the last row
		const numColumns = workingDayIndices.length;
		const remainder = days.length % numColumns;
		const neededToFillRow = remainder === 0 ? 0 : numColumns - remainder;

		let nextMonthDay = 1;
		let addedNextMonth = 0;
		while (addedNextMonth < neededToFillRow && nextMonthDay <= 31) {
			const nextMonth = month === 11 ? 0 : month + 1;
			const nextYear = month === 11 ? year + 1 : year;
			const dayObj = createDay(nextMonthDay, nextYear, nextMonth, false);
			if (dayObj) {
				days.push(dayObj);
				addedNextMonth++;
			}
			nextMonthDay++;
		}

		return days;
	}, [
		year,
		month,
		startingDayIndex,
		daysInMonth,
		daysInPrevMonth,
		reservationsByDate,
		statusByDate,
		workingDayIndices,
	]);

	// Get reservations for selected date
	const selectedReservations = useMemo(() => {
		if (!selectedDate) return [];
		return reservationsByDate.get(selectedDate) ?? [];
	}, [selectedDate, reservationsByDate]);

	// Format selected date for display
	const selectedDateLabel = useMemo(() => {
		if (!selectedDate) return "";
		// Parse YYYY-MM-DD as local date, not UTC
		const [year, month, day] = selectedDate.split("-").map(Number);
		const date = new Date(year, month - 1, day);
		return date.toLocaleDateString("en-US", {
			weekday: "long",
			month: "long",
			day: "numeric",
		});
	}, [selectedDate]);

	return (
		<div className="space-y-4">
			{/* Calendar Header - hidden when controlled by parent */}
			{!hideNavigation && (
				<div className="flex items-center justify-between">
					<div className="flex items-center gap-2">
						<button
							type="button"
							onClick={goToPrevMonth}
							className="p-2 hover:bg-muted rounded-lg transition-colors"
							aria-label="Previous month"
						>
							<ChevronLeftIcon className="w-5 h-5 text-muted-foreground" />
						</button>
						<h2 className="text-lg font-semibold text-foreground min-w-[180px] text-center">
							{monthName}
						</h2>
						<button
							type="button"
							onClick={goToNextMonth}
							className="p-2 hover:bg-muted rounded-lg transition-colors"
							aria-label="Next month"
						>
							<ChevronRightIcon className="w-5 h-5 text-muted-foreground" />
						</button>
					</div>
					<button
						type="button"
						onClick={goToToday}
						className="px-3 py-1.5 text-sm font-medium text-primary-600 hover:bg-primary-50 rounded-lg transition-colors"
					>
						Today
					</button>
				</div>
			)}

			{/* Schedule Info Banner - above calendar */}
			{workingHoursConfig && nonWorkingDayNames.length > 0 && (
				<div className="px-3 py-1.5 bg-muted/50 border border-border rounded-lg flex items-center gap-2 text-xs text-muted-foreground">
					<InfoIcon className="w-3.5 h-3.5 shrink-0" />
					<span>
						<span className="font-medium">Office hours:</span>{" "}
						{formatWorkingDaysDescription(workingHoursConfig)}
						{nonWorkingDayNames.length > 0 && (
							<span className="text-muted-foreground/70">
								{" "}
								· Closed: {nonWorkingDayNames.join(", ")}
							</span>
						)}
					</span>
				</div>
			)}

			{/* Calendar Grid */}
			<div className="bg-card border border-border rounded-xl overflow-hidden">
				{/* Weekday Headers with Schedule Info */}
				<div
					className="grid border-b border-border"
					style={{
						gridTemplateColumns: `repeat(${workingDayIndices.length}, minmax(0, 1fr))`,
					}}
				>
					{weekdayLabels.map((day, idx) => {
						const dayIndex = workingDayIndices[idx];
						const dayKey = DAY_INDEX_TO_KEY[dayIndex];
						const defaultStatus = statusDefaults?.[dayKey];
						const statusDisplay = defaultStatus ? getStatusDisplay(defaultStatus) : null;

						return (
							<div key={day} className="py-2 text-center">
								<div className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
									{day}
								</div>
								{statusDisplay && (
									<div
										className={cn("text-[9px] mt-0.5", statusDisplay.textClass)}
										title={`Default: ${statusDisplay.label}`}
									>
										{statusDisplay.label}
									</div>
								)}
							</div>
						);
					})}
				</div>

				{/* Calendar Days */}
				<div
					className="grid"
					style={{
						gridTemplateColumns: `repeat(${workingDayIndices.length}, minmax(0, 1fr))`,
					}}
				>
					{calendarDays.map((day, index) => {
						const hasReservations = day.reservations.length > 0;
						const isSelected = day.dateStr === selectedDate;
						const numCols = workingDayIndices.length;
						const isLastColumn = (index + 1) % numCols === 0;
						const totalRows = Math.ceil(calendarDays.length / numCols);
						const isLastRow = index >= (totalRows - 1) * numCols;
						// Compact "Create Reservation" CTA on empty, non-past,
						// non-disabled days — icon-only (month cells are small),
						// same targeting as the week view's pill.
						const showCreateCta =
							!hasReservations && !day.isPast && day.status?.status !== "disabled";

						return (
							<div
								key={day.dateStr}
								// biome-ignore lint/a11y/useSemanticElements: Cannot use <button> because this cell contains nested interactive elements (StatusDropdown button)
								role="button"
								tabIndex={0}
								onClick={() => handleDayClick(day.dateStr)}
								onKeyDown={(e) => {
									if (e.key === "Enter" || e.key === " ") {
										e.preventDefault();
										handleDayClick(day.dateStr);
									}
								}}
								className={cn(
									"relative min-h-[80px] p-2 border-b border-r border-border text-left transition-colors",
									"hover:bg-muted/50 focus:outline-none focus:ring-2 focus:ring-inset focus:ring-primary-500",
									!day.isCurrentMonth && "bg-muted/30",
									isSelected && "bg-primary-50",
									isLastColumn && "border-r-0",
									isLastRow && "border-b-0",
								)}
							>
								<div className="flex flex-col items-center gap-1">
									<span
										className={cn(
											"inline-flex items-center justify-center w-7 h-7 text-sm rounded-full",
											day.isToday && "bg-pop-500 text-white font-bold",
											!day.isToday && day.isCurrentMonth && "text-foreground",
											!day.isToday && !day.isCurrentMonth && "text-muted-foreground",
										)}
									>
										{day.date}
									</span>

									{/* Status Dropdown - centered, clickable */}
									{day.status && day.status.status !== "disabled" && (
										<div
											onClick={(e) => e.stopPropagation()}
											onKeyDown={(e) => e.stopPropagation()}
										>
											<StatusDropdown
												status={day.status.status}
												source={day.status.source}
												canEdit={day.status.canEdit ?? true}
												onStatusChange={(newStatus) => onStatusChange?.(day.dateStr, newStatus)}
												onClearStatus={
													day.status.source === "manual"
														? () => onStatusClear?.(day.dateStr)
														: undefined
												}
												size="sm"
											/>
										</div>
									)}

									{/* Empty-day "Create Reservation" CTA — icon-only (cells are small) */}
									{showCreateCta && (
										<Tooltip>
											<TooltipTrigger asChild>
												<Link
													to={
														favoriteFloorId
															? `/maps/${favoriteFloorId}?date=${day.dateStr}`
															: "/maps"
													}
													aria-label="Create Reservation"
													onClick={(e) => e.stopPropagation()}
													className="inline-flex items-center justify-center w-6 h-6 rounded-full bg-pop-50 text-pop-700 hover:bg-pop-100 transition-colors"
												>
													<Plus className="w-3.5 h-3.5" aria-hidden="true" />
												</Link>
											</TooltipTrigger>
											<TooltipContent>Create Reservation</TooltipContent>
										</Tooltip>
									)}
								</div>

								{/* Reservation indicators */}
								{hasReservations && (
									<div className="mt-1 space-y-0.5">
										{day.reservations.slice(0, 2).map((res) => (
											// biome-ignore lint/a11y/useKeyWithClickEvents: Parent div handles keyboard accessibility
											<span
												key={res._id}
												className={cn(
													"block text-[10px] font-medium truncate px-1 py-0.5 rounded cursor-pointer hover:opacity-80",
													res.status === "confirmed"
														? "bg-pop-100 text-pop-700"
														: "bg-orange-100 text-orange-700",
												)}
												onClick={(e) => {
													e.stopPropagation();
													onReservationClick?.(res._id);
												}}
											>
												{res.space.label || res.space.name}
											</span>
										))}
										{day.reservations.length > 2 && (
											<div className="text-[10px] text-muted-foreground px-1">
												+{day.reservations.length - 2} more
											</div>
										)}
									</div>
								)}
							</div>
						);
					})}
				</div>
			</div>

			{/* Selected Date Reservations - only show inline if not using external callback */}
			{selectedDate && !onDaySelect && (
				<div className="bg-card border border-border rounded-xl p-4">
					<h3 className="text-sm font-semibold text-foreground mb-3">{selectedDateLabel}</h3>

					{selectedReservations.length === 0 ? (
						<p className="text-sm text-muted-foreground">No reservations for this day</p>
					) : (
						<div className="space-y-3">
							{selectedReservations.map((res) => (
								<ReservationCard
									key={res._id}
									reservation={res}
									currentUserId={currentUserId}
									onViewOnMap={onViewOnMap}
									onCancel={onCancel}
									onCheckIn={onCheckIn}
									onCheckOut={onCheckOut}
									showActions={true}
									compact={true}
								/>
							))}
						</div>
					)}
				</div>
			)}
		</div>
	);
}
