import { ReservationCard, type ReservationCardData } from "@/components/reservations";

interface TimelineSectionProps {
	title: string;
	/** Optional date string for display (e.g., "Jan 11") */
	dateLabel?: string;
	reservations: ReservationCardData[];
	currentUserId: string;
	onViewOnMap?: (reservation: ReservationCardData) => void;
	onCancel?: (reservation: ReservationCardData) => void;
	onCheckIn?: (reservationId: string) => void;
	onCheckOut?: (reservationId: string) => void;
}

/**
 * Timeline section for grouping reservations by day
 * (Today, Tomorrow, This Week, etc.)
 */
export function TimelineSection({
	title,
	dateLabel,
	reservations,
	currentUserId,
	onViewOnMap,
	onCancel,
	onCheckIn,
	onCheckOut,
}: TimelineSectionProps) {
	if (reservations.length === 0) {
		return null;
	}

	return (
		<div className="mb-6">
			<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
				{title}
				{dateLabel && (
					<span className="ml-2 text-foreground normal-case font-normal">({dateLabel})</span>
				)}
			</h3>
			<div className="space-y-3">
				{reservations.map((res) => (
					<ReservationCard
						key={res._id}
						reservation={res}
						currentUserId={currentUserId}
						onViewOnMap={onViewOnMap}
						onCancel={onCancel}
						onCheckIn={onCheckIn}
						onCheckOut={onCheckOut}
						showActions={true}
						compact={false}
					/>
				))}
			</div>
		</div>
	);
}
