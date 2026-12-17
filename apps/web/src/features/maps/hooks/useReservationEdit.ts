/**
 * useReservationEdit - the edit modal's state and its update mutation.
 * Used by UserDashboardPage, the map viewer and ReservationsPage.
 */

import type { ReservationCardData } from "@/components/reservations";
import type { ReservationAttendee, UpdateReservationRequest } from "@/lib/api";
import { reservationsApi } from "@/lib/api";
import { describeReservationError } from "@/lib/api/reservation-errors";
import { invalidateReservationQueries } from "@/lib/query-keys";
import { parseDateTimeInTimezone } from "@/lib/utils";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { toast } from "sonner";

/** Form data produced by the edit modal */
export interface EditFormData {
	title?: string;
	isAllDay: boolean;
	date: string;
	startTime: string;
	endTime: string;
	attendees?: ReservationAttendee[];
	timezone: string;
}

export interface UseReservationEditReturn {
	isEditModalOpen: boolean;
	editingReservation: ReservationCardData | null;
	isLoading: boolean;
	startEdit: (reservation: ReservationCardData) => void;
	closeAll: () => void;
	handleEditSave: (formData: EditFormData) => void;
}

function buildFlatFields({ date, startTime, endTime, timezone, isAllDay }: EditFormData): {
	date: string;
	start_datetime?: string;
	end_datetime?: string;
	is_all_day: boolean;
} {
	if (isAllDay) {
		return { date, is_all_day: true };
	}
	return {
		date,
		is_all_day: false,
		start_datetime: parseDateTimeInTimezone(date, startTime, timezone).toISOString(),
		end_datetime: parseDateTimeInTimezone(date, endTime, timezone).toISOString(),
	};
}

export function useReservationEdit(): UseReservationEditReturn {
	const queryClient = useQueryClient();
	const [editingReservation, setEditingReservation] = useState<ReservationCardData | null>(null);

	const closeAll = useCallback(() => setEditingReservation(null), []);

	const updateMutation = useMutation({
		mutationFn: ({ id, data }: { id: string; data: UpdateReservationRequest }) =>
			reservationsApi.update(id, data),
		onSuccess: () => {
			// Every reservation-derived query (map, dashboard, admin table) refetches.
			void invalidateReservationQueries(queryClient);
			toast.success("Reservation updated");
			closeAll();
		},
		onError: (err) => toast.error(describeReservationError(err, "Failed to update reservation")),
	});

	const handleEditSave = useCallback(
		(formData: EditFormData) => {
			if (!editingReservation) return;
			updateMutation.mutate({
				id: editingReservation._id,
				data: {
					title: formData.title,
					...buildFlatFields(formData),
					attendees: formData.attendees,
				},
			});
		},
		[editingReservation, updateMutation],
	);

	return {
		isEditModalOpen: editingReservation !== null,
		editingReservation,
		isLoading: updateMutation.isPending,
		startEdit: setEditingReservation,
		closeAll,
		handleEditSave,
	};
}
