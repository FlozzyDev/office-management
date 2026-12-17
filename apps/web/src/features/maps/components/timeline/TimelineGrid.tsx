import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import { getLocalDateString } from "@/lib/utils";
import { useCallback, useMemo, useRef, useState } from "react";
import { TimelineNowIndicator } from "./TimelineNowIndicator";
import { TimelineReservationBlock } from "./TimelineReservationBlock";
import type { TimelineGridProps } from "./types";
import {
	formatMinutesAsTime,
	generateHourLabels,
	getNowMinutesInTimezone,
	assignTimelineLanes,
	getReservationPosition,
} from "./utils";

/**
 * Format minutes as 12-hour time with minutes (e.g., "9:15am", "2:30pm")
 */
function formatMinutesAs12HourWithMins(minutes: number): string {
	const hours = Math.floor(minutes / 60);
	const mins = minutes % 60;
	const period = hours >= 12 ? "pm" : "am";
	const displayHours = hours === 0 ? 12 : hours > 12 ? hours - 12 : hours;
	return mins === 0
		? `${displayHours}${period}`
		: `${displayHours}:${mins.toString().padStart(2, "0")}${period}`;
}

/**
 * TimelineGrid - The main grid area showing reservations and time slots
 *
 * Renders the day's hours of operation plus a 1-hour buffer on each
 * side. Boundary (off-hours) columns are greyed and non-interactive,
 * with a tooltip explaining why they can't be reserved. Reservations
 * outside the visible window are clipped or skipped.
 */
