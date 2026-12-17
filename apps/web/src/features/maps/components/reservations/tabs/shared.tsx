import type { BookingPolicyFields, WorkingHoursConfig } from "@/lib/api";
import { formatMinutes } from "@/lib/time-format";
import {
	type TimeOption,
	generateOfficeTimeOptions,
	getWorkingHoursForDate,
} from "@/lib/working-days";
import { BOOKING_POLICY_DEFAULTS } from "@app/core-domain";
import { useCallback, useEffect, useMemo, useState } from "react";

// ---- Time/Duration hook ----

interface UseTimeDurationOptions {
	policy: Required<BookingPolicyFields>;
	defaultStartTime: string;
	defaultDurationMinutes: number;
	date: string;
	workingHoursConfig?: WorkingHoursConfig;
}

/**
 * Hook that manages start time, end time, and duration state
 * with policy-aware clamping and office-hours filtering.
 * Used by SingleBookingTab and MultiDayBookingTab.
 */
export function useTimeDuration({
	policy,
	defaultStartTime,
	defaultDurationMinutes,
	date,
	workingHoursConfig,
}: UseTimeDurationOptions) {
	const p = policy;

	const [startTime, setStartTime] = useState(defaultStartTime);
	const [durationHours, setDurationHours] = useState(Math.floor(defaultDurationMinutes / 60));
	const [durationMinutes, setDurationMinutes] = useState(defaultDurationMinutes % 60);

	// Sync default start time when policy changes
	useEffect(() => {
		setStartTime(defaultStartTime);
	}, [defaultStartTime]);

	// Sync default duration when policy changes
	useEffect(() => {
		setDurationHours(Math.floor(defaultDurationMinutes / 60));
		setDurationMinutes(defaultDurationMinutes % 60);
	}, [defaultDurationMinutes]);

	const duration = durationHours * 60 + durationMinutes;

	// Filtered start time options based on office hours
	const startTimeOptions = useMemo(
		() => generateOfficeTimeOptions(date, workingHoursConfig, "start"),
		[date, workingHoursConfig],
	);

	// Filtered end time options based on office hours + selected start time
	const endTimeOptions = useMemo(
		() => generateOfficeTimeOptions(date, workingHoursConfig, "end", startTime),
		[date, workingHoursConfig, startTime],
	);

	// Auto-adjust startTime when date changes and current value falls outside office hours
	useEffect(() => {
		if (startTimeOptions.length === 0) return;
		const isValid = startTimeOptions.some((opt) => opt.value === startTime);
		if (!isValid) {
			setStartTime(startTimeOptions[0].value);
		}
	}, [startTimeOptions, startTime]);

	// Hour options for duration - capped by both policy max and remaining office time
	const hourOptions = useMemo(() => {
		const dateObj = new Date(`${date}T12:00:00`);
		const hours = getWorkingHoursForDate(dateObj, workingHoursConfig);

		let maxFromOffice = p.max_duration_minutes;
		if (hours) {
			const [officeEndH, officeEndM] = hours.end.split(":").map(Number);
			const [startH, startM] = startTime.split(":").map(Number);
			const officeEndMinutes = officeEndH * 60 + officeEndM;
			const startMinutes = startH * 60 + startM;
			maxFromOffice = Math.max(0, officeEndMinutes - startMinutes);
		}

		const effectiveMax = Math.min(p.max_duration_minutes, maxFromOffice);
		const maxHours = Math.floor(effectiveMax / 60);
		return Array.from({ length: maxHours + 1 }, (_, i) => ({
			value: i,
			label: `${i}h`,
		}));
	}, [p.max_duration_minutes, date, workingHoursConfig, startTime]);

	const minuteOptions = [
		{ value: 0, label: "0m" },
		{ value: 15, label: "15m" },
		{ value: 30, label: "30m" },
		{ value: 45, label: "45m" },
	];

	// Calculate end time - clamped to office end
	const endTime = useMemo(() => {
		const [startHour, startMin] = startTime.split(":").map(Number);
		const totalMinutes = startHour * 60 + startMin + duration;
		let endHour = Math.floor(totalMinutes / 60) % 24;
		let endMin = totalMinutes % 60;

		// Clamp to office end if we have office hours
		const dateObj = new Date(`${date}T12:00:00`);
		const hours = getWorkingHoursForDate(dateObj, workingHoursConfig);
		if (hours) {
			const [officeEndH, officeEndM] = hours.end.split(":").map(Number);
			const officeEndMinutes = officeEndH * 60 + officeEndM;
			const computedMinutes = endHour * 60 + endMin;
			if (computedMinutes > officeEndMinutes) {
				endHour = officeEndH;
				endMin = officeEndM;
			}
		}

		return `${endHour.toString().padStart(2, "0")}:${endMin.toString().padStart(2, "0")}`;
	}, [startTime, duration, date, workingHoursConfig]);

	const handleEndTimeChange = useCallback(
		(newEndTime: string) => {
			const [startHour, startMin] = startTime.split(":").map(Number);
			const [endHour, endMin] = newEndTime.split(":").map(Number);
			const startMinutesTotal = startHour * 60 + startMin;
			let endMinutesTotal = endHour * 60 + endMin;
			if (endMinutesTotal <= startMinutesTotal) {
				endMinutesTotal += 24 * 60;
			}
			const newDuration = endMinutesTotal - startMinutesTotal;
			const clampedDuration = Math.max(
				p.min_duration_minutes,
				Math.min(p.max_duration_minutes, newDuration),
			);
			setDurationHours(Math.floor(clampedDuration / 60));
			setDurationMinutes(clampedDuration % 60);
		},
		[startTime, p.max_duration_minutes, p.min_duration_minutes],
	);

	const handleDurationHoursChange = useCallback(
		(newHours: number) => {
			const newTotal = newHours * 60 + durationMinutes;
			if (newTotal < p.min_duration_minutes) {
				setDurationHours(Math.floor(p.min_duration_minutes / 60));
				setDurationMinutes(p.min_duration_minutes % 60);
			} else if (newTotal > p.max_duration_minutes) {
				setDurationHours(Math.floor(p.max_duration_minutes / 60));
				setDurationMinutes(p.max_duration_minutes % 60);
			} else {
				setDurationHours(newHours);
			}
		},
		[durationMinutes, p.min_duration_minutes, p.max_duration_minutes],
	);

	const handleDurationMinutesChange = useCallback(
		(newMinutes: number) => {
			const newTotal = durationHours * 60 + newMinutes;
			if (newTotal < p.min_duration_minutes) {
				setDurationHours(Math.floor(p.min_duration_minutes / 60));
				setDurationMinutes(p.min_duration_minutes % 60);
			} else if (newTotal > p.max_duration_minutes) {
				setDurationHours(Math.floor(p.max_duration_minutes / 60));
				setDurationMinutes(p.max_duration_minutes % 60);
			} else {
				setDurationMinutes(newMinutes);
			}
		},
		[durationHours, p.min_duration_minutes, p.max_duration_minutes],
	);

	const handleStartTimeChange = useCallback((newStartTime: string) => {
		setStartTime(newStartTime);
	}, []);

	return {
		startTime,
		endTime,
		duration,
		durationHours,
		durationMinutes,
		startTimeOptions,
		endTimeOptions,
		hourOptions,
		minuteOptions,
		handleStartTimeChange,
		handleEndTimeChange,
		handleDurationHoursChange,
		handleDurationMinutesChange,
	};
}

