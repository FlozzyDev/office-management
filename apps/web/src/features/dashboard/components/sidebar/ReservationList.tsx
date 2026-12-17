import { CollapsibleGroup } from "@/components";
import { ReservationCard, type ReservationCardData } from "@/components/reservations";
import { cn } from "@/lib/utils";
import { useEffect, useMemo, useState } from "react";
import type { ViewMode } from "../../store";
import { getVisiblePeriodRange } from "../../utils";

interface ReservationListProps {
	reservations: ReservationCardData[];
	selectedReservationId: string | null;
	currentUserId: string;
	onSelect: (reservationId: string) => void;
	/** Current view mode */
	viewMode: ViewMode;
	/** Period offset (0 = current week/month, -1 = previous, +1 = next) */
	periodOffset: number;
	/** First day of the week */
	weekStartDay?: "sunday" | "monday";
	/** Selected date from center view (YYYY-MM-DD). When set, only this day group expands. */
	selectedDate?: string | null;
	/** Site timezone (IANA) for timezone-aware date grouping */
	timezone?: string;
}

interface DayGroup {
	dateStr: string;
	label: string;
	fullDateLabel: string;
	isToday: boolean;
	isTomorrow: boolean;
	reservations: ReservationCardData[];
}

/**
 * Format a date as a readable label
 */
function formatDayLabel(date: Date, isToday: boolean, isTomorrow: boolean): string {
	if (isToday) return "Today";
	if (isTomorrow) return "Tomorrow";

	return date.toLocaleDateString("en-US", {
		weekday: "short",
		month: "short",
		day: "numeric",
	});
}

/**
 * Format a date as a full readable label (e.g., "Thursday, February 5, 2026")
 */
function formatFullDate(date: Date): string {
	return date.toLocaleDateString("en-US", {
		weekday: "long",
		month: "long",
		day: "numeric",
		year: "numeric",
	});
}

/**
 * Scrollable list of reservations grouped by day using CollapsibleGroup
 */
export function ReservationList({
	reservations,
	selectedReservationId,
	currentUserId,
	onSelect,
	viewMode,
	periodOffset,
	weekStartDay = "monday",
	selectedDate,
}: ReservationListProps) {
	const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

	// Filter reservations to visible period and group by day
	const dayGroups = useMemo((): DayGroup[] => {
		const now = new Date();
		const todayStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;

		const tomorrow = new Date(now);
		tomorrow.setDate(tomorrow.getDate() + 1);
		const tomorrowStr = `${tomorrow.getFullYear()}-${String(tomorrow.getMonth() + 1).padStart(2, "0")}-${String(tomorrow.getDate()).padStart(2, "0")}`;

		// Get visible date range using shared utility
		const { start, end } = getVisiblePeriodRange(viewMode, periodOffset, weekStartDay);

		// Only show "Today" and "Tomorrow" labels when viewing current period
		const isCurrentPeriod = periodOffset === 0;

		// Group by local date, filtering to visible period
		const grouped = new Map<string, ReservationCardData[]>();

		for (const res of reservations) {
			const dateStr = res.date;
			if (!dateStr) continue;

			// Parse date and check if within visible range
			const [year, month, day] = dateStr.split("-").map(Number);
			const resDate = new Date(year, month - 1, day);

			if (resDate < start || resDate > end) continue;

			const existing = grouped.get(dateStr) ?? [];
			existing.push(res);
			grouped.set(dateStr, existing);
		}

		// Convert to array and sort by date
		const groups: DayGroup[] = [];

		for (const [dateStr, resos] of grouped) {
			const [year, month, day] = dateStr.split("-").map(Number);
			const date = new Date(year, month - 1, day);

			// Only mark as "Today"/"Tomorrow" if viewing current period
			const isToday = isCurrentPeriod && dateStr === todayStr;
			const isTomorrow = isCurrentPeriod && dateStr === tomorrowStr;

			// Sort reservations by start time
			resos.sort((a, b) => {
				const aTime = a.start_datetime ?? `${a.date}T00:00:00`;
				const bTime = b.start_datetime ?? `${b.date}T00:00:00`;
				return aTime.localeCompare(bTime);
			});

			groups.push({
				dateStr,
				label: formatDayLabel(date, isToday, isTomorrow),
				fullDateLabel: formatFullDate(date),
				isToday,
				isTomorrow,
				reservations: resos,
			});
		}

		// Sort groups: Today first, then by date
		groups.sort((a, b) => {
			// Today always comes first
			if (a.isToday && !b.isToday) return -1;
			if (!a.isToday && b.isToday) return 1;
			// Then sort by date
			return a.dateStr.localeCompare(b.dateStr);
		});

		return groups;
	}, [reservations, viewMode, periodOffset, weekStartDay]);

	// Expand only the relevant group on period navigation or date selection
	useEffect(() => {
		if (selectedDate) {
			// User clicked a specific day in the center view — expand only that day
			setExpandedGroups(new Set([selectedDate]));
		} else {
			// Period changed or selectedDate cleared — expand only "Today" if visible
			const todayGroup = dayGroups.find((g) => g.isToday);
			setExpandedGroups(todayGroup ? new Set([todayGroup.dateStr]) : new Set());
		}
	}, [selectedDate, dayGroups]);

	const toggleGroup = (dateStr: string) => {
		setExpandedGroups((prev) => {
			const next = new Set(prev);
			if (next.has(dateStr)) {
				next.delete(dateStr);
			} else {
				next.add(dateStr);
			}
			return next;
		});
	};

	if (reservations.length === 0) {
		return (
			<div className="flex-1 flex items-center justify-center p-4">
				<p className="text-sm text-muted-foreground text-center">No reservations for this period</p>
			</div>
		);
	}

	return (
		<div className="flex-1 overflow-y-auto p-2">
			{dayGroups.map((group) => (
				<CollapsibleGroup
					key={group.dateStr}
					title={group.label}
					count={group.reservations.length}
					color={group.isToday ? "#5C9069" : undefined}
					expanded={expandedGroups.has(group.dateStr)}
					onToggle={() => toggleGroup(group.dateStr)}
				>
					<div className="space-y-2 py-2">
						<p className="text-xs text-muted-foreground px-1 pb-1">
							{group.fullDateLabel} &middot; {group.reservations.length} reservation
							{group.reservations.length !== 1 ? "s" : ""}
						</p>
						{group.reservations.map((res) => (
							<div
								key={res._id}
								className={cn(
									"rounded-2xl transition-all",
									selectedReservationId === res._id ? "ring-2 ring-pop-500" : "",
								)}
							>
								<ReservationCard
									reservation={res}
									currentUserId={currentUserId}
									onViewDetails={onSelect}
									showActions={false}
									compact={true}
								/>
							</div>
						))}
					</div>
				</CollapsibleGroup>
			))}
		</div>
	);
}
