import { ChevronLeftIcon, ChevronRightIcon } from "@/components/icons";
import type { ReservationCardData } from "@/components/reservations";
import { cn } from "@/lib/utils";
import { useMemo } from "react";
import type { ViewMode } from "../../store";
import { ReservationDetailContent } from "../detail";
import { ReservationList } from "./ReservationList";

interface DashboardLeftSidebarProps {
	/** All reservations (will be filtered by visible period) */
	reservations: ReservationCardData[];
	/** Currently selected reservation ID */
	selectedReservationId: string | null;
	/** Callback when reservation is selected */
	onSelectReservation: (reservationId: string) => void;
	/** Callback to clear selection (go back to list) */
	onBackToList: () => void;
	/** Current user ID for displaying reservation actions */
	currentUserId: string;
	/** Whether sidebar is collapsed */
	isCollapsed: boolean;
	/** Callback when collapse state changes */
	onCollapsedChange: (collapsed: boolean) => void;
	/** Current view mode (week/month) */
	viewMode: ViewMode;
	/** Period offset (0 = current, -1 = previous, +1 = next) */
	periodOffset: number;
	/** First day of the week */
	weekStartDay?: "sunday" | "monday";
	/** Callback for Cancel action */
	onCancel?: (reservation: ReservationCardData) => void;
	/** Callback for Check-in action */
	onCheckIn?: (reservationId: string) => void;
	/** Callback for Check-out action */
	onCheckOut?: (reservationId: string) => void;
	/** Callback for Edit action */
	onEdit?: (reservation: ReservationCardData) => void;
	/** Selected date from center view (YYYY-MM-DD) */
	selectedDate?: string | null;
	/** Site timezone (IANA) for timezone-aware date display */
	timezone?: string;
	/** Mobile: fill the parent instead of the fixed sidebar width (no collapse) */
	fullWidth?: boolean;
}

/**
 * Left sidebar for user dashboard containing reservation list grouped by day
 * Shows either the reservation list or detail view when a reservation is selected
 */
export function DashboardLeftSidebar({
	reservations,
	selectedReservationId,
	onSelectReservation,
	onBackToList,
	currentUserId,
	isCollapsed,
	onCollapsedChange,
	viewMode,
	periodOffset,
	weekStartDay = "monday",
	onCancel,
	onCheckIn,
	onCheckOut,
	onEdit,
	selectedDate,
	timezone,
	fullWidth = false,
}: DashboardLeftSidebarProps) {
	// Find the selected reservation if one is selected
	const selectedReservation = useMemo(() => {
		if (!selectedReservationId) return null;
		return reservations.find((r) => r._id === selectedReservationId) ?? null;
	}, [selectedReservationId, reservations]);

	return (
		<div
			className={cn(
				"h-full flex flex-col bg-card transition-all duration-200",
				fullWidth
					? "w-full"
					: cn(
							"border-r border-border",
							isCollapsed ? "w-[var(--sidebar-w-collapsed)]" : "w-[var(--sidebar-w)]",
						),
			)}
		>
			{/* Header with collapse toggle */}
			<div className="px-3 py-3 border-b border-border flex items-center justify-between">
				{!isCollapsed &&
					(selectedReservation ? (
						// Back button when showing detail
						<button
							type="button"
							onClick={onBackToList}
							className="flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground transition-colors"
						>
							<ChevronLeftIcon className="w-4 h-4" />
							Back to Reservations
						</button>
					) : (
						<h2 className="font-semibold text-foreground">Reservations</h2>
					))}
				{!selectedReservation && !fullWidth && (
					<button
						type="button"
						onClick={() => onCollapsedChange(!isCollapsed)}
						className={cn(
							"p-1.5 rounded-lg hover:bg-muted transition-colors text-muted-foreground hover:text-foreground",
							isCollapsed && "mx-auto",
						)}
						title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
					>
						{isCollapsed ? (
							<ChevronRightIcon className="w-4 h-4" />
						) : (
							<ChevronLeftIcon className="w-4 h-4" />
						)}
					</button>
				)}
			</div>

			{/* Content - only show when not collapsed */}
			{!isCollapsed &&
				(selectedReservation ? (
					<div className="flex-1 overflow-auto p-4">
						<ReservationDetailContent
							reservation={selectedReservation}
							currentUserId={currentUserId}
							onCancel={onCancel}
							onCheckIn={onCheckIn}
							onCheckOut={onCheckOut}
							onEdit={onEdit}
						/>
					</div>
				) : (
					<div className="flex flex-col flex-1 overflow-hidden">
						<ReservationList
							reservations={reservations}
							selectedReservationId={selectedReservationId}
							currentUserId={currentUserId}
							onSelect={onSelectReservation}
							viewMode={viewMode}
							periodOffset={periodOffset}
							weekStartDay={weekStartDay}
							selectedDate={selectedDate}
							timezone={timezone}
						/>
					</div>
				))}
		</div>
	);
}
