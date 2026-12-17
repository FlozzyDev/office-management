import type { WorkingHoursConfig } from "@/lib/api";
import { cn, getLocalDateString } from "@/lib/utils";
import {
	DAY_NAMES,
	type DayName,
	formatHoursRange,
	getExceptionForDate,
	getTodayInTimezone,
	getWorkingHoursForDate,
	isWithinWorkingHours,
} from "@/lib/working-days";
import { useMemo, useState } from "react";

interface OfficeHoursDisplayProps {
	/** Working hours configuration */
	config: WorkingHoursConfig | undefined;
	/** Whether the config was inherited from a parent place */
	inheritedFrom?: { name: string; type: string } | null;
	/** Additional CSS classes */
	className?: string;
	/** Hide the leading "Office Hours:" label (compact embedded use). */
	hideLabel?: boolean;
	/** Hide the green/gray status dot (when the pulse is shown elsewhere). */
	hideStatusDot?: boolean;
}

const DAY_LABELS: Record<DayName, string> = {
	sunday: "Sun",
	monday: "Mon",
	tuesday: "Tue",
	wednesday: "Wed",
	thursday: "Thu",
	friday: "Fri",
	saturday: "Sat",
};

const DAY_LABELS_FULL: Record<DayName, string> = {
	sunday: "Sunday",
	monday: "Monday",
	tuesday: "Tuesday",
	wednesday: "Wednesday",
	thursday: "Thursday",
	friday: "Friday",
	saturday: "Saturday",
};

/**
 * OfficeHoursDisplay - Shows "Office Hours" label with today's hours as a clickable trigger.
 *
 * Expands to show the full weekly schedule and upcoming exceptions.
 */