export function TimelineGrid({
	workingHoursConfig,
	displayRange,
	reservations,
	hourWidth,
	currentUserId,
	viewMode,
	selectedDate,
	onEmptySlotClick,
	onReservationClick,
	bookingDisabled = false,
}: TimelineGridProps) {
	const containerRef = useRef<HTMLDivElement>(null);
	const [hoveredHourIndex, setHoveredHourIndex] = useState<number | null>(null);
	const [hoveredQuarter, setHoveredQuarter] = useState<number | null>(null);

	const hourLabels = useMemo(() => generateHourLabels(displayRange), [displayRange]);

	// Total width is one column per hour boundary (last label marks the right edge).
	const numColumns = Math.max(0, hourLabels.length - 1);

	// Calculate positions for all reservations, dropping any fully outside the range.
	const reservationPositions = useMemo(() => {
		const positioned = reservations
			.filter((r) => r.status !== "cancelled")
			.map((reservation) => ({
				reservation,
				position: getReservationPosition(reservation, displayRange, workingHoursConfig?.timezone),
				isOwn: reservation.organizer.user_id === currentUserId,
			}))
			.filter(
				(entry): entry is typeof entry & { position: NonNullable<typeof entry.position> } =>
					entry.position !== null,
			);
		const { lanes, laneCount } = assignTimelineLanes(positioned.map((entry) => entry.position));
		return positioned.map((entry, index) => ({ ...entry, lane: lanes[index], laneCount }));
	}, [reservations, displayRange, workingHoursConfig?.timezone, currentUserId]);

	const getTimeFromHourClick = useCallback(
		(hourIndex: number, quarterIndex: number): string => {
			const hourMinutes = hourLabels[hourIndex].minutes;
			const totalMinutes = hourMinutes + quarterIndex * 15;
			return formatMinutesAsTime(totalMinutes);
		},
		[hourLabels],
	);

	const handleHourMouseMove = useCallback(
		(e: React.MouseEvent<HTMLDivElement>) => {
			const rect = e.currentTarget.getBoundingClientRect();
			const relativeX = e.clientX - rect.left;
			const quarter = Math.floor((relativeX / hourWidth) * 4);
			setHoveredQuarter(Math.min(3, Math.max(0, quarter)));
		},
		[hourWidth],
	);

	const handleQuarterClick = useCallback(
		(hourIndex: number, quarterIndex: number) => {
			const time = getTimeFromHourClick(hourIndex, quarterIndex);
			onEmptySlotClick(time);
		},
		[getTimeFromHourClick, onEmptySlotClick],
	);

	const isToday = useMemo(() => {
		const today = getLocalDateString();
		return selectedDate === today;
	}, [selectedDate]);

	// In live mode on today's date, snap the cutoff to the next 15-min boundary
	// so the quarter that contains "now" is also locked (you can't reserve a
	// slot that's already in progress). `null` when the past-slot rule doesn't
	// apply (future date, or schedule mode where past inspection is fine).
	const pastCutoffMinutes = useMemo(() => {
		if (viewMode !== "live" || !isToday) return null;
		const nowMin = getNowMinutesInTimezone(workingHoursConfig?.timezone);
		return Math.ceil(nowMin / 15) * 15;
	}, [viewMode, isToday, workingHoursConfig?.timezone]);

	const totalWidth = numColumns * hourWidth;
	const quarterWidth = hourWidth / 4;

	return (
		<div ref={containerRef} className="relative flex-1 bg-card" style={{ minWidth: totalWidth }}>
			<div className="relative h-full min-h-[60px]" style={{ width: totalWidth }}>
				{hourLabels.map((hour, index) => {
					if (index >= numColumns) return null;
					const isOffHours =
						hour.minutes < displayRange.openMinutes || hour.minutes >= displayRange.closeMinutes;

					if (isOffHours) {
						return (
							<Tooltip key={hour.minutes}>
								<TooltipTrigger asChild>
									<div
										className="absolute top-0 bottom-0 border-r border-border bg-gray-100/60 cursor-not-allowed"
										style={{
											left: index * hourWidth,
											width: hourWidth,
										}}
										aria-label="Outside of hours of operation"
									/>
								</TooltipTrigger>
								<TooltipContent>Outside of hours of operation</TooltipContent>
							</Tooltip>
						);
					}

					return (
						<div
							key={hour.minutes}
							className="absolute top-0 bottom-0 border-r border-border"
							style={{
								left: index * hourWidth,
								width: hourWidth,
							}}
							onMouseEnter={() => {
								if (!bookingDisabled) setHoveredHourIndex(index);
							}}
							onMouseLeave={() => {
								setHoveredHourIndex(null);
								setHoveredQuarter(null);
							}}
							onMouseMove={bookingDisabled ? undefined : handleHourMouseMove}
						>
							{[0, 1, 2, 3].map((q) => {
								const quarterMinutes = hour.minutes + q * 15;
								const isPast = pastCutoffMinutes !== null && quarterMinutes < pastCutoffMinutes;
								const slotDisabled = bookingDisabled || isPast;
								const isHovered =
									!slotDisabled && hoveredHourIndex === index && hoveredQuarter === q;
								const timeLabel = formatMinutesAs12HourWithMins(quarterMinutes);
								const titleText = bookingDisabled
									? "Fully booked — no slots available"
									: isPast
										? "This time has already passed"
										: timeLabel;

								return (
									<button
										type="button"
										key={q}
										disabled={slotDisabled}
										className={`absolute top-0 bottom-0 transition-colors border-0 p-0 ${
											slotDisabled ? "cursor-not-allowed" : "cursor-pointer"
										} ${isPast ? "bg-gray-100/50" : "bg-transparent"} ${
											isHovered ? "bg-pop-100" : hoveredHourIndex === index ? "bg-pop-50/50" : ""
										}`}
										style={{
											left: q * quarterWidth,
											width: quarterWidth,
											borderLeft:
												q > 0 && hoveredHourIndex === index && !slotDisabled
													? "1px dashed rgba(234, 179, 8, 0.4)"
													: undefined,
										}}
										onClick={slotDisabled ? undefined : () => handleQuarterClick(index, q)}
										title={titleText}
									>
										{isHovered && (
											<div className="absolute top-1 left-1/2 -translate-x-1/2 bg-pop-600 text-white text-xs px-1.5 py-0.5 rounded whitespace-nowrap z-10 pointer-events-none">
												{timeLabel}
											</div>
										)}
									</button>
								);
							})}
						</div>
					);
				})}

				{/* Reservation blocks */}
				{reservationPositions.map(({ reservation, position, isOwn, lane, laneCount }) => (
					<TimelineReservationBlock
						key={reservation._id}
						reservation={reservation}
						left={position.left}
						width={position.width}
						lane={lane}
						laneCount={laneCount}
						isOwn={isOwn}
						timezone={workingHoursConfig?.timezone}
						onClick={() => onReservationClick(reservation)}
					/>
				))}

				{/* Now indicator (only in live mode and today) */}
				<TimelineNowIndicator
					displayRange={displayRange}
					timezone={workingHoursConfig?.timezone}
					visible={viewMode === "live" && isToday}
				/>
			</div>
		</div>
	);
}
