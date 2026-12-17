import { ConfirmModal } from "@/components";
import type { ReservationCardData } from "@/components/reservations/types";
import type { WorkingHoursConfig } from "@/lib/api";
import type { EditFormData } from "../../hooks/useReservationEdit";
import { ReservationEditModal } from "../reservations/ReservationEditModal";

export interface MapViewerModalsProps {
	// Checkout confirmation modal
	checkoutConfirmOpen: boolean;
	checkoutLoading: boolean;
	onCancelCheckout: () => void;
	onConfirmCheckout: () => void;

	// Edit reservation modal
	editingReservation: ReservationCardData | null;
	isEditModalOpen: boolean;
	onCloseEdit: () => void;
	onEditSave: (formData: EditFormData) => void;
	isEditLoading: boolean;
	siteTimezone: string | undefined;
	workingHoursConfig: WorkingHoursConfig;
}

export function MapViewerModals(props: MapViewerModalsProps) {
	return (
		<>
			{/* Checkout Confirmation Modal */}
			<ConfirmModal
				isOpen={props.checkoutConfirmOpen}
				onClose={props.onCancelCheckout}
				onConfirm={props.onConfirmCheckout}
				title="End Reservation Early?"
				message={
					<>
						<p>
							Checking out will <strong>end your reservation immediately</strong>.
						</p>
						<p className="mt-2">The space will become available for others to book.</p>
					</>
				}
				confirmLabel="Check Out"
				cancelLabel="Cancel"
				variant="warning"
				isLoading={props.checkoutLoading}
			/>

			{/* Edit modal */}
			{props.editingReservation && (
				<ReservationEditModal
					reservation={props.editingReservation}
					isOpen={props.isEditModalOpen}
					onClose={props.onCloseEdit}
					onSave={props.onEditSave}
					isLoading={props.isEditLoading}
					siteTimezone={props.siteTimezone}
					workingHoursConfig={props.workingHoursConfig}
				/>
			)}
		</>
	);
}
