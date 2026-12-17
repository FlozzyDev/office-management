import { Button, DatePickerWithWorkingDays, Spinner } from "@/components";
import { reservationsApi } from "@/lib/api";
import { describeReservationError } from "@/lib/api/reservation-errors";
import type { CreateReservationRequest } from "@/lib/api";
import { parseDateTimeInTimezone } from "@/lib/utils";
import { useMutation } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { PolicyNotices, TimeDurationFields, usePolicyNotices, useTimeDuration } from "./shared";
import type { SharedBookingProps } from "./types";

export function SingleBookingTab({
	space,
	policy,
	selectedDate,
	isAllDay,
	isAllDayOnly,
	title,
	isBookingForOther,
	organizerUserId,
	attendees,
	workingHoursConfig,
	weekStartDay,
	defaultStartTime,
	defaultDurationMinutes,
	onSuccess,
	onCancel,
	onPendingChange,
}: SharedBookingProps) {
	const p = policy;

	// Local date state
	const [date, setDate] = useState(selectedDate);
	const [error, setError] = useState<string | null>(null);

	// Sync date from parent
	useEffect(() => {
		setDate(selectedDate);
	}, [selectedDate]);

	// Time and duration management
	const timeDuration = useTimeDuration({
		policy: p,
		defaultStartTime,
		defaultDurationMinutes,
		date,
		workingHoursConfig,
	});

	// Booking window: max bookable date
	const maxBookableDate = useMemo(() => {
		const today = new Date();
		today.setHours(0, 0, 0, 0);
		const max = new Date(today);
		max.setDate(max.getDate() + p.booking_window_days);
		return `${max.getFullYear()}-${String(max.getMonth() + 1).padStart(2, "0")}-${String(max.getDate()).padStart(2, "0")}`;
	}, [p.booking_window_days]);

	// Date validation
	const isDateAllowed = useCallback(
		(dateStr: string) => {
			if (dateStr > maxBookableDate) return false;
			return true;
		},
		[maxBookableDate],
	);

	const handleDateChange = useCallback(
		(newDate: string) => {
			if (isDateAllowed(newDate)) {
				setDate(newDate);
			}
		},
		[isDateAllowed],
	);

	// Create single reservation mutation
	const createMutation = useMutation({
		mutationFn: (data: CreateReservationRequest) => reservationsApi.create(data),
		// Query invalidation happens in the modal's onSuccess (useReservationActions).
		onSuccess: (reservation) => {
			onSuccess(reservation);
		},
		onError: (err: Error) => {
			setError(describeReservationError(err, "Failed to create reservation"));
		},
	});

	// Notify parent of pending state
	useEffect(() => {
		onPendingChange?.(createMutation.isPending);
	}, [createMutation.isPending, onPendingChange]);

	const handleSubmit = useCallback(
		(e: React.FormEvent) => {
			e.preventDefault();
			setError(null);

			const timezone =
				workingHoursConfig?.timezone ?? Intl.DateTimeFormat().resolvedOptions().timeZone;

			const delegateUserId = isBookingForOther && organizerUserId ? organizerUserId : undefined;

			const apiAttendees =
				attendees.length > 0
					? attendees.map((a) => ({
							user_id: a.user_id,
							email: a.email,
							display_name: a.display_name,
							response_status: "needs_action" as const,
						}))
					: undefined;

			let request: CreateReservationRequest;

			if (isAllDay) {
				request = {
					space_id: String(space._id),
					organizer_user_id: delegateUserId,
					title: title || undefined,
					is_all_day: true,
					date,
					attendees: apiAttendees,
				};
			} else {
				const startDate = parseDateTimeInTimezone(date, timeDuration.startTime, timezone);
				const startDateTime = startDate.toISOString();
				const endDate = new Date(startDate.getTime() + timeDuration.duration * 60000);
				const endDateTime = endDate.toISOString();

				request = {
					space_id: String(space._id),
					organizer_user_id: delegateUserId,
					title: title || undefined,
					is_all_day: false,
					date,
					start_datetime: startDateTime,
					end_datetime: endDateTime,
					attendees: apiAttendees,
				};
			}

			createMutation.mutate(request);
		},
		[
			space._id,
			title,
			date,
			timeDuration.startTime,
			timeDuration.duration,
			isAllDay,
			isBookingForOther,
			organizerUserId,
			attendees,
			createMutation,
			workingHoursConfig?.timezone,
		],
	);

	const policyNotices = usePolicyNotices(p);
	const submitLabel = "Reserve";

	return (
		<form onSubmit={handleSubmit} className="space-y-4">
			{error && (
				<div className="p-3 bg-red-50 border border-red-200 rounded-lg text-sm text-red-700">
					{error}
				</div>
			)}

			{/* Date */}
			<div>
				<label htmlFor="date" className="block text-sm font-medium text-foreground mb-1.5">
					Date
				</label>
				<DatePickerWithWorkingDays
					value={date}
					onChange={handleDateChange}
					workingHoursConfig={workingHoursConfig}
					weekStartDay={weekStartDay}
					className="w-full"
					maxDate={maxBookableDate}
				/>
				{p.booking_window_enabled && (
					<p className="mt-1 text-xs text-muted-foreground">
						Can book up to {p.booking_window_days} days in advance
					</p>
				)}
			</div>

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
					disabled={createMutation.isPending}
				>
					Cancel
				</Button>
				<Button type="submit" disabled={createMutation.isPending}>
					{createMutation.isPending ? (
						<>
							<Spinner size="sm" className="mr-2" />
							Reserving...
						</>
					) : (
						submitLabel
					)}
				</Button>
			</div>
		</form>
	);
}
