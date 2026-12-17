import { Button, Spinner } from "@/components";
import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import { reservationsApi } from "@/lib/api";
import { describeReservationError } from "@/lib/api/reservation-errors";
import type { CreateMultiDayReservationRequest, WorkingHoursConfig } from "@/lib/api";
import { getLocalDateString, parseLocalDate } from "@/lib/utils";
import { isWorkingDay } from "@/lib/working-days";
import { useMutation } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PolicyNotices, TimeDurationFields, usePolicyNotices, useTimeDuration } from "./shared";
import type { SharedBookingProps } from "./types";

const WEEKDAYS_SUNDAY_START = ["S", "M", "T", "W", "T", "F", "S"];
const WEEKDAYS_MONDAY_START = ["M", "T", "W", "T", "F", "S", "S"];

export function MultiDayBookingTab({
	space,
	policy,
	selectedDate,
	isAllDay,
	isAllDayOnly,
	title,
	isBookingForOther,
	organizerUserId,
	attendees,
	isMeetingRoom,
	workingHoursConfig,
	weekStartDay = "monday",
	defaultStartTime,
	defaultDurationMinutes,
	onSuccess,
	onCancel,
	onPendingChange,
}: SharedBookingProps) {
	const p = policy;

	// Multi-day specific state
	const [selectedDates, setSelectedDates] = useState<Set<string>>(new Set([selectedDate]));
	const [conflictingDates, setConflictingDates] = useState<string[]>([]);
	const [error, setError] = useState<string | null>(null);

	// Time and duration management
	const timeDuration = useTimeDuration({
		policy: p,
		defaultStartTime,
		defaultDurationMinutes,
		date: selectedDate,
		workingHoursConfig,
	});

	// Booking window: max bookable date (only when window is enabled)
	const maxBookableDate = useMemo(() => {
		if (!p.booking_window_enabled) return undefined;
		const today = new Date();
		today.setHours(0, 0, 0, 0);
		const max = new Date(today);
		max.setDate(max.getDate() + p.booking_window_days);
		return getLocalDateString(max);
	}, [p.booking_window_enabled, p.booking_window_days]);

	const handleToggleDate = useCallback(
		(dateStr: string) => {
			const newDates = new Set(selectedDates);
			if (newDates.has(dateStr)) {
				newDates.delete(dateStr);
			} else {
				newDates.add(dateStr);
			}
			setSelectedDates(newDates);
			setConflictingDates([]);
		},
		[selectedDates],
	);

	// Create multi-day reservation mutation
	const createMultiDayMutation = useMutation({
		mutationFn: (data: CreateMultiDayReservationRequest) => reservationsApi.createMultiDay(data),
		onSuccess: (response) => {
			if (response.reservations && response.reservations.length > 0) {
				// Query invalidation happens in the modal's onSuccess (useReservationActions).
				onSuccess(response.reservations[0]);
			} else if (response.error) {
				setError(response.error.message || "Failed to create reservations");
				if (response.conflicting_dates) {
					setConflictingDates(response.conflicting_dates);
				}
			}
		},
		onError: (err: unknown) => {
			const errorObj = err as {
				conflicting_dates?: string[];
				message?: string;
			};
			setError(describeReservationError(err, "Failed to create reservations"));
			if (errorObj.conflicting_dates) {
				setConflictingDates(errorObj.conflicting_dates);
			}
		},
	});

	// Notify parent of pending state
	useEffect(() => {
		onPendingChange?.(createMultiDayMutation.isPending);
	}, [createMultiDayMutation.isPending, onPendingChange]);

	const handleSubmit = useCallback(
		(e: React.FormEvent) => {
			e.preventDefault();
			setError(null);
			setConflictingDates([]);

			if (selectedDates.size === 0) {
				setError("Please select at least one date");
				return;
			}

			const delegateUserId = isBookingForOther && organizerUserId ? organizerUserId : undefined;

			const dates = Array.from(selectedDates).sort();

			const multiDayRequest: CreateMultiDayReservationRequest = {
				space_id: String(space._id),
				organizer_user_id: delegateUserId,
				title: title || undefined,
				is_all_day: isAllDay,
				dates,
			};

			// Add time components for timed reservations
			if (!isAllDay) {
				const [startHour, startMin] = timeDuration.startTime.split(":").map(Number);
				const totalMinutes = startHour * 60 + startMin + timeDuration.duration;
				const endHour = Math.floor(totalMinutes / 60) % 24;
				const endMin = totalMinutes % 60;

				multiDayRequest.start_time = `${startHour.toString().padStart(2, "0")}:${startMin.toString().padStart(2, "0")}:00.000`;
				multiDayRequest.end_time = `${endHour.toString().padStart(2, "0")}:${endMin.toString().padStart(2, "0")}:00.000`;
			}

			// Thread attendees for meeting rooms
			if (isMeetingRoom && attendees.length > 0) {
				multiDayRequest.attendees = attendees.map((a) => ({
					email: a.email,
					display_name: a.display_name,
					response_status: "needs_action" as const,
				}));
			}

			createMultiDayMutation.mutate(multiDayRequest);
		},
		[
			space._id,
			title,
			isAllDay,
			selectedDates,
			timeDuration.startTime,
			timeDuration.duration,
			isBookingForOther,
			organizerUserId,
			attendees,
			isMeetingRoom,
			createMultiDayMutation,
		],
	);

	const policyNotices = usePolicyNotices(p);

	return (
		<form onSubmit={handleSubmit} className="space-y-4">
			{error && (
				<div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
					{error}
				</div>
			)}

			{/* Multi-day calendar */}
			<MultiDayCalendar
				selectedDates={selectedDates}
				onToggleDate={handleToggleDate}
				conflictingDates={conflictingDates}
				baseDate={selectedDate}
				workingHoursConfig={workingHoursConfig}
				maxDate={maxBookableDate}
				weekStartDay={weekStartDay}
			/>

			{/* Time and duration (for timed reservations) */}
			{!isAllDay && !isAllDayOnly && (
				<TimeDurationFields
					startTime={timeDuration.startTime}
					endTime={timeDuration.endTime}
					durationHours={timeDuration.durationHours}
					durationMinutes={timeDuration.durationMinutes}
					startTimeOptions={timeDuration.startTimeOptions}
					endTimeOptions={timeDuration.endTimeOptions}
					hourOptions={timeDuration.hourOptions}
					minuteOptions={timeDuration.minuteOptions}
					policy={p}
					onStartTimeChange={timeDuration.handleStartTimeChange}
					onEndTimeChange={timeDuration.handleEndTimeChange}
					onDurationHoursChange={timeDuration.handleDurationHoursChange}
					onDurationMinutesChange={timeDuration.handleDurationMinutesChange}
				/>
			)}

			<PolicyNotices notices={policyNotices} />

			{/* Actions */}
			<div className="flex items-center justify-end gap-3 pt-2">
				<Button
					type="button"
					variant="outline"
					onClick={onCancel}
					disabled={createMultiDayMutation.isPending}
				>
					Cancel
				</Button>
				<Button
					type="submit"
					disabled={createMultiDayMutation.isPending || selectedDates.size === 0}
				>
					{createMultiDayMutation.isPending ? (
						<>
							<Spinner size="sm" className="mr-2" />
							Reserving...
						</>
					) : (
						`Reserve ${selectedDates.size} day${selectedDates.size !== 1 ? "s" : ""}`
					)}
				</Button>
			</div>
		</form>
	);
}

