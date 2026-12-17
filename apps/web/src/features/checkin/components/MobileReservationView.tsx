import { Button } from "@/components/ui/Button";
import { Spinner } from "@/components/ui/Spinner";
import type { BookingPolicyFields, Reservation } from "@/lib/api";
import { reservationsApi } from "@/lib/api";
import { invalidateReservationQueries } from "@/lib/query-keys";
import { useAuthStore } from "@/lib/store";
import { parseDateTimeInTimezone } from "@/lib/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useMemo, useState } from "react";
import {
	buildTimelineSlots,
	formatDuration,
	formatMinutes,
	getAvailableGap,
	minutesToTimeStr,
	snapToInterval,
} from "../utils/schedule-utils";
import { MobileTimelineGrid } from "./MobileTimelineGrid";

interface MobileReservationViewProps {
	spaceId: string;
	spaceName: string;
	reservations: Reservation[];
	/** Bookings the space takes at one time */
	capacity?: number;
	policy: Required<BookingPolicyFields>;
	workStartMin: number;
	workEndMin: number;
	workingHoursTimezone: string;
	onSuccess: () => void;
	onCancel: () => void;
}

const DURATION_PRESETS = [30, 60, 120, 240]; // minutes

function getTodayDateString(): string {
	const d = new Date();
	const year = d.getFullYear();
	const month = String(d.getMonth() + 1).padStart(2, "0");
	const day = String(d.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

export function MobileReservationView({
	spaceId,
	spaceName,
	reservations,
	capacity = 1,
	policy,
	workStartMin,
	workEndMin,
	workingHoursTimezone,
	onSuccess,
	onCancel,
}: MobileReservationViewProps) {
	const currentUser = useAuthStore((s) => s.user);
	const queryClient = useQueryClient();
	const today = getTodayDateString();

	const [selectedStartMin, setSelectedStartMin] = useState<number | null>(null);
	const [selectedDuration, setSelectedDuration] = useState<number>(() =>
		Math.max(policy.min_duration_minutes, Math.min(60, policy.max_duration_minutes)),
	);

	const slots = useMemo(
		() => buildTimelineSlots(reservations, workStartMin, workEndMin, capacity, currentUser?.id),
		[reservations, workStartMin, workEndMin, capacity, currentUser?.id],
	);

	const hasReservations = reservations.some((r) => r.status !== "cancelled");

	// Policy mode
	const isAllDayOnly = policy.allowed_booking_modes === "all_day_only";
	const isTimedOnly = policy.allowed_booking_modes === "timed_only";
	const showAllDay = !isTimedOnly && !hasReservations;
	const showTimeline = !isAllDayOnly;

	// Compute available gap for current selection
	const availableGap = useMemo(() => {
		if (selectedStartMin == null) return null;
		return getAvailableGap(slots, selectedStartMin);
	}, [slots, selectedStartMin]);

	// Compute max duration based on gap and policy
	const maxDuration = useMemo(() => {
		if (selectedStartMin == null || !availableGap) return policy.max_duration_minutes;
		const maxByGap = availableGap.endMin - selectedStartMin;
		return Math.min(maxByGap, policy.max_duration_minutes);
	}, [selectedStartMin, availableGap, policy.max_duration_minutes]);

	// Clamp duration when selection changes
	const effectiveDuration = useMemo(() => {
		const clamped = Math.max(policy.min_duration_minutes, Math.min(selectedDuration, maxDuration));
		return clamped;
	}, [selectedDuration, maxDuration, policy.min_duration_minutes]);

	const selectedEndMin = selectedStartMin != null ? selectedStartMin + effectiveDuration : null;

	const handleTapAvailable = useCallback((minute: number) => {
		const snapped = snapToInterval(minute);
		setSelectedStartMin(snapped);
	}, []);

	const handleDurationSelect = useCallback((minutes: number) => {
		setSelectedDuration(minutes);
	}, []);

	// Mutation for creating reservation
	const createMutation = useMutation({
		mutationFn: (data: Parameters<typeof reservationsApi.create>[0]) =>
			reservationsApi.create(data),
		onSuccess: () => {
			void invalidateReservationQueries(queryClient);
			onSuccess();
		},
	});

	function handleReserveTimed() {
		if (selectedStartMin == null || selectedEndMin == null) return;

		const startTimeStr = minutesToTimeStr(selectedStartMin);
		const endTimeStr = minutesToTimeStr(selectedEndMin);
		const startUtc = parseDateTimeInTimezone(today, startTimeStr, workingHoursTimezone);
		const endUtc = parseDateTimeInTimezone(today, endTimeStr, workingHoursTimezone);

		createMutation.mutate({
			space_id: spaceId,
			is_all_day: false,
			date: today,
			start_datetime: startUtc.toISOString(),
			end_datetime: endUtc.toISOString(),
		});
	}

	function handleReserveAllDay() {
		createMutation.mutate({
			space_id: spaceId,
			is_all_day: true,
			date: today,
		});
	}

	const isSubmitting = createMutation.isPending;
	const hasTimedSelection = selectedStartMin != null && selectedEndMin != null;
	const buttonLabel = "Reserve";

	return (
		<div className="flex flex-col flex-1 w-full">
			{/* Header */}
			<div className="flex items-center gap-3 mb-5">
				<button
					type="button"
					onClick={onCancel}
					className="w-8 h-8 flex items-center justify-center rounded-full hover:bg-muted transition-colors"
					aria-label="Go back"
				>
					<svg
						className="w-5 h-5 text-foreground"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						strokeWidth={2}
						aria-hidden="true"
					>
						<path strokeLinecap="round" strokeLinejoin="round" d="M15.75 19.5 8.25 12l7.5-7.5" />
					</svg>
				</button>
				<h2 className="text-lg font-semibold text-foreground truncate">Reserve {spaceName}</h2>
			</div>

			{/* Error */}
			{createMutation.isError && (
				<div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
					{(createMutation.error as Error)?.message || "Failed to create reservation"}
				</div>
			)}

			{/* Book All Day card */}
			{showAllDay && (
				<div className="w-full bg-card border border-border rounded-2xl p-4 mb-4">
					<div className="flex items-center justify-between">
						<div className="min-w-0">
							<p className="text-sm font-medium text-foreground">Book All Day</p>
							<p className="text-xs text-muted-foreground mt-0.5">
								{formatMinutes(workStartMin)} – {formatMinutes(workEndMin)}
							</p>
						</div>
						<Button
							size="sm"
							variant="primary"
							onClick={handleReserveAllDay}
							disabled={isSubmitting}
						>
							{isSubmitting ? <Spinner size="sm" /> : buttonLabel}
						</Button>
					</div>
				</div>
			)}

			{/* Timeline */}
			{showTimeline && (
				<div className="w-full bg-card border border-border rounded-2xl p-4 mb-4 overflow-hidden">
					<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
						Tap a time to reserve
					</h3>
					<MobileTimelineGrid
						reservations={reservations}
						workStartMin={workStartMin}
						workEndMin={workEndMin}
						capacity={capacity}
						selectedStartMin={selectedStartMin}
						selectedEndMin={selectedEndMin}
						onTapAvailable={handleTapAvailable}
						currentUserId={currentUser?.id}
					/>
				</div>
			)}

			{/* Duration bar */}
			{showTimeline && hasTimedSelection && selectedStartMin != null && selectedEndMin != null && (
				<div className="w-full bg-card border border-border rounded-2xl p-4 mb-4 space-y-3">
					{/* Time summary */}
					<p className="text-sm font-medium text-foreground text-center">
						{formatMinutes(selectedStartMin)} – {formatMinutes(selectedEndMin)}
						<span className="text-muted-foreground ml-1.5">
							({formatDuration(selectedStartMin, selectedEndMin)})
						</span>
					</p>

					{/* Preset buttons */}
					<div className="flex items-center justify-center gap-2">
						{DURATION_PRESETS.map((preset) => {
							const isDisabled = preset < policy.min_duration_minutes || preset > maxDuration;
							const isActive = effectiveDuration === preset;
							const label = preset >= 60 ? `${preset / 60}h` : `${preset}m`;

							return (
								<button
									type="button"
									key={preset}
									onClick={() => handleDurationSelect(preset)}
									disabled={isDisabled}
									className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors ${
										isActive
											? "bg-pop-500 text-white"
											: isDisabled
												? "bg-muted/50 text-muted-foreground/40 cursor-not-allowed"
												: "bg-muted text-foreground hover:bg-muted/80"
									}`}
								>
									{label}
								</button>
							);
						})}
					</div>
				</div>
			)}

			{/* Spacer to push sticky bar down */}
			<div className="flex-1" />

			{/* Sticky bottom bar */}
			{showTimeline && (
				<div className="sticky bottom-0 bg-background border-t border-border pt-4 pb-2 -mx-6 px-6 flex items-center gap-3">
					<Button
						size="md"
						variant="ghost"
						className="flex-1"
						onClick={onCancel}
						disabled={isSubmitting}
					>
						Cancel
					</Button>
					<Button
						size="md"
						variant="primary"
						className="flex-1"
						onClick={handleReserveTimed}
						disabled={!hasTimedSelection || isSubmitting}
					>
						{isSubmitting ? <Spinner size="sm" /> : buttonLabel}
					</Button>
				</div>
			)}

			{/* For all_day_only mode, just show a back button */}
			{isAllDayOnly && (
				<div className="pt-4">
					<Button
						size="md"
						variant="ghost"
						className="w-full"
						onClick={onCancel}
						disabled={isSubmitting}
					>
						Cancel
					</Button>
				</div>
			)}
		</div>
	);
}
