import type { ReservationCardData } from "@/components/reservations";
import { canCheckInNow } from "@/components/reservations/check-in-eligibility";
import { ApiError, type ValidationWarning, adminReservationsApi, reservationsApi } from "@/lib/api";
import { invalidateReservationQueries } from "@/lib/query-keys";
import { CHECK_IN_STATUS, RESERVATION_STATUS } from "@/lib/status-colors";
import { parseLocalDate } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";

interface UseReservationDetailOptions {
	reservation: ReservationCardData;
	onClose: () => void;
}

export function useReservationDetail({ reservation, onClose }: UseReservationDetailOptions) {
	const queryClient = useQueryClient();
	const [activeTab, setActiveTab] = useState<"details" | "admin">("details");
	const [showCancelConfirm, setShowCancelConfirm] = useState(false);
	const [showCheckInConfirm, setShowCheckInConfirm] = useState(false);
	const [showCheckOutConfirm, setShowCheckOutConfirm] = useState(false);

	// User reassignment state
	const [showReassignSection, setShowReassignSection] = useState(false);
	const [selectedUserId, setSelectedUserId] = useState<string>("");
	const [validationWarnings, setValidationWarnings] = useState<ValidationWarning[]>([]);
	const [showOverrideConfirm, setShowOverrideConfirm] = useState(false);

	// Tab options
	const tabOptions = useMemo(
		() => [
			{ value: "details" as const, label: "Details" },
			{ value: "admin" as const, label: "Admin Actions" },
		],
		[],
	);

	// Fetch filter options (includes user list)
	const filterOptionsQuery = useQuery({
		queryKey: ["admin-reservations-filter-options"],
		queryFn: adminReservationsApi.getFilterOptions,
		enabled: showReassignSection,
	});

	const cancelMutation = useMutation({
		mutationFn: () => adminReservationsApi.cancel(reservation._id),
		onSuccess: () => {
			void invalidateReservationQueries(queryClient);
			toast.success("Reservation cancelled");
			onClose();
		},
		onError: () => {
			toast.error("Failed to cancel reservation");
		},
	});

	// User reassignment mutation
	const reassignMutation = useMutation({
		mutationFn: ({ userId, override }: { userId: string; override: boolean }) =>
			adminReservationsApi.reassignUser(reservation._id, userId, override),
		onSuccess: (data) => {
			void invalidateReservationQueries(queryClient);
			if (data.warnings && data.warnings.length > 0) {
				toast.success("User reassigned with overrides applied");
			} else {
				toast.success("User reassigned successfully");
			}
			setShowReassignSection(false);
			setSelectedUserId("");
			setValidationWarnings([]);
		},
		onError: (error: unknown) => {
			const apiError = error as {
				status?: number;
				data?: { warnings?: ValidationWarning[] };
			};
			if (apiError.status === 409 && apiError.data?.warnings && apiError.data.warnings.length > 0) {
				setValidationWarnings(apiError.data.warnings);
			} else {
				toast.error("Failed to reassign user");
			}
		},
	});

	// Check-in mutation (admin acting on behalf)
	const checkInMutation = useMutation<unknown, Error>({
		mutationFn: () => reservationsApi.checkIn(reservation._id),
		onSuccess: () => {
			void invalidateReservationQueries(queryClient);
			toast.success("Checked in successfully");
			setShowCheckInConfirm(false);
		},
		onError: (error: Error) => {
			const msg =
				error instanceof ApiError
					? (error.data as { error?: { message?: string } })?.error?.message
					: undefined;
			toast.error(msg || "Failed to check in");
		},
	});

	// Check-out mutation (admin acting on behalf)
	const checkOutMutation = useMutation<unknown, Error>({
		mutationFn: () => reservationsApi.checkOut(reservation._id),
		onSuccess: () => {
			void invalidateReservationQueries(queryClient);
			toast.success("Checked out successfully");
			setShowCheckOutConfirm(false);
		},
		onError: (error: Error) => {
			const msg =
				error instanceof ApiError
					? (error.data as { error?: { message?: string } })?.error?.message
					: undefined;
			toast.error(msg || "Failed to check out");
		},
	});

	// Check if reservation has ended
	const hasEnded = useMemo(() => {
		const now = new Date();
		if (reservation.end_datetime) return now > new Date(reservation.end_datetime);
		if (reservation.date) return now > new Date(`${reservation.date}T23:59:59`);
		return false;
	}, [reservation.end_datetime, reservation.date]);

	// Shared window rules (opens 1h before start, closes at end) — see
	// components/reservations/check-in-eligibility.ts
	const canCheckIn = useMemo(() => canCheckInNow(reservation), [reservation]);

	const canCheckOut = useMemo(() => {
		return reservation.check_in_status === "checked_in" && !hasEnded;
	}, [reservation.check_in_status, hasEnded]);

	const organizerName = reservation.organizer.display_name || reservation.organizer.email;
	const spaceLabel = reservation.space.label || reservation.space.name;

	// Handle user selection for reassignment
	const handleSelectUserForReassign = (userId: string) => {
		setSelectedUserId(userId);
		setValidationWarnings([]);
		reassignMutation.mutate({ userId, override: false });
	};

	// Handle override confirmation
	const handleConfirmOverride = () => {
		reassignMutation.mutate({ userId: selectedUserId, override: true });
		setShowOverrideConfirm(false);
	};

	// Get user name from filter options
	const getSelectedUserName = () => {
		if (!selectedUserId || !filterOptionsQuery.data?.users) return "Select user...";
		const user = filterOptionsQuery.data.users.find((u) => u._id === selectedUserId);
		return user?.name || user?.email || "Select user...";
	};

	// Format date display
	const formatDate = () => {
		const dateStr = reservation.date;
		if (!dateStr) return "Date not specified";
		const date = parseLocalDate(dateStr);
		return date.toLocaleDateString(undefined, {
			weekday: "long",
			month: "long",
			day: "numeric",
			year: "numeric",
		});
	};

	// Format time range display
	const formatTimeRange = () => {
		if (reservation.is_all_day) return "All day";

		if (reservation.start_datetime && reservation.end_datetime) {
			const startDate = new Date(reservation.start_datetime);
			const endDate = new Date(reservation.end_datetime);

			const startTime = startDate.toLocaleTimeString(undefined, {
				hour: "numeric",
				minute: "2-digit",
			});

			const endTime = endDate.toLocaleTimeString(undefined, {
				hour: "numeric",
				minute: "2-digit",
			});

			return `${startTime} - ${endTime}`;
		}

		return "Time not specified";
	};

	// Get status badge color
	const getStatusColor = () => {
		switch (reservation.status) {
			case "confirmed":
				return RESERVATION_STATUS.confirmed.badge;
			case "tentative":
				return RESERVATION_STATUS.tentative.badge;
			case "cancelled":
				return RESERVATION_STATUS.cancelled.badge;
			default:
				return "bg-gray-100 text-gray-700";
		}
	};

	// Get check-in status display
	const getCheckInDisplay = () => {
		switch (reservation.check_in_status) {
			case "checked_in":
				return { label: "Checked In", color: CHECK_IN_STATUS.checked_in.text };
			case "checked_out":
				return {
					label: "Checked Out",
					color: CHECK_IN_STATUS.checked_out.text,
				};
			case "pending":
				return {
					label: "Pending Check-in",
					color: CHECK_IN_STATUS.pending.text,
				};
			case "no_show":
				return { label: "No Show", color: CHECK_IN_STATUS.no_show.text };
			case "auto_released":
				return {
					label: "Auto Released",
					color: CHECK_IN_STATUS.auto_released.text,
				};
			default:
				return null;
		}
	};

	const handleCancelClick = () => {
		setShowCancelConfirm(true);
	};

	const checkInDisplay = getCheckInDisplay();

	return {
		// State
		activeTab,
		setActiveTab,
		showCancelConfirm,
		setShowCancelConfirm,
		showCheckInConfirm,
		setShowCheckInConfirm,
		showCheckOutConfirm,
		setShowCheckOutConfirm,
		showReassignSection,
		setShowReassignSection,
		selectedUserId,
		setSelectedUserId,
		validationWarnings,
		setValidationWarnings,
		showOverrideConfirm,
		setShowOverrideConfirm,

		// Queries
		filterOptionsQuery,

		// Mutations
		cancelMutation,
		reassignMutation,
		checkInMutation,
		checkOutMutation,

		// Derived values
		tabOptions,
		hasEnded,
		canCheckIn,
		canCheckOut,
		organizerName,
		spaceLabel,
		checkInDisplay,

		// Handlers
		handleSelectUserForReassign,
		handleConfirmOverride,
		getSelectedUserName,
		handleCancelClick,

		// Formatters
		formatDate,
		formatTimeRange,
		getStatusColor,
	};
}
