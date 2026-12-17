import type { ReservationCardData } from "@/components/reservations";
import { formatTime } from "@/lib/time-format";
import { cn } from "@/lib/utils";

interface DayReservationCardProps {
	reservation: ReservationCardData;
	onClick?: () => void;
	isSelected?: boolean;
	/** Site timezone (IANA) for timezone-aware time display */
	timezone?: string;
}

/**
 * Compact reservation card for display within a day card
 */
export function DayReservationCard({
	reservation,
	onClick,
	isSelected,
	timezone,
}: DayReservationCardProps) {
	// Format time range
	const timeRange = formatReservationTimeRange(reservation, timezone);

	const handleClick = (e: React.MouseEvent) => {
		e.stopPropagation(); // Prevent card click
		onClick?.();
	};

	return (
		<button
			type="button"
			onClick={handleClick}
			className={cn(
				"w-full text-left px-2 py-1.5 rounded-md transition-all",
				"text-xs font-medium truncate",
				reservation.status === "confirmed"
					? "bg-pop-100 text-pop-700 hover:bg-pop-200"
					: "bg-orange-100 text-orange-700 hover:bg-orange-200",
				isSelected && "ring-2 ring-pop-500",
			)}
		>
			<div className="truncate">
				{reservation.spaceType.name} | {reservation.space.label || reservation.space.name}
			</div>
			{timeRange && <div className="text-[10px] opacity-75 truncate">{timeRange}</div>}
		</button>
	);
}

/**
 * Format the time range for a reservation
 */
function formatReservationTimeRange(res: ReservationCardData, timezone?: string): string {
	if (res.is_all_day) {
		return "All day";
	}

	const startTime = res.start_datetime;
	const endTime = res.end_datetime;

	if (!startTime || !endTime) {
		return "";
	}

	return `${formatTime(startTime, timezone)} - ${formatTime(endTime, timezone)}`;
}
