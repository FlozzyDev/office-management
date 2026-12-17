import type { Reservation } from "@/lib/api";
import { formatTime } from "@/lib/time-format";
import { useCallback, useState } from "react";
import type { SpaceAvailabilityStatus, SpaceScheduleInfo } from "../../types";
import { AVAILABILITY_COLORS } from "../../types";

/** Gap between cursor and tooltip edge */
const CURSOR_GAP = 12;
/** Minimum distance from viewport edge */
const EDGE_PADDING = 8;

interface SpaceHoverTooltipProps {
	/** Space label to display */
	label: string;
	/** Current availability status */
	availability: SpaceAvailabilityStatus;
	/** Active reservation if space is booked */
	activeReservation?: Reservation | null;
	/** Position of the tooltip (screen coordinates) */
	position: { x: number; y: number };
	/** Whether the tooltip is visible */
	visible: boolean;
	/** Site timezone for displaying times */
	timezone?: string;
	/** When true, the hovered space is an area-backed Space (Meeting Room / Office).
	 *  Enables the "Available now / in X min / Booked all day" status line. */
	isArea?: boolean;
	/** Forward-looking schedule info for the hovered space. Drives the status line. */
	scheduleInfo?: SpaceScheduleInfo | null;
	/** Why the space is restricted for this viewer, e.g. "Assigned to Sales" */
	restrictionLabel?: string | null;
}

/** Format the next-available line. Returns null when nothing meaningful to say. */
function formatNextAvailable(
	availability: SpaceAvailabilityStatus,
	info: SpaceScheduleInfo | null | undefined,
	timezone: string | undefined,
): string | null {
	if (!info) return null;
	if (info.bookedAllDay) return "Booked all day";

	// Currently booked — point at when it frees up next.
	if (availability === "booked" && info.freeAt) {
		return `Free at ${formatTime(info.freeAt, timezone)}`;
	}

	if (availability === "available") {
		if (!info.nextReservationStart) return "Available now";
		const minutes = Math.round((info.nextReservationStart.getTime() - Date.now()) / 60000);
		if (minutes <= 0) return "Available now";
		if (minutes < 60) return `Available for ${minutes} min`;
		return `Available until ${formatTime(info.nextReservationStart, timezone)}`;
	}

	return null;
}

/**
 * SpaceHoverTooltip - Shows space info on hover over the map canvas.
 * Positions itself toward the center of the viewport so it doesn't
 * cover the hovered space or go off-screen.
 */
export function SpaceHoverTooltip({
	label,
	availability,
	activeReservation,
	position,
	visible,
	timezone,
	isArea,
	scheduleInfo,
	restrictionLabel,
}: SpaceHoverTooltipProps) {
	const [size, setSize] = useState({ w: 160, h: 80 });

	// Callback ref: measures tooltip size whenever the DOM node mounts or updates
	const measureRef = useCallback((node: HTMLDivElement | null) => {
		if (node) {
			const rect = node.getBoundingClientRect();
			setSize((prev) => {
				if (prev.w === rect.width && prev.h === rect.height) return prev;
				return { w: rect.width, h: rect.height };
			});
		}
	}, []);

	if (!visible) return null;

	const colors = AVAILABILITY_COLORS[availability];
	const nextAvailableLine = isArea
		? formatNextAvailable(availability, scheduleInfo, timezone)
		: null;

	// Format time for display
	let timeDisplay: string | null = null;
	if (activeReservation) {
		if (activeReservation.is_all_day) {
			timeDisplay = "All day";
		} else if (activeReservation.start_datetime && activeReservation.end_datetime) {
			const start = new Date(activeReservation.start_datetime);
			const end = new Date(activeReservation.end_datetime);
			timeDisplay = `${formatTime(start, timezone)} - ${formatTime(end, timezone)}`;
		}
	}

	// Determine which direction to offset toward the viewport center
	const vw = window.innerWidth;
	const vh = window.innerHeight;
	const cx = vw / 2;
	const cy = vh / 2;

	// Place tooltip on the side of the cursor that faces the viewport center
	let left: number;
	let top: number;

	if (position.x > cx) {
		// Cursor is in right half — tooltip goes left of cursor
		left = position.x - size.w - CURSOR_GAP;
	} else {
		// Cursor is in left half — tooltip goes right of cursor
		left = position.x + CURSOR_GAP;
	}

	if (position.y > cy) {
		// Cursor is in bottom half — tooltip goes above cursor
		top = position.y - size.h - CURSOR_GAP;
	} else {
		// Cursor is in top half — tooltip goes below cursor
		top = position.y + CURSOR_GAP;
	}

	// Clamp to stay within viewport
	left = Math.max(EDGE_PADDING, Math.min(left, vw - size.w - EDGE_PADDING));
	top = Math.max(EDGE_PADDING, Math.min(top, vh - size.h - EDGE_PADDING));

	return (
		<div
			ref={measureRef}
			data-testid="space-hover-tooltip"
			className="fixed z-50 pointer-events-none"
			style={{ left, top }}
		>
			<div className="bg-card shadow-lg rounded-xl border border-border px-3 py-2 min-w-[140px]">
				{/* Space label */}
				<div className="font-medium text-sm text-foreground truncate">{label}</div>

				{/* Availability status */}
				<div className="flex items-center gap-1.5 mt-1">
					<span className="w-2 h-2 rounded-full" style={{ backgroundColor: colors.stroke }} />
					<span className="text-xs text-muted-foreground">{colors.label}</span>
				</div>

				{/* Schedule context: "Available in 34 min" / "Booked all day" / "Free at 3:00 PM" */}
				{nextAvailableLine && (
					<div className="text-xs text-foreground/70 mt-0.5">{nextAvailableLine}</div>
				)}

				{/* Restriction context: "Assigned to Sales" */}
				{availability === "unavailable" && restrictionLabel && (
					<div className="text-xs text-red-600 mt-0.5">{restrictionLabel}</div>
				)}

				{/* Active reservation info */}
				{activeReservation && (
					<div className="mt-2 pt-2 border-t border-border">
						<div className="text-xs text-muted-foreground">
							{activeReservation.organizer.display_name || activeReservation.organizer.email}
							{activeReservation.attendees && activeReservation.attendees.length > 0 && (
								<span className="text-xs text-muted-foreground/70 ml-1">
									+{activeReservation.attendees.length}
								</span>
							)}
						</div>
						{timeDisplay && (
							<div className="text-xs text-muted-foreground mt-0.5">{timeDisplay}</div>
						)}
					</div>
				)}

				{/* Quick action hint for available spaces */}
				{availability === "available" && (
					<div className="text-xs text-pop-600 mt-1">Click to reserve</div>
				)}
			</div>
		</div>
	);
}
