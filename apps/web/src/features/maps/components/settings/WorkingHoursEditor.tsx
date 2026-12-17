import { TimezoneSelect, getTimezoneLabel } from "@/components/ui";
import type { DaySchedule, WeeklySchedule, WorkingHoursConfig } from "@/lib/api";
import { cn } from "@/lib/utils";
import { DAY_NAMES, DEFAULT_WEEKLY_SCHEDULE, type DayName } from "@/lib/working-days";
import { useMemo } from "react";

interface WorkingHoursEditorProps {
	/** Current working hours config */
	config: WorkingHoursConfig | undefined;
	/** Whether the config is inherited from a parent */
	inheritedFrom: { _id: string; name: string; type: string } | null;
	/** Parent's config (for showing inherited values) */
	parentConfig?: WorkingHoursConfig;
	/** Whether this is a Site (cannot inherit) */
	isSite?: boolean;
	/** A floor: it follows its building and has no switch to set its own hours */
	alwaysInherits?: boolean;
	/** Callback when config changes */
	onChange: (config: Partial<WorkingHoursConfig>) => void;
	/** Whether save is in progress */
	isSaving?: boolean;
}

const DAY_LABELS: Record<DayName, string> = {
	sunday: "Sunday",
	monday: "Monday",
	tuesday: "Tuesday",
	wednesday: "Wednesday",
	thursday: "Thursday",
	friday: "Friday",
	saturday: "Saturday",
};

/**
 * WorkingHoursEditor - Edit weekly schedule and inheritance settings
 */
