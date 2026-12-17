import type { ReservationCardData } from "@/components/reservations";
import type { DailyStatusSource, DailyStatusType, DateException } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatHoursRange } from "@/lib/working-days";
import { Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { StatusDropdown } from "../StatusDropdown";
import { DayReservationCard } from "./DayReservationCard";

interface DayStatusData {
	status: DailyStatusType;
	source: DailyStatusSource;
	canEdit: boolean;
}

interface DayCardProps {
	/** Date for this day */
	date: Date;
	/** Reservations for this day */
	reservations: ReservationCardData[];
	/** Whether this is today */
	isToday: boolean;
	/** Whether this day is selected */
	isSelected: boolean;
	/** Currently selected reservation ID */
	selectedReservationId: string | null;
	/** Status data for this day */
	statusData?: DayStatusData;
	/** Exception for this day (holiday, modified hours, etc.) */
	exception?: DateException;
	/** Whether this day is a non-working day */
	isNonWorkingDay?: boolean;
	/**
	 * Deep link for the empty-day "Create Reservation" CTA (favorite floor
	 * with this day's date, or /maps). Undefined = no CTA (past days).
	 */
	createReservationHref?: string;
	/** Callback when day is clicked */
	onDayClick: (dateStr: string) => void;
	/** Callback when reservation is clicked */
	onReservationClick: (reservationId: string) => void;
	/** Callback when status is changed */
	onStatusChange?: (dateStr: string, status: DailyStatusType) => void;
	/** Callback to clear status (revert to auto) */
	onStatusClear?: (dateStr: string) => void;
}

const MAX_VISIBLE_RESERVATIONS = 5;

/**
 * Day card component for week view showing date, status, and reservations
 */
export function DayCard({
	date,
	reservations,
	isToday,
	isSelected,
	selectedReservationId,
	statusData,
	exception,
	isNonWorkingDay,
	createReservationHref,
	onDayClick,
	onReservationClick,
	onStatusChange,
	onStatusClear,
}: DayCardProps) {
	// Use local timezone for date string (not UTC from toISOString)
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	const dateStr = `${year}-${month}-${day}`;

	const dayName = date.toLocaleDateString("en-US", { weekday: "short" });
	const dayNumber = date.getDate();
	const monthName = date.toLocaleDateString("en-US", { month: "short" });

	const visibleReservations = reservations.slice(0, MAX_VISIBLE_RESERVATIONS);
	const remainingCount = reservations.length - MAX_VISIBLE_RESERVATIONS;

	// Determine if this is a closed day
	const isClosed = exception?.type === "closed" || isNonWorkingDay;
	const isEmpty = reservations.length === 0;

	return (
		// biome-ignore lint/a11y/useKeyWithClickEvents: Inner buttons handle keyboard accessibility
		<div
			className={cn(
				"flex flex-col bg-card border border-border rounded-xl transition-all cursor-pointer",
				"hover:ring-2 hover:ring-pop-400 hover:border-pop-300",
				isSelected && "ring-2 ring-pop-500 border-pop-400 shadow-md",
				isClosed && "opacity-60 bg-muted/50",
			)}
			onClick={() => onDayClick(dateStr)}
		>
			{/* Day Header - no overflow hidden to allow dropdown to show */}
			<div className="px-3 py-2 border-b border-border relative z-10">
				<div className="flex items-center justify-between">
					<div className="text-left flex-1">
						<div className="flex items-center gap-2">
							<span className="text-xs text-muted-foreground uppercase tracking-wide">
								{dayName}
							</span>
							{isToday && (
								<span className="text-[10px] font-bold text-pop-700 bg-pop-200 px-1.5 py-0.5 rounded-full uppercase">
									Today
								</span>
							)}
						</div>
						<div className="flex items-baseline gap-1">
							<span className="text-lg font-bold text-foreground">{dayNumber}</span>
							<span className="text-xs text-muted-foreground">{monthName}</span>
						</div>
						{/* Exception badge */}
						{exception && (
							<div
								className={cn(
									"mt-1 text-[10px] font-medium px-1.5 py-0.5 rounded-full",
									exception.type === "closed"
										? "bg-red-100 text-red-700"
										: "bg-orange-100 text-orange-700",
								)}
								title={
									exception.type === "modified" && exception.start && exception.end
										? `${exception.description}: ${formatHoursRange(exception.start, exception.end)}`
										: exception.description
								}
							>
								{exception.description}
							</div>
						)}
					</div>

					{/* Status Dropdown - stop propagation to prevent card click */}
					{statusData && (
						<div onClick={(e) => e.stopPropagation()} onKeyDown={(e) => e.stopPropagation()}>
							<StatusDropdown
								status={statusData.status}
								source={statusData.source}
								canEdit={statusData.canEdit}
								onStatusChange={(newStatus) => onStatusChange?.(dateStr, newStatus)}
								onClearStatus={
									statusData.source === "manual" ? () => onStatusClear?.(dateStr) : undefined
								}
								size="sm"
							/>
						</div>
					)}
				</div>
			</div>

			{/* Reservations - overflow here, not on card, so dropdown isn't clipped */}
			<div className={cn("p-2 space-y-1.5 overflow-y-auto", !isEmpty && "flex-1")}>
				{isEmpty ? (
					<div className="flex flex-col items-center justify-center gap-1.5 py-2">
						<span className="text-xs text-muted-foreground">No reservations</span>
						{createReservationHref && !isClosed && (
							<Link
								to={createReservationHref}
								onClick={(e) => e.stopPropagation()}
								className="inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium bg-pop-50 text-pop-700 hover:bg-pop-100 transition-colors"
							>
								<Plus className="w-3.5 h-3.5" aria-hidden="true" />
								Create Reservation
							</Link>
						)}
					</div>
				) : (
					<>
						{visibleReservations.map((res) => (
							<DayReservationCard
								key={res._id}
								reservation={res}
								onClick={() => onReservationClick(res._id)}
								isSelected={selectedReservationId === res._id}
							/>
						))}
						{remainingCount > 0 && (
							<button
								type="button"
								onClick={() => onDayClick(dateStr)}
								className="w-full text-center text-xs text-muted-foreground hover:text-foreground py-1"
							>
								+{remainingCount} more
							</button>
						)}
					</>
				)}
			</div>
		</div>
	);
}
