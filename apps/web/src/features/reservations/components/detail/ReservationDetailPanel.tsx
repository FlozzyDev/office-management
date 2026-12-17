import { ConfirmModal, DetailPanel, TabButtons } from "@/components";
import { CalendarIcon } from "@/components/icons";
import type { ReservationCardData } from "@/components/reservations";
import { useReservationDetail } from "../../hooks/useReservationDetail";
import { ReservationAdminTab } from "./ReservationAdminTab";
import { ReservationDetailsTab } from "./ReservationDetailsTab";

type DetailTab = "details" | "admin";

interface ReservationDetailPanelProps {
	reservation: ReservationCardData;
	onClose: () => void;
	/** Called when admin clicks Edit button */
	onEdit?: (reservation: ReservationCardData) => void;
	/** Whether the user has manage_reservations permission */
	canManageReservations?: boolean;
}

/**
 * Detail panel for viewing and managing a selected reservation.
 * Shows reservation info in Details tab, and admin actions in Admin Actions tab.
 */
export function ReservationDetailPanel({
	reservation,
	onClose,
	onEdit,
	canManageReservations = false,
}: ReservationDetailPanelProps) {
	const hook = useReservationDetail({
		reservation,
		onClose,
	});

	const titleIcon = <CalendarIcon className="w-4 h-4 text-muted-foreground" />;

	return (
		<DetailPanel title="Reservation Details" titleIcon={titleIcon} onClose={onClose}>
			{/* Tab Buttons - only show Admin tab if user can manage */}
			{canManageReservations && (
				<div className="px-4 py-2 border-b border-border">
					<TabButtons<DetailTab>
						options={hook.tabOptions}
						activeTab={hook.activeTab}
						onChange={hook.setActiveTab}
						size="sm"
					/>
				</div>
			)}

			{/* Details Tab */}
			{hook.activeTab === "details" && (
				<ReservationDetailsTab
					reservation={reservation}
					checkInDisplay={hook.checkInDisplay}
					formatDate={hook.formatDate}
					formatTimeRange={hook.formatTimeRange}
					getStatusColor={hook.getStatusColor}
					onEdit={onEdit}
				/>
			)}

			{/* Admin Actions Tab */}
			{hook.activeTab === "admin" && canManageReservations && (
				<ReservationAdminTab
					reservation={reservation}
					getStatusColor={hook.getStatusColor}
					canCheckIn={hook.canCheckIn}
					canCheckOut={hook.canCheckOut}
					showReassignSection={hook.showReassignSection}
					setShowReassignSection={hook.setShowReassignSection}
					setSelectedUserId={hook.setSelectedUserId}
					validationWarnings={hook.validationWarnings}
					setValidationWarnings={hook.setValidationWarnings}
					showOverrideConfirm={hook.showOverrideConfirm}
					setShowOverrideConfirm={hook.setShowOverrideConfirm}
					filterOptionsQuery={hook.filterOptionsQuery}
					cancelMutation={hook.cancelMutation}
					reassignMutation={hook.reassignMutation}
					handleSelectUserForReassign={hook.handleSelectUserForReassign}
					getSelectedUserName={hook.getSelectedUserName}
					handleCancelClick={hook.handleCancelClick}
					setShowCheckInConfirm={hook.setShowCheckInConfirm}
					setShowCheckOutConfirm={hook.setShowCheckOutConfirm}
					onEdit={onEdit}
				/>
			)}

			{/* Cancel Confirmation Modal (single reservations only) */}
			<ConfirmModal
				isOpen={hook.showCancelConfirm}
				onClose={() => hook.setShowCancelConfirm(false)}
				onConfirm={() => hook.cancelMutation.mutate()}
				title="Cancel Reservation"
				message={`Are you sure you want to cancel this reservation for ${reservation.space.label || reservation.space.name}? This action cannot be undone.`}
				confirmLabel="Cancel Reservation"
				variant="danger"
				isLoading={hook.cancelMutation.isPending}
			/>

			{/* Override Confirmation Modal */}
			<ConfirmModal
				isOpen={hook.showOverrideConfirm}
				onClose={() => hook.setShowOverrideConfirm(false)}
				onConfirm={hook.handleConfirmOverride}
				title="Override Warnings & Reassign"
				message={
					<div className="space-y-3">
						<p>The following warnings were found for this reassignment:</p>
						<ul className="list-disc list-inside text-sm text-orange-700 bg-orange-50 rounded-lg p-3 space-y-1">
							{hook.validationWarnings.map((w) => (
								<li key={w.code}>{w.message}</li>
							))}
						</ul>
						<p>As an admin, you can override these warnings. This action will be logged.</p>
					</div>
				}
				confirmLabel="Override & Reassign"
				variant="warning"
				isLoading={hook.reassignMutation.isPending}
			/>

			{/* Admin Check-In Confirmation */}
			<ConfirmModal
				isOpen={hook.showCheckInConfirm}
				onClose={() => hook.setShowCheckInConfirm(false)}
				onConfirm={() => hook.checkInMutation.mutate()}
				title="Check In"
				message={`Check in ${hook.organizerName} for ${hook.spaceLabel}?`}
				confirmLabel="Check In"
				variant="default"
				isLoading={hook.checkInMutation.isPending}
			/>

			{/* Admin Check-Out Confirmation */}
			<ConfirmModal
				isOpen={hook.showCheckOutConfirm}
				onClose={() => hook.setShowCheckOutConfirm(false)}
				onConfirm={() => hook.checkOutMutation.mutate()}
				title="Check Out"
				message={`Check out ${hook.organizerName} from ${hook.spaceLabel}? This will end the reservation immediately.`}
				confirmLabel="Check Out"
				variant="warning"
				isLoading={hook.checkOutMutation.isPending}
			/>
		</DetailPanel>
	);
}
