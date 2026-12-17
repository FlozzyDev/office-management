import {
	DatePickerWithWorkingDays,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components/ui";
import type { WorkingHoursConfig } from "@/lib/api";
import { cn, parseLocalDate } from "@/lib/utils";
import { getWorkingHoursForDate } from "@/lib/working-days";
import { Calendar, Check, ChevronDown } from "lucide-react";
import { useGuardedNavigate } from "@/hooks/useGuardedNavigate";
import { useEffect, useMemo, useState } from "react";
import { AnalogClock } from "../toolbar/AnalogClock";
import { FloorSwitcherDropdown } from "../toolbar/FloorSwitcherDropdown";
import type { MapViewMode } from "../../types";
import { OfficeHoursDisplay } from "../toolbar/OfficeHoursDisplay";

const DEFAULT_DAY_HOURS = { start: "08:00", end: "18:00" } as const;

/** Format 24h "HH:mm" to 12h "h:mm AM/PM" */
function formatTime12h(time24: string): string {
	const [h, m] = time24.split(":").map(Number);
	const period = h >= 12 ? "PM" : "AM";
	const hour12 = h === 0 ? 12 : h > 12 ? h - 12 : h;
	return `${hour12}:${String(m).padStart(2, "0")} ${period}`;
}

/** Generate 15-minute interval time options between two HH:mm strings (inclusive). */
function generateTimeOptions(
	rangeStart: string,
	rangeEnd: string,
): Array<{ value: string; label: string }> {
	const options: Array<{ value: string; label: string }> = [];
	const [startH, startM] = rangeStart.split(":").map(Number);
	const [endH, endM] = rangeEnd.split(":").map(Number);
	const startMinutes = startH * 60 + startM;
	const endMinutes = endH * 60 + endM;
	for (let mins = startMinutes; mins <= endMinutes; mins += 15) {
		const h = Math.floor(mins / 60);
		const m = mins % 60;
		const value = `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
		options.push({ value, label: formatTime12h(value) });
	}
	return options;
}

interface MapInfoPanelProps {
	buildingName: string;
	buildingId: string;
	currentFloorId: string;
	currentFloorName: string;
	workingHoursConfig?: WorkingHoursConfig;
	siteTimezone?: string;

	viewMode: MapViewMode;
	onViewModeChange: (mode: MapViewMode) => void;
	selectedDate: string;
	onDateChange: (date: string) => void;
	selectedTimeStart: string | null;
	selectedTimeEnd: string | null;
	onTimeStartChange: (time: string | null) => void;
	onTimeEndChange: (time: string | null) => void;
	weekStartDay?: "sunday" | "monday";

	/** When true, hide the Live/Pick a Date toggle and live clock (edit mode). */
	hideTimeControls?: boolean;
}

/**
 * Unified map context card — building/floor switcher, office hours,
 * Live/Pick-a-Date toggle, and either an analog clock (Live) or the
 * date+time picker (Pick a Date). Replaces the old LocationPanel +
 * TimePanel pair so the controls live in a single grouping per the
 * COZY1.0 mock.
 */
export function MapInfoPanel({
	buildingName,
	buildingId,
	currentFloorId,
	currentFloorName,
	workingHoursConfig,
	siteTimezone,
	viewMode,
	onViewModeChange,
	selectedDate,
	onDateChange,
	selectedTimeStart,
	selectedTimeEnd,
	onTimeStartChange,
	onTimeEndChange,
	weekStartDay,
	hideTimeControls = false,
}: MapInfoPanelProps) {
	// Guarded: "View all floors" mid-edit asks about unsaved changes first.
	const navigate = useGuardedNavigate();
	const isLive = viewMode === "live";

	// Working hours of the selected date (falls back to 8 AM–6 PM when closed
	// / config missing, so the picker stays usable on closed days).
	const dayHours = useMemo(() => {
		const dateObj = parseLocalDate(selectedDate);
		return getWorkingHoursForDate(dateObj, workingHoursConfig) ?? DEFAULT_DAY_HOURS;
	}, [selectedDate, workingHoursConfig]);

	const startTimeOptions = useMemo(
		() => generateTimeOptions(dayHours.start, dayHours.end).slice(0, -1),
		[dayHours],
	);
	const endTimeOptions = useMemo(() => {
		if (!selectedTimeStart) return [];
		return generateTimeOptions(selectedTimeStart, dayHours.end).slice(1);
	}, [selectedTimeStart, dayHours]);

	const hasAnyTime = !!selectedTimeStart || !!selectedTimeEnd;

	// Date-picker open state. The "Pick a Date" pill is the calendar
	// trigger — clicking it opens the calendar (and switches to schedule
	// mode if not already). Closing without picking just falls back to
	// today (which is already the default).
	const [dateOpen, setDateOpen] = useState(false);

	// Toggling Live → Pick a Date defaults the picker to the office's
	// open/close hours when the user hasn't picked times yet. Re-toggling
	// preserves any prior selection so cycling isn't destructive.
	const handleSwitchToSchedule = () => {
		if (viewMode === "schedule") return;
		if (!selectedTimeStart && !selectedTimeEnd) {
			onTimeStartChange(dayHours.start);
			onTimeEndChange(dayHours.end);
		}
		onViewModeChange("schedule");
	};

	// Live digital time string, ticking every second.
	const [now, setNow] = useState(() => new Date());
	useEffect(() => {
		if (hideTimeControls || !isLive) return;
		const t = setInterval(() => setNow(new Date()), 1000);
		return () => clearInterval(t);
	}, [hideTimeControls, isLive]);
	const liveTimeParts = useMemo(() => {
		const fmt = new Intl.DateTimeFormat("en-US", {
			hour: "numeric",
			minute: "2-digit",
			hour12: true,
			timeZone: siteTimezone,
		});
		const parts = fmt.formatToParts(now);
		const hour = parts.find((p) => p.type === "hour")?.value ?? "";
		const minute = parts.find((p) => p.type === "minute")?.value ?? "";
		const period = parts.find((p) => p.type === "dayPeriod")?.value ?? "";
		return { time: `${hour}:${minute}`, period };
	}, [now, siteTimezone]);

	// Live-mode date label, e.g. "Thursday, May 7", in the site timezone.
	const liveDateLabel = useMemo(
		() =>
			now.toLocaleDateString("en-US", {
				weekday: "long",
				month: "long",
				day: "numeric",
				timeZone: siteTimezone,
			}),
		[now, siteTimezone],
	);

	// Read-only label for the picked date, e.g. "Thursday, May 7, 2026".
	const pickedDateLabel = useMemo(() => {
		const dateObj = parseLocalDate(selectedDate);
		return dateObj.toLocaleDateString("en-US", {
			weekday: "long",
			month: "long",
			day: "numeric",
			year: "numeric",
		});
	}, [selectedDate]);

	return (
		<div className="bg-white/90 backdrop-blur-md border border-gray-100 rounded-2xl shadow-lg shadow-black/5 p-4 w-72 space-y-3">
			{/* Header: building label (with floors-list icon inline) + floor switcher */}
			<div className="min-w-0">
				<div className="flex items-center gap-1.5 mb-0.5">
					<p className="text-[10px] font-semibold uppercase tracking-wider text-gray-500">
						{buildingName}
					</p>
					<button
						type="button"
						onClick={() => navigate("/maps")}
						className="shrink-0 p-0.5 rounded hover:bg-gray-100 transition-colors"
						title="View all floors"
					>
						<img
							src="/icons/icon_org.svg"
							alt=""
							aria-hidden="true"
							className="w-[18px] h-[18px]"
						/>
					</button>
				</div>
				<div className="text-base font-semibold text-foreground leading-tight">
					<FloorSwitcherDropdown
						buildingId={buildingId}
						currentFloorId={currentFloorId}
						currentFloorName={currentFloorName}
					/>
				</div>
			</div>

			{/* Office hours line (no leading dot — pulse moved onto Live toggle) */}
			{workingHoursConfig && (
				<OfficeHoursDisplay config={workingHoursConfig} hideLabel hideStatusDot />
			)}

			{!hideTimeControls && (
				<>
					{/* Live / Pick a Date toggle. The Pick-a-Date pill IS the
					    calendar trigger — DatePickerWithWorkingDays wraps it
					    with the dropdown anchored below. */}
					<div className="flex items-center gap-2">
						<button
							type="button"
							onClick={() => {
								onViewModeChange("live");
								setDateOpen(false);
							}}
							className={`flex items-center gap-1.5 px-2.5 py-1 text-sm font-medium rounded-full transition-colors ${
								isLive ? "text-emerald-700" : "text-gray-500 hover:text-gray-700"
							}`}
						>
							<span
								className={`relative flex h-2 w-2 ${isLive ? "" : "opacity-50"}`}
								aria-hidden="true"
							>
								{isLive && (
									<span className="absolute inline-flex h-full w-full rounded-full bg-emerald-400 opacity-75 animate-ping" />
								)}
								<span className="relative inline-flex h-2 w-2 rounded-full bg-emerald-500" />
							</span>
							Live
						</button>
						<span className="h-4 w-px bg-gray-200" aria-hidden="true" />
						<DatePickerWithWorkingDays
							value={selectedDate}
							onChange={onDateChange}
							workingHoursConfig={workingHoursConfig}
							weekStartDay={weekStartDay}
							showWeekday
							open={dateOpen}
							onOpenChange={setDateOpen}
							wrapperClassName="inline-flex"
							renderTrigger={({ toggle }) => (
								<button
									type="button"
									onClick={() => {
										if (isLive) handleSwitchToSchedule();
										toggle();
									}}
									className={`flex items-center gap-1.5 px-2.5 py-1 text-sm font-medium rounded-full transition-colors ${
										!isLive ? "bg-gray-100 text-foreground" : "text-gray-500 hover:text-gray-700"
									}`}
								>
									<Calendar className="w-3.5 h-3.5" aria-hidden="true" />
									Pick a Date
								</button>
							)}
						/>
					</div>

					{/* Live state: weekday/date + analog clock + digital time */}
					{isLive && (
						<div className="space-y-2 pt-1">
							<div className="text-sm font-medium text-gray-600">{liveDateLabel}</div>
							<div className="flex items-center gap-3">
								<AnalogClock timezone={siteTimezone} size={88} />
								<div className="flex items-baseline gap-1">
									<span className="text-4xl font-semibold tabular-nums text-foreground leading-none">
										{liveTimeParts.time}
									</span>
									{liveTimeParts.period && (
										<span className="text-base font-medium text-gray-500 uppercase">
											{liveTimeParts.period}
										</span>
									)}
								</div>
							</div>
						</div>
					)}

					{/* Pick-a-Date state: read-only date label + time-range pickers */}
					{!isLive && (
						<div className="space-y-2">
							<div className="text-sm font-semibold text-foreground">{pickedDateLabel}</div>
							<div className="flex items-end gap-1.5">
								<TimeSelect
									label="Start"
									value={selectedTimeStart}
									options={startTimeOptions}
									onChange={onTimeStartChange}
								/>
								<TimeSelect
									label="End"
									value={selectedTimeEnd}
									options={endTimeOptions}
									onChange={onTimeEndChange}
									disabled={!selectedTimeStart}
								/>
								{hasAnyTime && (
									<button
										type="button"
										onClick={() => {
											onTimeStartChange(null);
											onTimeEndChange(null);
										}}
										className="mb-1 p-1 text-gray-400 hover:text-foreground rounded-full hover:bg-gray-100 transition-colors"
										title="Clear times"
									>
										<svg
											className="w-3.5 h-3.5"
											fill="none"
											viewBox="0 0 24 24"
											stroke="currentColor"
											aria-hidden="true"
										>
											<path
												strokeLinecap="round"
												strokeLinejoin="round"
												strokeWidth={2}
												d="M6 18L18 6M6 6l12 12"
											/>
										</svg>
									</button>
								)}
							</div>
						</div>
					)}
				</>
			)}
		</div>
	);
}

interface TimeSelectProps {
	label: string;
	value: string | null;
	options: Array<{ value: string; label: string }>;
	onChange: (value: string) => void;
	disabled?: boolean;
}

/**
 * Friendly Radix-powered time dropdown. Pill trigger, soft animations,
 * scrollable list, COZY1.0 palette. Trigger shows the picked time or the
 * label as a placeholder; the option list contains only valid times.
 */
function TimeSelect({ label, value, options, onChange, disabled }: TimeSelectProps) {
	const selectedLabel = options.find((o) => o.value === value)?.label;
	return (
		<div className="flex-1 min-w-0">
			<div className="text-[10px] font-medium uppercase tracking-wider text-gray-500 mb-1 px-1">
				{label}
			</div>
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<button
						type="button"
						disabled={disabled}
						className={cn(
							"w-full flex items-center justify-between gap-1.5 px-3 py-1.5 text-xs rounded-full border border-gray-100 bg-white shadow-sm hover:border-pop-200 hover:shadow transition-all focus:outline-none focus-visible:ring-2 focus-visible:ring-pop-500/30 focus-visible:border-pop-400 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:border-gray-100 disabled:hover:shadow-sm",
							!selectedLabel && "text-gray-400",
						)}
					>
						<span className="truncate font-medium">{selectedLabel ?? label}</span>
						<ChevronDown className="w-3 h-3 text-gray-400 shrink-0" aria-hidden="true" />
					</button>
				</DropdownMenuTrigger>
				<DropdownMenuContent
					align="start"
					sideOffset={6}
					className="z-[100] rounded-2xl border-gray-100 max-h-60 w-[var(--radix-dropdown-menu-trigger-width)] min-w-0 p-1.5 pr-2 [&::-webkit-scrollbar]:w-1.5 [&::-webkit-scrollbar-button]:hidden [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-track]:my-1.5 [&::-webkit-scrollbar-thumb]:bg-gray-300 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:hover:bg-gray-400 [scrollbar-width:thin] [scrollbar-color:#d1d5db_transparent]"
				>
					{options.map((opt) => {
						const isSelected = opt.value === value;
						return (
							<DropdownMenuItem
								key={opt.value}
								onClick={() => onChange(opt.value)}
								className={cn(
									"rounded-xl px-3 py-1.5 text-xs cursor-pointer flex items-center justify-between gap-2",
									isSelected && "bg-pop-50 text-pop-700 font-medium",
								)}
							>
								<span>{opt.label}</span>
								{isSelected && (
									<Check className="w-3.5 h-3.5 text-pop-600 shrink-0" aria-hidden="true" />
								)}
							</DropdownMenuItem>
						);
					})}
				</DropdownMenuContent>
			</DropdownMenu>
		</div>
	);
}
