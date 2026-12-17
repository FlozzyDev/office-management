import { useCallback, useState } from "react";
import { ReservationCardBack } from "./ReservationCardBack";
import { ReservationCardFront } from "./ReservationCardFront";
import type { ReservationCardData } from "./types";

interface ReservationCardProps {
	/** The reservation with joined space/location data */
	reservation: ReservationCardData;

	/** Current user ID for "You" badge */
	currentUserId: string;

	/** Site timezone for formatting times */
	timezone?: string;

	/** Called when "View Details" clicked */
	onViewDetails?: (reservationId: string) => void;

	/** Called when "View on Map" clicked */
	onViewOnMap?: (reservation: ReservationCardData) => void;

	/** Called when cancel action confirmed */
	onCancel?: (reservation: ReservationCardData) => void;

	/** Called when check-in clicked */
	onCheckIn?: (reservationId: string) => void;

	/** Called when check-out clicked */
	onCheckOut?: (reservationId: string) => void;

	/** Show actions or read-only mode */
	showActions?: boolean;

	/** Compact mode for tight spaces */
	compact?: boolean;
}

/**
 * Flip card component for displaying reservation information.
 *
 * Front side shows summary:
 * - Icon + SpaceType + Space name
 * - Building location
 * - Floor location
 * - Reserved time
 * - Created by
 * - Created at
 * - Check-in indicator
 * - View Details button (compact) or action buttons (full)
 *
 * Back side shows metadata:
 * - Created by, created at
 * - Organizer, source
 * - Reservation ID
 * - Check-in details
 *
 * Click the info icon button to flip between front and back.
 * Press Escape to flip back to front.
 */
export function ReservationCard({
	reservation,
	currentUserId,
	timezone,
	onViewDetails,
	onViewOnMap,
	onCancel,
	onCheckIn,
	onCheckOut,
	showActions = true,
	compact = false,
}: ReservationCardProps) {
	const [isFlipped, setIsFlipped] = useState(false);

	const isOwn =
		currentUserId === reservation.created_by || currentUserId === reservation.organizer.user_id;

	const handleFlip = useCallback(() => {
		setIsFlipped((prev) => !prev);
	}, []);

	const handleFlipBack = useCallback(() => {
		setIsFlipped(false);
	}, []);

	// Handle escape key to flip back
	const handleKeyDown = useCallback(
		(e: React.KeyboardEvent) => {
			if (e.key === "Escape" && isFlipped) {
				e.preventDefault();
				setIsFlipped(false);
			}
		},
		[isFlipped],
	);

	return (
		<div className="perspective-1000 w-full transition-all duration-300" onKeyDown={handleKeyDown}>
			<div
				className={`
					relative w-full
					transition-transform duration-500
					transform-style-preserve-3d
					${isFlipped ? "rotate-y-180" : ""}
				`}
			>
				{/* Front face */}
				<div
					className={`
						${isFlipped ? "absolute inset-0" : "relative"}
						w-full backface-hidden
						rounded-2xl border bg-card p-3
						${isOwn ? "bg-primary-50/50 border-primary-200" : "border-border"}
					`}
					aria-hidden={isFlipped}
				>
					<ReservationCardFront
						reservation={reservation}
						timezone={timezone}
						onFlip={handleFlip}
						onViewDetails={onViewDetails}
						onViewOnMap={onViewOnMap}
						onCancel={onCancel}
						onCheckIn={onCheckIn}
						onCheckOut={onCheckOut}
						showActions={showActions}
						compact={compact}
					/>
				</div>

				{/* Back face */}
				<div
					className={`
						${isFlipped ? "relative" : "absolute inset-0"}
						w-full backface-hidden rotate-y-180
						rounded-2xl border border-border bg-muted p-3
					`}
					aria-hidden={!isFlipped}
				>
					<ReservationCardBack reservation={reservation} onFlipBack={handleFlipBack} />
				</div>
			</div>
		</div>
	);
}