export function OfficeHoursDisplay({
	config,
	inheritedFrom,
	className,
	hideLabel = false,
	hideStatusDot = false,
}: OfficeHoursDisplayProps) {
	const [isExpanded, setIsExpanded] = useState(false);

	// Get today's info — derive in the config's timezone so a user whose
	// browser is in a different North American timezone still sees the
	// correct weekday highlighted as "Today" near midnight.
	const today = useMemo(() => getTodayInTimezone(config?.timezone), [config?.timezone]);
	const todayDayName = DAY_NAMES[today.getDay()];

	// Check if currently within working hours
	const isCurrentlyOpen = useMemo(() => {
		return isWithinWorkingHours(config);
	}, [config]);

	// Get today's hours
	const todayHours = useMemo(() => {
		return getWorkingHoursForDate(today, config);
	}, [today, config]);

	// Get today's exception if any
	const todayException = useMemo(() => {
		return getExceptionForDate(today, config);
	}, [today, config]);

	// Format today's display
	const todayDisplay = useMemo(() => {
		if (todayException) {
			if (todayException.type === "closed") {
				return todayException.description;
			}
			if (todayException.start && todayException.end) {
				return `${formatHoursRange(todayException.start, todayException.end)} (${todayException.description})`;
			}
		}

		if (!todayHours) {
			return "Closed";
		}

		return formatHoursRange(todayHours.start, todayHours.end);
	}, [todayHours, todayException]);

	// Get upcoming exceptions (next 30 days)
	const upcomingExceptions = useMemo(() => {
		if (!config?.exceptions) return [];

		const thirtyDaysLater = new Date(today);
		thirtyDaysLater.setDate(thirtyDaysLater.getDate() + 30);
		const todayStr = getLocalDateString(today);

		return config.exceptions
			.filter((exc) => {
				return exc.date > todayStr && exc.date <= getLocalDateString(thirtyDaysLater);
			})
			.slice(0, 5);
	}, [config?.exceptions, today]);

	// Build weekly schedule display
	const weekSchedule = useMemo(() => {
		if (!config?.schedule) return [];

		return DAY_NAMES.map((day) => {
			const schedule = config.schedule?.[day];
			return {
				day,
				label: DAY_LABELS[day],
				fullLabel: DAY_LABELS_FULL[day],
				isOpen: schedule?.isOpen ?? false,
				hours:
					schedule?.isOpen && schedule.start && schedule.end
						? formatHoursRange(schedule.start, schedule.end)
						: "Closed",
				isToday: day === todayDayName,
			};
		});
	}, [config?.schedule, todayDayName]);

	if (!config) {
		return null;
	}

	return (
		<div className={cn("relative", className)}>
			{/* Trigger: "Office Hours" label + clickable status */}
			<div className="flex items-center gap-1.5">
				{!hideLabel && <span className="text-sm text-muted-foreground">Office Hours:</span>}
				<button
					type="button"
					onClick={() => setIsExpanded(!isExpanded)}
					className={cn(
						"flex items-center gap-1.5 px-2 py-0.5 text-sm rounded-lg transition-colors",
						"hover:bg-foreground/10",
						isExpanded && "bg-foreground/10",
					)}
				>
					{!hideStatusDot && (
						<span
							className={cn(
								"w-2 h-2 rounded-full",
								isCurrentlyOpen ? "bg-emerald-500" : "bg-gray-400",
							)}
						/>
					)}
					<span
						className={
							isCurrentlyOpen ? "text-emerald-600 font-medium" : "text-muted-foreground font-medium"
						}
					>
						{isCurrentlyOpen ? "Open" : "Closed"}
					</span>
					<span className="text-muted-foreground">{todayDisplay}</span>
					<svg
						className={cn(
							"w-3 h-3 text-muted-foreground/60 transition-transform",
							isExpanded && "rotate-180",
						)}
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						aria-hidden="true"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							strokeWidth={2.5}
							d="M19 9l-7 7-7-7"
						/>
					</svg>
				</button>
			</div>

			{/* Expanded dropdown */}
			{isExpanded && (
				<div className="absolute top-full left-0 mt-1.5 w-60 bg-card border border-border rounded-xl shadow-lg z-50">
					{/* Header */}
					<div className="px-3 py-2 border-b border-border">
						<div className="flex items-center justify-between">
							<span className="text-sm font-semibold text-foreground">Office Hours</span>
							{inheritedFrom && (
								<span className="text-xs text-muted-foreground">From {inheritedFrom.name}</span>
							)}
						</div>
						{config.timezone && (
							<span className="text-xs text-muted-foreground">{config.timezone}</span>
						)}
					</div>

					{/* Weekly schedule */}
					<div className="p-2 space-y-0.5">
						{weekSchedule.map((day) => (
							<div
								key={day.day}
								className={cn(
									"flex items-center justify-between px-2 py-1 rounded-lg text-sm",
									day.isToday && "bg-pop-50",
								)}
							>
								<span
									className={cn("font-medium", day.isToday ? "text-pop-700" : "text-foreground")}
								>
									{day.label}
									{day.isToday && <span className="ml-1 text-xs">(Today)</span>}
								</span>
								<span className={cn(day.isOpen ? "text-foreground" : "text-muted-foreground")}>
									{day.hours}
								</span>
							</div>
						))}
					</div>

					{/* Upcoming exceptions */}
					{upcomingExceptions.length > 0 && (
						<>
							<div className="border-t border-border" />
							<div className="p-2">
								<div className="text-xs font-medium text-muted-foreground mb-1 px-2">
									Upcoming Closures
								</div>
								<div className="space-y-0.5">
									{upcomingExceptions.map((exc) => {
										const date = new Date(`${exc.date}T00:00:00`);
										const dateLabel = date.toLocaleDateString("en-US", {
											month: "short",
											day: "numeric",
										});
										return (
											<div
												key={exc.date}
												className="flex items-center justify-between px-2 py-1 text-sm"
											>
												<span className="text-foreground">{exc.description}</span>
												<span
													className={cn(
														"text-xs",
														exc.type === "closed" ? "text-red-500" : "text-orange-500",
													)}
												>
													{dateLabel}
													{exc.type === "modified" &&
														exc.start &&
														exc.end &&
														` (${formatHoursRange(exc.start, exc.end)})`}
												</span>
											</div>
										);
									})}
								</div>
							</div>
						</>
					)}
				</div>
			)}

			{/* Click outside handler */}
			{isExpanded && (
				<div
					className="fixed inset-0 z-40"
					onClick={() => setIsExpanded(false)}
					onKeyDown={() => setIsExpanded(false)}
				/>
			)}
		</div>
	);
}