// ---- MultiDayCalendar sub-component (month view) ----

interface MultiDayCalendarProps {
	selectedDates: Set<string>;
	onToggleDate: (date: string) => void;
	conflictingDates: string[];
	baseDate: string;
	workingHoursConfig?: WorkingHoursConfig;
	maxDate?: string;
	weekStartDay?: "sunday" | "monday";
}

function MultiDayCalendar({
	selectedDates,
	onToggleDate,
	conflictingDates,
	baseDate,
	workingHoursConfig,
	maxDate,
	weekStartDay = "monday",
}: MultiDayCalendarProps) {
	const baseDateObj = useMemo(() => parseLocalDate(baseDate), [baseDate]);
	const [viewMonth, setViewMonth] = useState(baseDateObj.getMonth());
	const [viewYear, setViewYear] = useState(baseDateObj.getFullYear());

	const weekdays = weekStartDay === "monday" ? WEEKDAYS_MONDAY_START : WEEKDAYS_SUNDAY_START;

	const todayStr = useMemo(() => getLocalDateString(new Date()), []);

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

	// Can't navigate before the month containing today
	const canGoPrev = useMemo(() => {
		const today = new Date();
		return (
			viewYear > today.getFullYear() ||
			(viewYear === today.getFullYear() && viewMonth > today.getMonth())
		);
	}, [viewYear, viewMonth]);

	// Can't navigate past the month containing maxDate (if set)
	const canGoNext = useMemo(() => {
		if (!maxDate) return true;
		const maxDateObj = parseLocalDate(maxDate);
		return (
			viewYear < maxDateObj.getFullYear() ||
			(viewYear === maxDateObj.getFullYear() && viewMonth < maxDateObj.getMonth())
		);
	}, [viewYear, viewMonth, maxDate]);

	const monthName = useMemo(() => {
		return new Date(viewYear, viewMonth).toLocaleString("default", {
			month: "long",
			year: "numeric",
		});
	}, [viewYear, viewMonth]);

	const conflictSet = useMemo(() => new Set(conflictingDates), [conflictingDates]);

	// Build calendar grid (6×7)
	const calendarDays = useMemo(() => {
		const days: Array<{
			dateStr: string;
			day: number;
			isCurrentMonth: boolean;
			isToday: boolean;
			isSelected: boolean;
			isConflict: boolean;
			isEnabled: boolean;
		}> = [];

		const firstDayOfMonth = new Date(viewYear, viewMonth, 1);
		const daysInMonth = new Date(viewYear, viewMonth + 1, 0).getDate();
		const daysInPrevMonth = new Date(viewYear, viewMonth, 0).getDate();

		let startingDayIndex = firstDayOfMonth.getDay();
		if (weekStartDay === "monday") {
			startingDayIndex = startingDayIndex === 0 ? 6 : startingDayIndex - 1;
		}

		function isDayEnabled(date: Date, dateStr: string): boolean {
			// Past dates disabled
			if (dateStr < todayStr) return false;
			// Beyond booking window disabled
			if (maxDate && dateStr > maxDate) return false;
			// Non-working days disabled
			if (workingHoursConfig && !isWorkingDay(date, workingHoursConfig)) return false;
			return true;
		}

		// Previous month overflow
		for (let i = startingDayIndex - 1; i >= 0; i--) {
			const day = daysInPrevMonth - i;
			const prevMonth = viewMonth === 0 ? 11 : viewMonth - 1;
			const prevYear = viewMonth === 0 ? viewYear - 1 : viewYear;
			const date = new Date(prevYear, prevMonth, day);
			const dateStr = getLocalDateString(date);

			days.push({
				dateStr,
				day,
				isCurrentMonth: false,
				isToday: dateStr === todayStr,
				isSelected: selectedDates.has(dateStr),
				isConflict: conflictSet.has(dateStr),
				isEnabled: isDayEnabled(date, dateStr),
			});
		}

		// Current month
		for (let day = 1; day <= daysInMonth; day++) {
			const date = new Date(viewYear, viewMonth, day);
			const dateStr = getLocalDateString(date);

			days.push({
				dateStr,
				day,
				isCurrentMonth: true,
				isToday: dateStr === todayStr,
				isSelected: selectedDates.has(dateStr),
				isConflict: conflictSet.has(dateStr),
				isEnabled: isDayEnabled(date, dateStr),
			});
		}

		// Next month overflow (fill to 42 = 6 rows)
		const remaining = 42 - days.length;
		for (let day = 1; day <= remaining; day++) {
			const nextMonth = viewMonth === 11 ? 0 : viewMonth + 1;
			const nextYear = viewMonth === 11 ? viewYear + 1 : viewYear;
			const date = new Date(nextYear, nextMonth, day);
			const dateStr = getLocalDateString(date);

			days.push({
				dateStr,
				day,
				isCurrentMonth: false,
				isToday: dateStr === todayStr,
				isSelected: selectedDates.has(dateStr),
				isConflict: conflictSet.has(dateStr),
				isEnabled: isDayEnabled(date, dateStr),
			});
		}

		return days;
	}, [
		viewYear,
		viewMonth,
		weekStartDay,
		todayStr,
		maxDate,
		workingHoursConfig,
		selectedDates,
		conflictSet,
	]);

	// Select all working days in the visible month
	const handleSelectWorkingDays = useCallback(() => {
		const newDates = new Set(selectedDates);
		for (const day of calendarDays) {
			if (day.isCurrentMonth && day.isEnabled && !newDates.has(day.dateStr)) {
				newDates.add(day.dateStr);
			}
		}
		// We need to toggle each new date individually since onToggleDate manages the state
		const toAdd = calendarDays.filter(
			(d) => d.isCurrentMonth && d.isEnabled && !selectedDates.has(d.dateStr),
		);
		for (const d of toAdd) {
			onToggleDate(d.dateStr);
		}
	}, [calendarDays, selectedDates, onToggleDate]);

	// Clear all selected dates (across all months)
	const handleClearAll = useCallback(() => {
		for (const d of selectedDates) {
			onToggleDate(d);
		}
	}, [selectedDates, onToggleDate]);

	return (
		<div>
			<div className="flex items-center justify-between mb-2">
				<span className="block text-sm font-medium text-foreground">Select Dates</span>
				<span className="text-xs text-muted-foreground">{selectedDates.size} selected</span>
			</div>

			{conflictingDates.length > 0 && (
				<div className="mb-3 p-2 bg-orange-50 border border-orange-200 rounded-lg text-xs text-orange-700">
					<strong>Conflicts found:</strong> The highlighted dates are not available. Please deselect
					them to continue.
				</div>
			)}

			{/* Month navigation */}
			<div className="flex items-center justify-between px-1 py-1.5 mb-1">
				<button
					type="button"
					onClick={goToPrevMonth}
					disabled={!canGoPrev}
					className="p-1 hover:bg-muted rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
					aria-label="Previous month"
				>
					<ChevronLeftIcon className="w-4 h-4 text-muted-foreground" />
				</button>
				<span className="text-sm font-semibold text-foreground">{monthName}</span>
				<button
					type="button"
					onClick={goToNextMonth}
					disabled={!canGoNext}
					className="p-1 hover:bg-muted rounded-lg transition-colors disabled:opacity-30 disabled:cursor-not-allowed"
					aria-label="Next month"
				>
					<ChevronRightIcon className="w-4 h-4 text-muted-foreground" />
				</button>
			</div>

			{/* Weekday headers */}
			<div className="grid grid-cols-7 mb-0.5">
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
			<div className="grid grid-cols-7 gap-0.5">
				{calendarDays.map((day) => {
					const isDisabled = !day.isEnabled;

					return (
						<button
							key={day.dateStr}
							type="button"
							onClick={() => !isDisabled && onToggleDate(day.dateStr)}
							disabled={isDisabled}
							className={[
								"w-full aspect-square flex items-center justify-center text-xs rounded-lg transition-colors",
								isDisabled
									? "bg-gray-100 text-gray-400 cursor-not-allowed"
									: day.isSelected
										? day.isConflict
											? "bg-red-500 text-white ring-2 ring-red-300"
											: "bg-pop-500 text-white"
										: day.isToday
											? "font-bold ring-1 ring-pop-500 text-foreground hover:bg-muted"
											: day.isCurrentMonth
												? "text-foreground hover:bg-muted"
												: "text-muted-foreground/50",
							].join(" ")}
						>
							{day.day}
						</button>
					);
				})}
			</div>

			{/* Quick actions */}
			<div className="flex gap-2 mt-2">
				<button
					type="button"
					onClick={handleSelectWorkingDays}
					className="text-xs text-muted-foreground hover:text-foreground transition-colors"
				>
					Select working days
				</button>
				<button
					type="button"
					onClick={handleClearAll}
					className="text-xs text-muted-foreground hover:text-foreground transition-colors"
				>
					Clear all
				</button>
			</div>
		</div>
	);
}
