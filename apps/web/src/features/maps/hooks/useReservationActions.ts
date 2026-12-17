/**
 * useReservationActions - Reservation operations for MapViewerPage.
 *
 * Manages:
 * - Reservation modal open/close
 * - Create, cancel, check-in, check-out operations
 * - Timeline panel state
 * - Checkout confirmation modal
 */

import type { ReservationCardData } from "@/components/reservations";
import { ApiError, reservationsApi } from "@/lib/api";
import type { Reservation, Space } from "@/lib/api";
import { invalidateReservationQueries } from "@/lib/query-keys";
import { getDateInTimezone, getLocalDateString } from "@/lib/utils";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useState } from "react";
import { toast } from "sonner";
import type { SpaceAvailabilityStatus } from "../types";
import type { ReservationPrefill } from "../utils/reservation-prefill";

export interface UseReservationActionsParams {
	placeId: string | undefined;
	effectiveDate: string;
	siteTimezone: string | undefined;
	setViewMode: (mode: "live" | "schedule") => void;
	setSelectedDate: (date: string) => void;
	/** Per-viewer availability (server-verdict-backed) — gates the modal open. */
	spaceAvailability?: Map<string, SpaceAvailabilityStatus>;
	/** Why a space is restricted ("Assigned to Sales") — for the block toast. */
	restrictionLabels?: Map<string, string>;
}

