import { formatTime } from "@/lib/time-format";
import { Button } from "../ui";
import { canCheckInNow } from "./check-in-eligibility";
import { CheckInIndicator } from "./CheckInIndicator";
import { SpaceTypeIcon } from "./SpaceTypeIcon";
import type { CheckInStatus, ReservationCardData } from "./types";

interface ReservationCardFrontProps {
	reservation: ReservationCardData;
	timezone?: string;
	onFlip: () => void;
	onViewDetails?: (reservationId: string) => void;
	onViewOnMap?: (reservation: ReservationCardData) => void;
	onCancel?: (reservation: ReservationCardData) => void;
	onCheckIn?: (reservationId: string) => void;
	onCheckOut?: (reservationId: string) => void;
	showActions: boolean;
	compact: boolean;
}

function formatTimeRange(reservation: ReservationCardData, timezone?: string): string {
	if (reservation.is_all_day) {
		return "All Day";
	}

	if (reservation.start_datetime && reservation.end_datetime) {
		const start = new Date(reservation.start_datetime);
		const end = new Date(reservation.end_datetime);
		return `${formatTime(start, timezone)} - ${formatTime(end, timezone)}`;
	}

	return "All Day";
}

function formatCreatedAt(isoString: string): string {
	const date = new Date(isoString);
	return date.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
		hour: "numeric",
		minute: "2-digit",
		hour12: true,
	});
}

// Shared window rules (opens 1h before start, closes at end) — see
// check-in-eligibility.ts; this used to be a divergent 15-before/30-after copy.
function canCheckIn(reservation: ReservationCardData): boolean {
	return canCheckInNow(reservation);
}

function canCheckOut(reservation: ReservationCardData): boolean {
	return reservation.check_in_status === "checked_in";
}

function canCancel(reservation: ReservationCardData): boolean {
	return reservation.status === "confirmed" || reservation.status === "tentative";
}

/**
 * Front side of the reservation flip card
 */
export function ReservationCardFront({
	reservation,
	timezone,
	onFlip,
	onViewDetails,
	onViewOnMap,
	onCancel,
	onCheckIn,
	onCheckOut,
	showActions,
	compact,
}: ReservationCardFrontProps) {
	const handleFlip = (e: React.MouseEvent) => {
		e.stopPropagation();
		onFlip();
	};

	const handleViewDetails = (e: React.MouseEvent) => {
		e.stopPropagation();
		onViewDetails?.(reservation._id);
	};

	const handleViewOnMap = (e: React.MouseEvent) => {
		e.stopPropagation();
		onViewOnMap?.(reservation);
	};

	const handleCancel = (e: React.MouseEvent) => {
		e.stopPropagation();
		onCancel?.(reservation);
	};

	const handleCheckIn = (e: React.MouseEvent) => {
		e.stopPropagation();
		onCheckIn?.(reservation._id);
	};

	const handleCheckOut = (e: React.MouseEvent) => {
		e.stopPropagation();
		onCheckOut?.(reservation._id);
	};

	const timeDisplay = formatTimeRange(reservation, timezone);
	const createdByName = reservation.organizer.display_name ?? reservation.organizer.email;
	const createdAtDisplay = formatCreatedAt(reservation.created_at);

	return (
		<div className="w-full h-full flex flex-col text-left">
			{/* Row 1: Icon + SpaceType + Space Name + flip button */}
			<div className="flex items-center gap-2">
				<div className="w-7 h-7 rounded-lg bg-primary-100 flex items-center justify-center flex-shrink-0">
					<SpaceTypeIcon
						typeName={reservation.spaceType.name}
						className="w-4 h-4 text-primary-700"
					/>
				</div>
				<span className="text-xs text-muted-foreground flex-shrink-0">
					{reservation.spaceType.name}
				</span>
				<span className="text-sm font-semibold text-foreground truncate">
					{reservation.space.label || reservation.space.name}
				</span>
				<div className="ml-auto flex-shrink-0">
					<button
						type="button"
						onClick={handleFlip}
						className="w-7 h-7 rounded-lg bg-muted hover:bg-muted/80 flex items-center justify-center transition-colors"
						aria-label="View reservation details"
						title="View details"
					>
						<svg
							className="w-4 h-4 text-muted-foreground"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
							aria-hidden="true"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={2}
								d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
							/>
						</svg>
					</button>
				</div>
			</div>

			{/* Row 2: Building */}
			<p className="text-xs text-muted-foreground mt-2 truncate">
				Building: {reservation.location.building.name}
			</p>

			{/* Row 3: Floor */}
			<p className="text-xs text-muted-foreground mt-0.5 truncate">
				Floor: {reservation.location.floor.name}
			</p>

			{/* Row 4: Reserved time */}
			<p className="text-sm font-semibold text-pop-600 mt-1.5 flex items-center gap-1">
				Reserved for: {timeDisplay}
			</p>

			{/* Row 5: Created by */}
			<p className="text-xs text-muted-foreground mt-1 truncate">Created by: {createdByName}</p>

			{/* Row 6: Created at */}
			<p className="text-xs text-muted-foreground mt-0.5 truncate">
				Created at: {createdAtDisplay}
			</p>

			{/* Check-in indicator — optional (not_required) check-in shows too */}
			<div className="mt-1.5">
				<CheckInIndicator
					status={reservation.check_in_status as CheckInStatus}
					checkedInAt={reservation.checked_in_at}
					checkedOutAt={reservation.checked_out_at}
					size="sm"
				/>
			</div>

			{/* View Details button (compact sidebar cards) */}
			{compact && onViewDetails && (
				<div className="mt-2 pt-2 border-t border-border">
					<Button
						size="sm"
						variant="outline"
						onClick={handleViewDetails}
						className="w-full text-xs"
					>
						View Details
					</Button>
				</div>
			)}

			{/* Actions (non-compact only) */}
			{showActions && !compact && (
				<div className="flex items-center gap-2 mt-auto pt-3 border-t border-border">
					{onViewDetails && (
						<Button size="sm" variant="outline" onClick={handleViewDetails}>
							Details
						</Button>
					)}
					{onViewOnMap && (
						<Button size="sm" variant="outline" onClick={handleViewOnMap}>
							View on Map
						</Button>
					)}
					{canCheckIn(reservation) && onCheckIn && (
						<Button size="sm" variant="primary" onClick={handleCheckIn}>
							Check in
						</Button>
					)}
					{canCheckOut(reservation) && onCheckOut && (
						<Button size="sm" variant="outline" onClick={handleCheckOut}>
							Check out
						</Button>
					)}
					{canCancel(reservation) && onCancel && (
						<Button size="sm" variant="ghost" onClick={handleCancel}>
							Cancel
						</Button>
					)}
				</div>
			)}
		</div>
	);
}
