import { CheckInIndicator } from "@/components/reservations";
import { cn } from "@/lib/utils";
import type { TimelineReservationBlockProps } from "./types";
import { formatReservationTime } from "./utils";

/**
 * TimelineReservationBlock - Displays a single reservation as a block on the timeline
 *
 * Positioned absolutely within the timeline grid.
 * Own reservations use yellow (pop), others use orange (booked).
 */
export function TimelineReservationBlock({
	reservation,
	left,
	width,
	lane = 0,
	laneCount = 1,
	isOwn,
	timezone,
	onClick,
}: TimelineReservationBlockProps) {
	const organizerName = reservation.organizer.display_name || reservation.organizer.email;
	const timeDisplay = formatReservationTime(reservation, timezone);

	return (
		<button
			type="button"
			onClick={onClick}
			className={cn(
				"absolute rounded-lg border-l-4 px-2 text-left transition-colors cursor-pointer overflow-hidden",
				laneCount > 1 ? "py-0" : "py-1",
				"flex flex-col justify-center min-w-0",
				isOwn
					? "bg-pop-100 border-pop-500 hover:bg-pop-200"
					: "bg-orange-100 border-orange-500 hover:bg-orange-200",
			)}
			style={{
				left: `${left}%`,
				width: `${width}%`,
				top: `calc(${(lane / laneCount) * 100}% + ${laneCount > 1 ? 2 : 4}px)`,
				height: `calc(${100 / laneCount}% - ${laneCount > 1 ? 4 : 8}px)`,
			}}
			title={`${organizerName} - ${timeDisplay}`}
		>
			<span
				className={cn(
					"text-xs font-medium truncate flex items-center gap-1",
					isOwn ? "text-pop-700" : "text-orange-800",
				)}
			>
				<span className="truncate">{organizerName}</span>
				{/* Check-in state — amber clock = not checked in yet, green check =
				    checked in (self-hides when check-in isn't required) */}
				<span className="flex-shrink-0">
					<CheckInIndicator
						status={reservation.check_in_status}
						checkedInAt={reservation.checked_in_at}
						checkedOutAt={reservation.checked_out_at}
						timezone={timezone}
					/>
				</span>
			</span>
			{width > 8 && laneCount <= 2 && (
				<span className={cn("text-[10px] truncate", isOwn ? "text-pop-600" : "text-orange-600")}>
					{timeDisplay}
				</span>
			)}
		</button>
	);
}