export function useReservationActions(params: UseReservationActionsParams) {
	const {
		placeId,
		effectiveDate,
		siteTimezone,
		setViewMode,
		setSelectedDate,
		spaceAvailability,
		restrictionLabels,
	} = params;
	const queryClient = useQueryClient();

	// ── Reservation modal state ─────────────────────────────────────────
	const [reservationModalOpen, setReservationModalOpen] = useState(false);
	const [spaceToReserve, setSpaceToReserve] = useState<Space | null>(null);
	const [prefillStartTime, setPrefillStartTime] = useState<string | undefined>(undefined);
	const [prefillEndTime, setPrefillEndTime] = useState<string | undefined>(undefined);
	const [prefillDate, setPrefillDate] = useState<string | undefined>(undefined);
	const [prefillIsAllDay, setPrefillIsAllDay] = useState<boolean | undefined>(undefined);

	// ── Timeline panel state ────────────────────────────────────────────
	const [timelinePanelOpen, setTimelinePanelOpen] = useState(false);
	const [selectedReservation, setSelectedReservation] = useState<Reservation | null>(null);

	// ── Checkout confirmation state ─────────────────────────────────────
	const [checkoutConfirmOpen, setCheckoutConfirmOpen] = useState(false);
	const [pendingCheckoutId, setPendingCheckoutId] = useState<string | null>(null);
	const [checkoutLoading, setCheckoutLoading] = useState(false);

	// Restricted spaces never open the modal — the server would reject with
	// ACCESS_DENIED anyway (and remains the authoritative backstop); surface
	// the restriction up front instead.
	const blockIfRestricted = useCallback(
		(space: Space): boolean => {
			if (spaceAvailability?.get(space._id) !== "unavailable") return false;
			const label = restrictionLabels?.get(space._id);
			toast.error(
				label
					? `You don't have access to "${space.label}" — ${label}`
					: `You don't have access to "${space.label}"`,
			);
			return true;
		},
		[spaceAvailability, restrictionLabels],
	);

	// ── Open reservation modal ──────────────────────────────────────────
	const handleOpenReservation = useCallback(
		(space: Space, startTime?: string) => {
			if (blockIfRestricted(space)) return;
			setSpaceToReserve(space);
			setPrefillStartTime(startTime);
			setPrefillEndTime(undefined);
			setPrefillDate(undefined);
			setPrefillIsAllDay(undefined);
			setReservationModalOpen(true);
		},
		[blockIfRestricted],
	);

	// ── Open reservation modal with full smart prefill ──────────────────
	const handleOpenReservationWithPrefill = useCallback(
		(space: Space, prefill: ReservationPrefill) => {
			if (blockIfRestricted(space)) return;
			setSpaceToReserve(space);
			setPrefillStartTime(prefill.isAllDay ? undefined : prefill.startTime);
			setPrefillEndTime(prefill.isAllDay ? undefined : prefill.endTime);
			setPrefillDate(prefill.date);
			setPrefillIsAllDay(prefill.isAllDay);
			setReservationModalOpen(true);
		},
		[blockIfRestricted],
	);

	// ── Reservation success ─────────────────────────────────────────────
	const handleReservationSuccess = useCallback(
		(reservation: Reservation) => {
			setReservationModalOpen(false);
			setSpaceToReserve(null);
			setPrefillStartTime(undefined);
			setPrefillEndTime(undefined);
			setPrefillDate(undefined);
			setPrefillIsAllDay(undefined);

			const bookedDate = reservation.date;

			if (bookedDate && bookedDate !== effectiveDate) {
				setViewMode("schedule");
				setSelectedDate(bookedDate);
			}

			void invalidateReservationQueries(queryClient);
		},
		[queryClient, effectiveDate, setViewMode, setSelectedDate],
	);

	// ── Close reservation modal ─────────────────────────────────────────
	const handleCloseReservationModal = useCallback(() => {
		setReservationModalOpen(false);
		setSpaceToReserve(null);
		setPrefillStartTime(undefined);
		setPrefillEndTime(undefined);
		setPrefillDate(undefined);
		setPrefillIsAllDay(undefined);
	}, []);

	// ── Timeline handlers ───────────────────────────────────────────────
	const handleCloseTimeline = useCallback(() => {
		setTimelinePanelOpen(false);
		setSelectedReservation(null);
	}, []);

	const handleTimelineReserve = useCallback(
		(space: Space | null, startTime?: string) => {
			if (space) {
				handleOpenReservation(space, startTime);
			}
		},
		[handleOpenReservation],
	);

	const handleSelectReservation = useCallback((reservation: Reservation) => {
		setSelectedReservation(reservation);
	}, []);

	const handleBackFromReservation = useCallback(() => {
		setSelectedReservation(null);
	}, []);

	// ── Date change from timeline ───────────────────────────────────────
	const handleTimelineDateChange = useCallback(
		(newDate: string) => {
			setSelectedDate(newDate);
			const todayInSiteTz = siteTimezone
				? getDateInTimezone(new Date(), siteTimezone)
				: getLocalDateString();
			if (newDate !== todayInSiteTz) {
				setViewMode("schedule");
			}
			queryClient.invalidateQueries({
				queryKey: ["reservations", "by-place", placeId],
			});
		},
		[queryClient, placeId, siteTimezone, setViewMode, setSelectedDate],
	);

	// ── Check-in ────────────────────────────────────────────────────────
	const handleCheckIn = useCallback(
		async (reservationId: string) => {
			try {
				await reservationsApi.checkIn(reservationId);
				toast.success("Checked in — have a great day!");
				void invalidateReservationQueries(queryClient);
				setSelectedReservation(null);
			} catch (err) {
				const msg =
					err instanceof ApiError
						? (err.data as { error?: { message?: string } })?.error?.message
						: undefined;
				toast.error(msg || "Failed to check in");
			}
		},
		[queryClient],
	);

	// ── Check-out (with confirmation) ───────────────────────────────────
	const handleCheckOut = useCallback((reservationId: string) => {
		setPendingCheckoutId(reservationId);
		setCheckoutConfirmOpen(true);
	}, []);

	const handleConfirmCheckout = useCallback(async () => {
		if (!pendingCheckoutId) return;

		setCheckoutLoading(true);
		try {
			await reservationsApi.checkOut(pendingCheckoutId);
			void invalidateReservationQueries(queryClient);
			setSelectedReservation(null);
			setCheckoutConfirmOpen(false);
			setPendingCheckoutId(null);
		} catch (err) {
			const msg =
				err instanceof ApiError
					? (err.data as { error?: { message?: string } })?.error?.message
					: undefined;
			toast.error(msg || "Failed to check out");
		} finally {
			setCheckoutLoading(false);
		}
	}, [pendingCheckoutId, queryClient]);

	const handleCancelCheckout = useCallback(() => {
		setCheckoutConfirmOpen(false);
		setPendingCheckoutId(null);
	}, []);

	// ── Cancel reservation ──────────────────────────────────────────────
	const handleCancelReservation = useCallback(
		(reservation: ReservationCardData) => {
			reservationsApi
				.cancel(reservation._id)
				.then(() => {
					void invalidateReservationQueries(queryClient);
					setSelectedReservation(null);
					toast.success("Reservation cancelled");
				})
				.catch((err) => {
					console.error("Failed to cancel reservation:", err);
					toast.error("Failed to cancel reservation");
				});
		},
		[queryClient],
	);

	return {
		// Modal state
		reservationModalOpen,
		spaceToReserve,
		prefillStartTime,
		prefillEndTime,
		prefillDate,
		prefillIsAllDay,

		// Timeline state
		timelinePanelOpen,
		setTimelinePanelOpen,
		selectedReservation,
		setSelectedReservation,

		// Checkout confirmation
		checkoutConfirmOpen,
		checkoutLoading,

		// Reservation actions
		handleOpenReservation,
		handleOpenReservationWithPrefill,
		handleReservationSuccess,
		handleCloseReservationModal,

		// Timeline actions
		handleCloseTimeline,
		handleTimelineReserve,
		handleSelectReservation,
		handleBackFromReservation,
		handleTimelineDateChange,

		// Check-in / check-out
		handleCheckIn,
		handleCheckOut,
		handleConfirmCheckout,
		handleCancelCheckout,

		// Cancel
		handleCancelReservation,
	};
}
