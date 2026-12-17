import type { ReservationCardData } from "@/components/reservations";
import type { DailyStatusType, ResolvedStatus } from "@/lib/api";
import { useMemo } from "react";
import { DayCard } from "./DayCard";

/**
 * Format a Date as YYYY-MM-DD using local timezone (not UTC)
 */
function formatLocalDate(date: Date): string {
	const year = date.getFullYear();
	const month = String(date.getMonth() + 1).padStart(2, "0");
	const day = String(date.getDate()).padStart(2, "0");
	return `${year}-${month}-${day}`;
}

interface DashboardWeekViewProps {
	/** All reservations */
	reservations: ReservationCardData[];
	/** Currently selected reservation ID */
	selectedReservationId: string | null;
	/** Currently selected day (YYYY-MM-DD) */
	selectedDay: string | null;
	/** Status data keyed by date string (YYYY-MM-DD) */
	statusByDate?: Map<string, ResolvedStatus>;
	/** Callback when a day is clicked */
	onDayClick: (dateStr: string) => void;
	/** Callback when a reservation is clicked */
	onReservationClick: (reservationId: string) => void;
	/** Callback when status is changed */
	onStatusChange?: (dateStr: string, status: DailyStatusType) => void;
	/** Callback to clear status (revert to auto) */
	onStatusClear?: (dateStr: string) => void;
	/** Week offset (0 = current week, -1 = previous, +1 = next) */
	weekOffset?: number;
	/** First day of the week (sunday or monday) */
	weekStartDay?: "sunday" | "monday";
	/**
	 * Effective favorite floor for the empty-day "Create Reservation" CTA.
	 * Undefined = no favorite and multi-floor org → CTA links to /maps.
	 */
	favoriteFloorId?: string;
}

/**
 * Week view showing 7 day cards with reservations and status
 */
export function DashboardWeekView({
	reservations,
	selectedReservationId,
	selectedDay,
	statusByDate,
	onDayClick,
	onReservationClick,
	onStatusChange,
	onStatusClear,
	weekOffset = 0,
	weekStartDay = "monday",
	favoriteFloorId,
}: DashboardWeekViewProps) {
	// Generate 7 days starting from the beginning of the week with offset
	const weekDays = useMemo(() => {
		const days: Date[] = [];
		const today = new Date();
		today.setHours(0, 0, 0, 0);

		// Go to start of current week based on weekStartDay preference
		const startOfWeek = new Date(today);
		const dayOfWeek = startOfWeek.getDay(); // 0 = Sunday, 1 = Monday, etc.

		if (weekStartDay === "monday") {
			// For Monday start: if today is Sunday (0), go back 6 days
			// Otherwise, go back (dayOfWeek - 1) days
			const daysToSubtract = dayOfWeek === 0 ? 6 : dayOfWeek - 1;
			startOfWeek.setDate(startOfWeek.getDate() - daysToSubtract);
		} else {
			// For Sunday start: go back dayOfWeek days
			startOfWeek.setDate(startOfWeek.getDate() - dayOfWeek);
		}

		// Apply week offset
		startOfWeek.setDate(startOfWeek.getDate() + weekOffset * 7);

		for (let i = 0; i < 7; i++) {
			const day = new Date(startOfWeek);
			day.setDate(startOfWeek.getDate() + i);
			days.push(day);
		}

		return days;
	}, [weekOffset, weekStartDay]);

	// Group reservations by local date
	const reservationsByDate = useMemo(() => {
		const map = new Map<string, ReservationCardData[]>();

		for (const res of reservations) {
			const dateStr = res.date;
			if (dateStr) {
				const existing = map.get(dateStr) ?? [];
				existing.push(res);
				map.set(dateStr, existing);
			}
		}

		return map;
	}, [reservations]);

	const todayStr = formatLocalDate(new Date());

	// Filter out disabled days
	const enabledDays = weekDays.filter((day) => {
		const dateStr = formatLocalDate(day);
		const statusData = statusByDate?.get(dateStr);
		return statusData?.status !== "disabled";
	});

	return (
		<div>
			<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4 items-start">
				{enabledDays.map((day) => {
					const dateStr = formatLocalDate(day);
					const dayReservations = reservationsByDate.get(dateStr) ?? [];
					const statusData = statusByDate?.get(dateStr);
					// CTA only for today + future days — no booking in the past.
					const isPast = dateStr < todayStr;
					const createReservationHref = isPast
						? undefined
						: favoriteFloorId
							? `/maps/${favoriteFloorId}?date=${dateStr}`
							: "/maps";

					return (
						<DayCard
							key={dateStr}
							date={day}
							reservations={dayReservations}
							isToday={dateStr === todayStr}
							isSelected={dateStr === selectedDay}
							selectedReservationId={selectedReservationId}
							statusData={statusData}
							createReservationHref={createReservationHref}
							onDayClick={onDayClick}
							onReservationClick={onReservationClick}
							onStatusChange={onStatusChange}
							onStatusClear={onStatusClear}
						/>
					);
				})}
			</div>
		</div>
	);
}