// ---- Shared sub-components ----

/** Time and duration form fields for timed reservations */
export function TimeDurationFields({
	startTime,
	endTime,
	durationHours,
	durationMinutes,
	startTimeOptions,
	endTimeOptions,
	hourOptions,
	minuteOptions,
	policy,
	onStartTimeChange,
	onEndTimeChange,
	onDurationHoursChange,
	onDurationMinutesChange,
}: {
	startTime: string;
	endTime: string;
	durationHours: number;
	durationMinutes: number;
	startTimeOptions: TimeOption[];
	endTimeOptions: TimeOption[];
	hourOptions: { value: number; label: string }[];
	minuteOptions: { value: number; label: string }[];
	policy: Required<BookingPolicyFields>;
	onStartTimeChange: (time: string) => void;
	onEndTimeChange: (time: string) => void;
	onDurationHoursChange: (hours: number) => void;
	onDurationMinutesChange: (minutes: number) => void;
}) {
	return (
		<div className="space-y-4">
			{/* Start and End Time */}
			<div className="grid grid-cols-2 gap-4">
				<div>
					<label htmlFor="startTime" className="block text-sm font-medium text-foreground mb-1.5">
						Start Time
					</label>
					<select
						id="startTime"
						value={startTime}
						onChange={(e) => onStartTimeChange(e.target.value)}
						className="w-full px-3 py-2 bg-muted border border-border rounded-xl text-foreground focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
					>
						{startTimeOptions.map((opt) => (
							<option key={opt.value} value={opt.value}>
								{opt.label}
							</option>
						))}
					</select>
				</div>
				<div>
					<label htmlFor="endTime" className="block text-sm font-medium text-foreground mb-1.5">
						End Time
					</label>
					<select
						id="endTime"
						value={endTime}
						onChange={(e) => onEndTimeChange(e.target.value)}
						className="w-full px-3 py-2 bg-muted border border-border rounded-xl text-foreground focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
					>
						{endTimeOptions.map((opt) => (
							<option key={opt.value} value={opt.value}>
								{opt.label}
							</option>
						))}
					</select>
				</div>
			</div>

			{/* Duration with hour/minute wheels */}
			<div>
				<label htmlFor="durationHours" className="block text-sm font-medium text-foreground mb-1.5">
					Duration
				</label>
				<div className="flex items-center gap-2">
					<select
						id="durationHours"
						value={durationHours}
						onChange={(e) => onDurationHoursChange(Number(e.target.value))}
						className="flex-1 px-3 py-2 bg-muted border border-border rounded-xl text-foreground text-center focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
						aria-label="Duration hours"
					>
						{hourOptions.map((opt) => (
							<option key={opt.value} value={opt.value}>
								{opt.label}
							</option>
						))}
					</select>
					<span className="text-muted-foreground">:</span>
					<select
						id="durationMinutes"
						value={durationMinutes}
						onChange={(e) => onDurationMinutesChange(Number(e.target.value))}
						className="flex-1 px-3 py-2 bg-muted border border-border rounded-xl text-foreground text-center focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
						aria-label="Duration minutes"
					>
						{minuteOptions.map((opt) => (
							<option key={opt.value} value={opt.value}>
								{opt.label}
							</option>
						))}
					</select>
				</div>
				<p className="mt-1.5 text-xs text-muted-foreground">
					{durationHours > 0 && `${durationHours} hour${durationHours !== 1 ? "s" : ""}`}
					{durationHours > 0 && durationMinutes > 0 && " "}
					{durationMinutes > 0 && `${durationMinutes} min`}
					{durationHours === 0 && durationMinutes === 0 && "Select duration"}
					{policy.min_duration_minutes > BOOKING_POLICY_DEFAULTS.min_duration_minutes &&
						` (min: ${formatMinutes(policy.min_duration_minutes)})`}
				</p>
			</div>
		</div>
	);
}

/** Policy notices section */
export function PolicyNotices({ notices }: { notices: string[] }) {
	if (notices.length === 0) return null;
	return (
		<div className="p-3 bg-muted/50 border border-border rounded-lg">
			<p className="text-xs font-medium text-muted-foreground mb-1.5">Booking policy</p>
			<ul className="space-y-1">
				{notices.map((notice) => (
					<li key={notice} className="text-xs text-muted-foreground flex items-start gap-1.5">
						<span className="w-1 h-1 rounded-full bg-muted-foreground mt-1.5 shrink-0" />
						{notice}
					</li>
				))}
			</ul>
		</div>
	);
}

/** Hook to compute policy notice strings */
export function usePolicyNotices(p: Required<BookingPolicyFields>): string[] {
	return useMemo(() => {
		const notices: string[] = [];
		if (p.check_in_required) {
			notices.push(`Check-in required within ${p.check_in_window_minutes} min of start`);
		}
		if (p.booking_window_enabled) {
			notices.push(
				`Book up to ${p.booking_window_days} day${p.booking_window_days !== 1 ? "s" : ""} in advance`,
			);
		}
		return notices;
	}, [p]);
}