export function WorkingHoursEditor({
	config,
	inheritedFrom,
	parentConfig,
	isSite = false,
	alwaysInherits = false,
	onChange,
	isSaving = false,
}: WorkingHoursEditorProps) {
	// Track whether we're in "inherit" mode
	const isInheriting = alwaysInherits || (config?.inherits ?? !isSite);

	// Get the effective schedule to display
	const effectiveSchedule = useMemo(() => {
		if (isInheriting && parentConfig?.schedule) {
			return parentConfig.schedule;
		}
		return config?.schedule ?? DEFAULT_WEEKLY_SCHEDULE;
	}, [isInheriting, config?.schedule, parentConfig?.schedule]);

	// Timezone is always owned by the Site and cascaded to children
	const effectiveTimezone = config?.timezone ?? parentConfig?.timezone ?? "America/New_York";

	// Handle inheritance toggle
	const handleInheritToggle = () => {
		if (isSite) return; // Sites can't inherit

		if (isInheriting) {
			// Switching to custom - copy parent's schedule as starting point
			onChange({
				inherits: false,
				schedule: parentConfig?.schedule ?? DEFAULT_WEEKLY_SCHEDULE,
			});
		} else {
			// Switching to inherit
			onChange({
				inherits: true,
			});
		}
	};

	// Handle timezone change
	const handleTimezoneChange = (timezone: string) => {
		onChange({ timezone });
	};

	// Handle day schedule change
	const handleDayChange = (day: DayName, changes: Partial<DaySchedule>) => {
		const currentSchedule = config?.schedule ?? DEFAULT_WEEKLY_SCHEDULE;
		const newSchedule: WeeklySchedule = {
			...currentSchedule,
			[day]: {
				...currentSchedule[day],
				...changes,
			},
		};
		onChange({ schedule: newSchedule });
	};

	return (
		<div className="space-y-4">
			{alwaysInherits && (
				<div className="p-3 bg-muted/50 rounded-lg" data-testid="floor-hours-source">
					<div className="text-sm font-medium text-foreground">
						{inheritedFrom
							? `Hours set on ${inheritedFrom.name} (${inheritedFrom.type})`
							: "Default hours"}
					</div>
					<div className="text-xs text-muted-foreground">
						A floor always follows its building. Change the hours on the building or the site.
					</div>
				</div>
			)}

			{/* Inheritance toggle (not for Sites) */}
			{!isSite && !alwaysInherits && (
				<div className="flex items-center justify-between p-3 bg-muted/50 rounded-lg">
					<div>
						<div className="text-sm font-medium text-foreground">Inherit schedule from parent</div>
						<div className="text-xs text-muted-foreground">
							{isInheriting
								? `Using hours from ${inheritedFrom?.name ?? "parent"}`
								: "Using custom hours for this location"}
						</div>
					</div>
					<button
						type="button"
						onClick={handleInheritToggle}
						disabled={isSaving}
						className={cn(
							"relative inline-flex h-6 w-11 items-center rounded-full transition-colors",
							isInheriting ? "bg-pop-500" : "bg-toggle-track-off",
							isSaving && "opacity-50 cursor-not-allowed",
						)}
					>
						<span
							className={cn(
								"inline-block h-4 w-4 transform rounded-full bg-toggle-knob transition-transform",
								isInheriting ? "translate-x-6" : "translate-x-1",
							)}
						/>
					</button>
				</div>
			)}

			{/* Timezone — editable only on Sites, read-only for Buildings/Floors */}
			<div className="space-y-1">
				<span className="text-sm font-medium text-foreground">Timezone</span>
				{isSite ? (
					<TimezoneSelect
						value={effectiveTimezone}
						onChange={handleTimezoneChange}
						disabled={isSaving}
					/>
				) : (
					<div className="text-sm text-muted-foreground px-3 py-2 bg-muted/30 rounded-lg">
						{getTimezoneLabel(effectiveTimezone) || effectiveTimezone}
						<span className="text-xs ml-2">(set at site level)</span>
					</div>
				)}
			</div>

			{/* Weekly schedule */}
			<div className="space-y-1">
				<span className="text-sm font-medium text-foreground">Weekly Schedule</span>

				<div className="space-y-2">
					{DAY_NAMES.map((day) => {
						const schedule = effectiveSchedule[day];
						const isDisabled = isSaving || (isInheriting && !isSite);

						return (
							<div
								key={day}
								className={cn(
									"flex items-center gap-3 p-2 rounded-lg",
									isInheriting && !isSite && "bg-muted/30",
								)}
							>
								{/* Day name */}
								<div className="w-24 text-sm font-medium text-foreground">{DAY_LABELS[day]}</div>

								{/* Open toggle */}
								<button
									type="button"
									onClick={() => handleDayChange(day, { isOpen: !schedule.isOpen })}
									disabled={isDisabled}
									className={cn(
										"relative inline-flex h-5 w-9 items-center rounded-full transition-colors",
										schedule.isOpen ? "bg-green-500" : "bg-toggle-track-off",
										isDisabled && "opacity-50 cursor-not-allowed",
									)}
								>
									<span
										className={cn(
											"inline-block h-3 w-3 transform rounded-full bg-toggle-knob transition-transform",
											schedule.isOpen ? "translate-x-5" : "translate-x-1",
										)}
									/>
								</button>

								{/* Time inputs */}
								{schedule.isOpen ? (
									<div className="flex items-center gap-2 flex-1">
										<input
											type="time"
											value={schedule.start ?? "08:00"}
											onChange={(e) => handleDayChange(day, { start: e.target.value })}
											disabled={isDisabled}
											className={cn(
												"px-2 py-1 text-sm bg-background border border-border rounded-lg",
												"focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500",
												isDisabled && "opacity-50 cursor-not-allowed",
											)}
										/>
										<span className="text-muted-foreground">to</span>
										<input
											type="time"
											value={schedule.end ?? "18:00"}
											onChange={(e) => handleDayChange(day, { end: e.target.value })}
											disabled={isDisabled}
											className={cn(
												"px-2 py-1 text-sm bg-background border border-border rounded-lg",
												"focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500",
												isDisabled && "opacity-50 cursor-not-allowed",
											)}
										/>
									</div>
								) : (
									<span className="text-sm text-muted-foreground flex-1">Closed</span>
								)}
							</div>
						);
					})}
				</div>
			</div>

			{/* Inherited indicator */}
			{isInheriting && !isSite && !alwaysInherits && inheritedFrom && (
				<div className="text-xs text-muted-foreground italic p-2 bg-muted/30 rounded-lg">
					Schedule inherited from {inheritedFrom.name} ({inheritedFrom.type})
				</div>
			)}
		</div>
	);
}
