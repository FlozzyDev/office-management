import { Button } from "@/components";
import { getCheckInWindow } from "@/components/reservations/check-in-eligibility";
import { cn } from "@/lib/utils";
import { useCallback, useEffect, useMemo, useState } from "react";
import { DateNavigator } from "../reservations";
import { TimelineCheckInButton } from "./TimelineCheckInButton";
import { TimelineGrid } from "./TimelineGrid";
import { TimelineHeader } from "./TimelineHeader";
import type { ResourceTimelinePanelProps } from "./types";
import { DEFAULT_HOUR_WIDTH } from "./types";
import { computeOccupancyStatus, getDisplayRange } from "./utils";

const STATUS_LABEL = {
	open: "Open",
	partial: "Partially Open",
	booked: "Booked",
} as const;

const STATUS_COLOR = {
	open: "text-pop-600",
	partial: "text-orange-600",
	booked: "text-red-600",
} as const;

/**
 * ResourceTimelinePanel - Floating bottom card showing the day's timeline.
 *
 * Slides up into view when a reservable space is selected.
 */
export function ResourceTimelinePanel({
	space,
	spaceType,
	reservations,
	selectedDate,
	onDateChange,
	workingHoursConfig,
	currentUserId,
	viewMode,
	availability,
	openSlots,
	onClose,
	onReserve,
	onSelectReservation,
	checkInWindowMinutes,
	onCheckIn,
	totalFloorReservations,
}: ResourceTimelinePanelProps) {
	const spaceLabel = space.label || space.name || "Space";
	const spaceTypeName = spaceType?.name;

	// ── One-click check-in on the user's own pending reservation ────────
	// Re-evaluate every 30s so the button flips to "open" (and starts
	// dancing) while the panel sits open.
	const [nowTick, setNowTick] = useState(() => Date.now());
	useEffect(() => {
		const interval = setInterval(() => setNowTick(Date.now()), 30_000);
		return () => clearInterval(interval);
	}, []);

	const checkInTarget = useMemo(() => {
		if (!currentUserId || !onCheckIn) return null;
		const mine = reservations.filter(
			(r) =>
				r.status === "confirmed" &&
				// pending (required) or not_required (optional) — both can check in
				(r.check_in_status === "pending" || r.check_in_status === "not_required") &&
				(r.organizer?.user_id === currentUserId ||
					(r.attendees ?? []).some((a) => a.user_id === currentUserId)),
		);
		if (mine.length === 0) return null;

		const now = new Date(nowTick);
		const states = mine.map((reservation) => ({
			reservation,
			// by-place reservations aren't /my-enriched — inject the resolved
			// policy window so eligibility matches what the server enforces
			windowState: getCheckInWindow(
				checkInWindowMinutes !== undefined
					? { ...reservation, check_in_window_minutes: checkInWindowMinutes }
					: reservation,
				now,
			),
		}));
		// Prefer a reservation whose window is OPEN; otherwise the next upcoming
		return (
			states.find((s) => s.windowState.state === "open") ??
			states.find((s) => s.windowState.state === "upcoming") ??
			null
		);
	}, [reservations, currentUserId, onCheckIn, checkInWindowMinutes, nowTick]);

	const handleEmptySlotClick = useCallback(
		(startTime: string) => {
			onReserve(startTime);
		},
		[onReserve],
	);

	const displayRange = useMemo(
		() => getDisplayRange(workingHoursConfig, selectedDate),
		[workingHoursConfig, selectedDate],
	);

	const occupancyStatus = useMemo(
		() => computeOccupancyStatus(reservations, displayRange, undefined, space.slots ?? 1),
		[reservations, displayRange, space.slots],
	);

	const showFloorContext = occupancyStatus === "open" && totalFloorReservations !== undefined;

	// Unavailable means owner-restricted in this codebase. Show a greyed-
	// out grid with a centered "Space assigned and unavailable" overlay
	// and disable the Reserve button so the user can't even try.
	const isUnavailable = availability === "unavailable";

	// Fully booked means no slot in the displayed range is open — disable
	// empty-slot clicks on the grid so the reservation modal can't launch
	// from a gap between blocks. Existing reservation blocks stay
	// clickable so users can still inspect who has the space.
	const isFullyBooked = occupancyStatus === "booked";

	// A multi resource with every slot taken for the time being viewed.
	const isFullForViewedTime = (space.slots ?? 1) > 1 && openSlots === 0;

	// When the office is closed for the day there's no real grid to draw,
	// but the floating card should still hold its normal width so the
	// surrounding UI doesn't jump. 12 hour-columns matches the typical
	// open-day layout.
	const closedMinWidth = 12 * DEFAULT_HOUR_WIDTH;

	return (
		<div className="h-full flex flex-col">
			{/* Header */}
			<div className="relative flex items-center px-4 py-3 border-b border-border">
				{/* Left: Space info */}
				<div className="flex items-center gap-3 max-w-[240px]">
					<div className="flex flex-col min-w-0">
						<span className="text-sm font-semibold text-foreground truncate">{spaceLabel}</span>
						<span className="text-xs text-muted-foreground truncate">
							{spaceTypeName || "Space"}
							{" · "}
							<span className={cn("font-medium", STATUS_COLOR[occupancyStatus])}>
								{STATUS_LABEL[occupancyStatus]}
							</span>
							{showFloorContext ? ` (${totalFloorReservations} on floor)` : ""}
						</span>
					</div>
				</div>

				{/* Center: Date navigator */}
				<div className="absolute left-1/2 -translate-x-1/2 flex items-center">
					<DateNavigator date={selectedDate} onChange={onDateChange} showTodayButton={true} />
				</div>

				{/* Right: Check In + Reserve + Close */}
				<div className="flex items-center gap-2 ml-auto">
					{checkInTarget && onCheckIn && (
						<TimelineCheckInButton
							windowState={checkInTarget.windowState}
							onCheckIn={() => onCheckIn(checkInTarget.reservation._id)}
						/>
					)}
					{space.is_reservable && isFullForViewedTime && (
						<span className="text-xs text-muted-foreground" data-testid="timeline-full-note">
							Fully booked for this time
						</span>
					)}
					{space.is_reservable && (
						<Button
							size="sm"
							variant="primary"
							onClick={() => onReserve()}
							disabled={
								occupancyStatus === "booked" ||
								displayRange.isClosed ||
								isUnavailable ||
								isFullForViewedTime
							}
							data-testid="timeline-reserve-button"
						>
							Reserve Space
						</Button>
					)}
					<button
						type="button"
						onClick={onClose}
						className="p-1.5 rounded-lg hover:bg-muted text-muted-foreground transition-colors"
						aria-label="Close timeline"
					>
						<svg
							className="w-5 h-5"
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
				</div>
			</div>

			{/* Timeline body — three states:
			    1. Closed: sized-up "Closed Today" banner that holds the
			       card's normal width (~12h) so the layout doesn't jump.
			    2. Unavailable (owner-restricted): real grid rendered
			       greyed-out beneath a centered "Space assigned and
			       unavailable" overlay.
			    3. Normal: TimelineHeader + TimelineGrid as usual. */}
			{displayRange.isClosed ? (
				<div
					className="flex-1 flex items-center justify-center bg-gray-100"
					style={{ minWidth: closedMinWidth }}
				>
					<span className="text-xl font-medium text-gray-500">Closed Today</span>
				</div>
			) : (
				<div className="flex-1 flex flex-col overflow-x-auto overflow-y-hidden relative">
					<div
						className={cn(
							"flex-1 min-h-0 flex flex-col",
							isUnavailable && "opacity-40 pointer-events-none",
						)}
					>
						<TimelineHeader displayRange={displayRange} hourWidth={DEFAULT_HOUR_WIDTH} />
						<TimelineGrid
							reservations={reservations}
							workingHoursConfig={workingHoursConfig}
							displayRange={displayRange}
							selectedDate={selectedDate}
							viewMode={viewMode}
							currentUserId={currentUserId}
							hourWidth={DEFAULT_HOUR_WIDTH}
							onEmptySlotClick={handleEmptySlotClick}
							onReservationClick={onSelectReservation}
							bookingDisabled={isFullyBooked}
						/>
					</div>
					{isUnavailable && (
						<div className="absolute inset-0 flex items-center justify-center pointer-events-none">
							<span className="text-sm font-semibold text-gray-700 bg-white/95 px-3 py-1.5 rounded-full shadow-sm border border-gray-100">
								Space assigned and unavailable
							</span>
						</div>
					)}
				</div>
			)}
		</div>
	);
}
