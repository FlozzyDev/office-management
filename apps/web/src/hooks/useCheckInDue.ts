import { getCheckInWindow } from "@/components/reservations/check-in-eligibility";
import { ApiError, type Reservation, reservationsApi } from "@/lib/api";
import { invalidateReservationQueries } from "@/lib/query-keys";
import { getLocalDateString } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo } from "react";
import { toast } from "sonner";

/**
 * "Do I have a check-in open RIGHT NOW?" — powers the prominent desktop
 * check-in surfaces (dashboard hero banner, map banner).
 *
 * Polls today's reservations every minute so the banner appears while a page
 * sits open, and picks the earliest-starting reservation whose check-in
 * window is currently open. Pass `placeId` (map page) to only consider
 * reservations for spaces on that floor — the /my endpoint enriches each
 * reservation with its space's `place_id`.
 */
export function useCheckInDue(options?: { placeId?: string }) {
	const placeId = options?.placeId;
	const queryClient = useQueryClient();
	const today = getLocalDateString(new Date());

	const { data: reservations } = useQuery({
		queryKey: ["checkin-due", today],
		queryFn: () => reservationsApi.getMy({ date_from: today, date_to: today, status: "confirmed" }),
		refetchInterval: 60_000,
		staleTime: 30_000,
	});

	const dueReservation = useMemo(() => {
		if (!reservations?.length) return null;
		const now = new Date();
		const open = reservations.filter(
			(r) => getCheckInWindow(r, now).state === "open" && (!placeId || r.place_id === placeId),
		);
		if (open.length === 0) return null;
		open.sort((a, b) => {
			const aKey = a.start_datetime ? new Date(a.start_datetime).getTime() : 0;
			const bKey = b.start_datetime ? new Date(b.start_datetime).getTime() : 0;
			return aKey - bKey;
		});
		return open[0];
	}, [reservations, placeId]);

	const checkInMutation = useMutation({
		mutationFn: (reservation: Reservation) => reservationsApi.checkIn(reservation._id),
		onSuccess: () => {
			toast.success("Checked in — have a great day!");
			void invalidateReservationQueries(queryClient);
		},
		onError: (error: Error) => {
			const msg =
				error instanceof ApiError
					? (error.data as { error?: { message?: string } })?.error?.message
					: undefined;
			toast.error(msg || "Failed to check in");
		},
	});

	return {
		/** The reservation whose check-in window is open now (earliest first), or null */
		dueReservation,
		checkIn: checkInMutation.mutate,
		isCheckingIn: checkInMutation.isPending,
	};
}
