import { DetailPanel } from "@/components";
import type { ReservationCardData } from "@/components/reservations";
import { ReservationDetailContent } from "@/features/dashboard/components/detail";
import type { Reservation, Space, SpaceType, User } from "@/lib/api";

interface ReservationDetailPanelProps {
	/** The reservation to display */
	reservation: Reservation;
	/** The space this reservation is for */
	space: Space;
	/** Space type for display */
	spaceType: SpaceType | null;
	/** Current user ID for permission checks */
	currentUserId?: string;
	/** Whether current user is admin */
	isAdmin?: boolean;
	/** Handler for back button */
	onBack: () => void;
	/** Handler for check-in action */
	onCheckIn?: (reservationId: string) => void;
	/** Handler for check-out action */
	onCheckOut?: (reservationId: string) => void;
	/** Handler for cancel action */
	onCancel?: (reservation: ReservationCardData) => void;
	/** Handler for edit action */
	onEdit?: (reservation: ReservationCardData) => void;
	/** Building name from hierarchy */
	buildingName: string;
	/** Building ID from hierarchy */
	buildingId: string;
	/** Floor name from hierarchy */
	floorName: string;
	/** Floor ID (placeId) */
	floorId: string;
	/** Resolved created_by user (when different from organizer) */
	createdByUser?: User;
}

/**
 * ReservationDetailPanel - Shows full reservation details in the right sidebar.
 *
 * Thin wrapper around the shared ReservationDetailContent component.
 * Constructs ReservationCardData from raw props and renders inside a DetailPanel shell.
 */
export function ReservationDetailPanel({
	reservation,
	space,
	spaceType,
	currentUserId,
	isAdmin = false,
	onBack,
	onCheckIn,
	onCheckOut,
	onCancel,
	onEdit,
	buildingName,
	buildingId,
	floorName,
	floorId,
	createdByUser,
}: ReservationDetailPanelProps) {
	// Construct ReservationCardData from raw data
	const cardData: ReservationCardData = {
		_id: reservation._id,
		title: reservation.title,
		date: reservation.date,
		start_datetime: reservation.start_datetime,
		end_datetime: reservation.end_datetime,
		is_all_day: reservation.is_all_day,
		status: reservation.status as ReservationCardData["status"],
		check_in_status: reservation.check_in_status,
		organizer: reservation.organizer,
		created_by: reservation.created_by,
		created_by_user: createdByUser
			? {
					user_id: createdByUser._id,
					display_name: createdByUser.name,
					email: createdByUser.email,
				}
			: reservation.created_by_user,
		created_at: reservation.created_at,
		source: reservation.source,
		checked_in_at: reservation.checked_in_at,
		checked_out_at: reservation.checked_out_at,
		check_in_required: reservation.check_in_required,
		auto_release_at: reservation.auto_release_at,
		attendees: reservation.attendees,
		space: {
			_id: space._id,
			name: space.name ?? space.label ?? "",
			label: space.label,
		},
		spaceType: {
			_id: spaceType?._id ?? "",
			name: spaceType?.name ?? "Space",
			category: spaceType?.category,
		},
		location: {
			floor: { _id: floorId, name: floorName },
			building: { _id: buildingId, name: buildingName },
		},
	};

	// Determine canManage for which callbacks to pass through
	const canManage =
		isAdmin ||
		(currentUserId != null &&
			(currentUserId === reservation.organizer.user_id ||
				currentUserId === reservation.created_by));

	return (
		<DetailPanel title="Reservation" onClose={onBack} scrollable={false} width="w-full">
			{/* Back button */}
			<button
				type="button"
				onClick={onBack}
				className="flex items-center gap-1.5 px-4 py-2 text-sm text-muted-foreground hover:text-foreground transition-colors border-b border-border w-full"
			>
				<svg
					className="w-4 h-4"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					aria-hidden="true"
				>
					<path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M15 19l-7-7 7-7" />
				</svg>
				Back to {space.label || space.name || "Space"}
			</button>

			{/* Scrollable content using shared component */}
			<div className="flex-1 overflow-y-auto p-4">
				<ReservationDetailContent
					reservation={cardData}
					currentUserId={currentUserId ?? ""}
					onCancel={canManage ? onCancel : undefined}
					onCheckIn={canManage ? onCheckIn : undefined}
					onCheckOut={canManage ? onCheckOut : undefined}
					onEdit={canManage ? onEdit : undefined}
					isAdmin={isAdmin}
					showViewOnMap={false}
				/>
			</div>
		</DetailPanel>
	);
}
