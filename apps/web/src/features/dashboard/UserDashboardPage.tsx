import { Spinner } from "@/components";
import { Sidebar, SidebarLayout } from "@/components/layout";
import { ConfirmModal } from "@/components/modals";
import { CheckInBanner, type ReservationCardData } from "@/components/reservations";
import { ReservationEditModal } from "@/features/maps/components/reservations/ReservationEditModal";
import { useReservationEdit } from "@/features/maps/hooks/useReservationEdit";
import { useIsMobile } from "@/hooks/useMediaQuery";
import { usePlaces } from "@/hooks/usePlaces";
import { useSpaceTypes } from "@/hooks/useSpaceTypes";
import { useWorkingHours } from "@/hooks/useWorkingHours";
import { ApiError, reservationsApi, spacesApi, userStatusApi } from "@/lib/api";
import { invalidateReservationQueries } from "@/lib/query-keys";
import type {
	DailyStatusType,
	Place,
	Reservation,
	ResolvedStatus,
	Space,
	SpaceType,
	StatusDefaults,
} from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { CalendarDays } from "lucide-react";
import {
	CalendarView,
	DashboardHeader,
	DashboardLeftSidebar,
	DashboardWeekView,
} from "./components";
// Direct import (not the barrel) — the page test mocks "./components"
import { SectionCard } from "./components/SectionCard";
import { useEffectiveFavoriteFloor, useUserFavorites } from "./hooks";
import { useUserDashboardStore } from "./store";
import { calculateDashboardDateRange, getVisiblePeriodRange } from "./utils";
import { WhosInView } from "./whos-in";

import type { ViewMode } from "./store";

interface PlaceMap {
	floors: Map<string, Place>;
	buildings: Map<string, Place>;
	sites: Map<string, Place>;
}

/**
 * User Dashboard - Shows the current user's reservations with sidebar + center layout
 *
 * Layout:
 * - Left sidebar: Reservation list grouped by day (with detail view on card click)
 * - Center: Week view (7 day cards) or Month view (calendar)
 */
export function UserDashboardPage() {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const user = useAuthStore((state) => state.user);

	// Mobile is week-only + single-column (no month view, no overlay sidebar)
	const isMobile = useIsMobile();

	const [viewModeState, setViewMode] = useState<ViewMode>("week");
	// Month view doesn't exist on mobile — force week regardless of stored state
	const viewMode: ViewMode = isMobile ? "week" : viewModeState;
	const [leftSidebarCollapsed, setLeftSidebarCollapsed] = useState(false);
	const [periodOffset, setPeriodOffset] = useState(0);
	const [cancelTargetId, setCancelTargetId] = useState<string | null>(null);

	// Reset period offset when view mode changes
	const handleViewModeChange = (mode: ViewMode) => {
		setViewMode(mode);
		setPeriodOffset(0);
	};

	// Dashboard store
	const { selectedDate, setSelectedDate, selectedReservationId, setSelectedReservationId, reset } =
		useUserDashboardStore();

	// Reset store on mount
	useEffect(() => {
		reset();
	}, [reset]);

	// User favorites (for header quick links)
	const { favorites } = useUserFavorites();
	// Explicit favorite, else the sole floor in a 1-site/1-building/1-floor org
	const { effectiveFloorId } = useEffectiveFavoriteFloor();

	// Calculate date range for fetching reservations
	// Reactive to viewMode, periodOffset, and weekStartDay — each unique range
	// gets its own React Query cache entry for instant back-navigation.
	const { dateFrom, dateTo } = useMemo(
		() =>
			calculateDashboardDateRange(
				viewMode,
				periodOffset,
				user?.weekStartDay as "sunday" | "monday" | undefined,
			),
		[viewMode, periodOffset, user?.weekStartDay],
	);

	// Fetch user's reservations
	// - staleTime: 2 min — avoid refetching when navigating back to a recent period
	// - gcTime: 10 min — keep cached periods in memory for fast re-access
	// - refetchOnMount: 'always' ensures fresh data when navigating to dashboard
	// - refetchOnWindowFocus: true refreshes when user tabs back to browser
	const {
		data: reservationsData,
		isLoading: reservationsLoading,
		isFetching: reservationsFetching,
	} = useQuery({
		queryKey: ["my-reservations", dateFrom, dateTo],
		queryFn: () =>
			reservationsApi.getMy({
				date_from: dateFrom,
				date_to: dateTo,
				status: "confirmed,tentative",
			}),
		refetchOnMount: "always",
		refetchOnWindowFocus: true,
		staleTime: 2 * 60 * 1000,
		gcTime: 10 * 60 * 1000,
	});

	// Fetch user's daily status for the visible date range
	const { data: statusData } = useQuery({
		queryKey: ["my-status", dateFrom, dateTo],
		queryFn: () => userStatusApi.getStatusRange(dateFrom, dateTo),
		refetchOnMount: "always",
		staleTime: 2 * 60 * 1000,
		gcTime: 10 * 60 * 1000,
	});

	// Prefetch adjacent periods for smooth navigation
	useEffect(() => {
		const weekStartDay = (user?.weekStartDay as "sunday" | "monday" | undefined) ?? "monday";

		// Prefetch next period
		const next = calculateDashboardDateRange(viewMode, periodOffset + 1, weekStartDay);
		queryClient.prefetchQuery({
			queryKey: ["my-reservations", next.dateFrom, next.dateTo],
			queryFn: () =>
				reservationsApi.getMy({
					date_from: next.dateFrom,
					date_to: next.dateTo,
					status: "confirmed,tentative",
				}),
			staleTime: 2 * 60 * 1000,
		});
		queryClient.prefetchQuery({
			queryKey: ["my-status", next.dateFrom, next.dateTo],
			queryFn: () => userStatusApi.getStatusRange(next.dateFrom, next.dateTo),
			staleTime: 2 * 60 * 1000,
		});

		// Prefetch previous period
		const prev = calculateDashboardDateRange(viewMode, periodOffset - 1, weekStartDay);
		queryClient.prefetchQuery({
			queryKey: ["my-reservations", prev.dateFrom, prev.dateTo],
			queryFn: () =>
				reservationsApi.getMy({
					date_from: prev.dateFrom,
					date_to: prev.dateTo,
					status: "confirmed,tentative",
				}),
			staleTime: 2 * 60 * 1000,
		});
		queryClient.prefetchQuery({
			queryKey: ["my-status", prev.dateFrom, prev.dateTo],
			queryFn: () => userStatusApi.getStatusRange(prev.dateFrom, prev.dateTo),
			staleTime: 2 * 60 * 1000,
		});
	}, [viewMode, periodOffset, user?.weekStartDay, queryClient]);

	// Fetch user's status defaults (per-day default status)
	const { data: statusDefaultsData } = useQuery({
		queryKey: ["my-status-defaults"],
		queryFn: userStatusApi.getDefaults,
	});

	// Build status map for quick lookup
	const statusByDate = useMemo(() => {
		const map = new Map<string, ResolvedStatus>();
		if (statusData) {
			for (const status of statusData) {
				map.set(status.date, status);
			}
		}
		return map;
	}, [statusData]);

	// Extract status defaults
	const statusDefaults: StatusDefaults | undefined = statusDefaultsData?.statusDefaults;

	// Fetch all places for location info
	const { places } = usePlaces();

	// Fetch space types
	const { spaceTypes } = useSpaceTypes();

	// Fetch spaces
	const { data: spaces = [] } = useQuery({
		queryKey: ["spaces"],
		queryFn: spacesApi.list,
	});

	// Build place maps for quick lookup
	const placeMap = useMemo((): PlaceMap => {
		const floors = new Map<string, Place>();
		const buildings = new Map<string, Place>();
		const sites = new Map<string, Place>();

		for (const place of places) {
			if (place.type === "Floor") {
				floors.set(place._id, place);
			} else if (place.type === "Building") {
				buildings.set(place._id, place);
			} else if (place.type === "Site") {
				sites.set(place._id, place);
			}
		}

		return { floors, buildings, sites };
	}, [places]);

	// The month calendar follows the favorite floor's effective hours; with no
	// favorite it falls back to the first site.
	const firstSiteId = placeMap.sites.keys().next().value;
	const { config: calendarHours } = useWorkingHours(effectiveFloorId ?? firstSiteId);

	const siteTimezone = calendarHours?.timezone;

	// Build space map
	const spaceMap = useMemo(() => {
		const map = new Map<string, Space>();
		for (const space of spaces) {
			map.set(space._id, space);
		}
		return map;
	}, [spaces]);

	// Build space type map
	const spaceTypeMap = useMemo(() => {
		const map = new Map<string, SpaceType>();
		for (const st of spaceTypes) {
			map.set(st._id, st);
		}
		return map;
	}, [spaceTypes]);

	// Transform reservations to card data with location info
	// User data (names, avatars) is already enriched by the API
	const transformedReservations = useMemo((): ReservationCardData[] => {
		const reservations = reservationsData ?? [];

		return reservations.map((res: Reservation) => {
			const space = spaceMap.get(res.space_id);
			const floor = space ? placeMap.floors.get(space.place_id) : undefined;
			const building = floor?.parent_id ? placeMap.buildings.get(floor.parent_id) : undefined;
			const spaceType = space?.space_type_id ? spaceTypeMap.get(space.space_type_id) : undefined;

			return {
				_id: res._id,
				title: res.title,
				date: res.date,
				start_datetime: res.start_datetime,
				end_datetime: res.end_datetime,
				is_all_day: res.is_all_day,
				status: res.status as "confirmed" | "tentative" | "cancelled",
				check_in_status: res.check_in_status,
				organizer: res.organizer,
				created_by: res.created_by,
				created_by_user: res.created_by_user,
				created_at: res.created_at,
				source: res.source,
				checked_in_at: res.checked_in_at,
				checked_out_at: res.checked_out_at,
				check_in_required: res.check_in_required,
				auto_release_at: res.auto_release_at,
				attendees: res.attendees,
				space: {
					_id: res.space_id,
					name: space?.name ?? "Space",
					label: space?.label,
					space_type_id: space?.space_type_id,
				},
				spaceType: spaceType
					? { _id: spaceType._id, name: spaceType.name, category: spaceType.category }
					: { _id: "", name: "Space" },
				location: {
					floor: floor ? { _id: floor._id, name: floor.name } : { _id: "", name: "Floor" },
					building: building
						? { _id: building._id, name: building.name }
						: { _id: "", name: "Building" },
				},
			};
		});
	}, [reservationsData, spaceMap, placeMap, spaceTypeMap]);

	// Cancel mutation (single reservation)
	const cancelMutation = useMutation({
		mutationFn: reservationsApi.cancel,
		onSuccess: () => {
			void invalidateReservationQueries(queryClient);
		},
	});

	const checkInMutation = useMutation({
		mutationFn: async (reservationId: string) => {
			await reservationsApi.checkIn(reservationId);
		},
		onSuccess: () => {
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

	const checkOutMutation = useMutation({
		mutationFn: async (reservationId: string) => {
			await reservationsApi.checkOut(reservationId);
		},
		onSuccess: () => {
			void invalidateReservationQueries(queryClient);
		},
		onError: (error: Error) => {
			const msg =
				error instanceof ApiError
					? (error.data as { error?: { message?: string } })?.error?.message
					: undefined;
			toast.error(msg || "Failed to check out");
		},
	});

	// Status mutations
	const setStatusMutation = useMutation({
		mutationFn: ({ date, status }: { date: string; status: DailyStatusType }) =>
			userStatusApi.setStatus(date, status),
		onMutate: async ({ date, status }) => {
			// Cancel outgoing refetches
			await queryClient.cancelQueries({ queryKey: ["my-status"] });

			// Snapshot previous value
			const previousStatus = queryClient.getQueryData<ResolvedStatus[]>([
				"my-status",
				dateFrom,
				dateTo,
			]);

			// Optimistically update
			queryClient.setQueryData<ResolvedStatus[]>(["my-status", dateFrom, dateTo], (old) => {
				if (!old) return old;
				return old.map((s) =>
					s.date === date ? { ...s, status, source: "manual" as const, canEdit: true } : s,
				);
			});

			return { previousStatus };
		},
		onError: (_err, _vars, context) => {
			// Rollback on error
			if (context?.previousStatus) {
				queryClient.setQueryData(["my-status", dateFrom, dateTo], context.previousStatus);
			}
			toast.error("Failed to update status");
		},
		onSettled: () => {
			queryClient.invalidateQueries({ queryKey: ["my-status"] });
		},
	});

	const clearStatusMutation = useMutation({
		mutationFn: (date: string) => userStatusApi.clearStatus(date),
		onMutate: async () => {
			await queryClient.cancelQueries({ queryKey: ["my-status"] });
			const previousStatus = queryClient.getQueryData<ResolvedStatus[]>([
				"my-status",
				dateFrom,
				dateTo,
			]);
			return { previousStatus };
		},
		onError: (_err, _vars, context) => {
			if (context?.previousStatus) {
				queryClient.setQueryData(["my-status", dateFrom, dateTo], context.previousStatus);
			}
			toast.error("Failed to clear status");
		},
		onSettled: () => {
			queryClient.invalidateQueries({ queryKey: ["my-status"] });
		},
	});

	// Handlers
	const handleViewOnMap = useCallback(
		(res: ReservationCardData) => {
			navigate(`/maps/${res.location.floor._id}?date=${res.date}&highlight=${res.space._id}`);
		},
		[navigate],
	);

	const handleCancel = useCallback((reservation: ReservationCardData) => {
		setCancelTargetId(reservation._id);
	}, []);

	const handleConfirmCancel = useCallback(() => {
		if (cancelTargetId) {
			cancelMutation.mutate(cancelTargetId, {
				onSettled: () => setCancelTargetId(null),
			});
		}
	}, [cancelTargetId, cancelMutation]);

	const handleCheckIn = useCallback(
		(reservationId: string) => {
			checkInMutation.mutate(reservationId);
		},
		[checkInMutation],
	);

	const handleCheckOut = useCallback(
		(reservationId: string) => {
			checkOutMutation.mutate(reservationId);
		},
		[checkOutMutation],
	);

	const handleStatusChange = useCallback(
		(dateStr: string, status: DailyStatusType) => {
			setStatusMutation.mutate({ date: dateStr, status });
		},
		[setStatusMutation],
	);

	const handleStatusClear = useCallback(
		(dateStr: string) => {
			clearStatusMutation.mutate(dateStr);
		},
		[clearStatusMutation],
	);

	const currentUserId = user?.id ?? "";

	// Get favorite place and space names for header (effective favorite —
	// includes the single-floor-org default, so the pill shows without starring)
	const favoritePlaceName = effectiveFloorId
		? placeMap.floors.get(effectiveFloorId)?.name
		: undefined;
	const favoriteSpaceName = favorites.spaceId
		? (spaceMap.get(favorites.spaceId)?.name ?? spaceMap.get(favorites.spaceId)?.label)
		: undefined;

	// Edit hook
	const edit = useReservationEdit();

	// The edit modal offers the hours of the floor the reservation is on.
	const { config: editHours } = useWorkingHours(
		edit.editingReservation?.location.floor._id || undefined,
	);

	// Bookings within the visible period (header pill on the My Week card) —
	// transformedReservations covers the ±1-period fetch buffer, so filter down
	const visibleBookingCount = useMemo(() => {
		const { start, end } = getVisiblePeriodRange(
			viewMode,
			periodOffset,
			(user?.weekStartDay as "sunday" | "monday" | undefined) ?? "monday",
		);
		return transformedReservations.filter((res) => {
			if (!res.date) return false;
			const resDate = new Date(`${res.date}T00:00:00`);
			return resDate >= start && resDate <= end;
		}).length;
	}, [transformedReservations, viewMode, periodOffset, user?.weekStartDay]);

	return (
		<main className="flex flex-col h-page">
			{/* Header with week/month toggle and favorites quick links */}
			<DashboardHeader
				viewMode={viewMode}
				onViewModeChange={handleViewModeChange}
				periodOffset={periodOffset}
				onPeriodOffsetChange={setPeriodOffset}
				isFetching={reservationsFetching}
				userName={user?.name?.split(" ")[0]}
				weekOnly={isMobile}
				favorites={{
					placeId: effectiveFloorId,
					placeName: favoritePlaceName,
					spaceId: favorites.spaceId,
					spaceName: favoriteSpaceName,
				}}
			/>

			{/* Mobile: single scroll column — week reservation list + Who's In.
			    No overlay sidebar, no month grid, no 7-col week grid. */}
			{isMobile ? (
				<div className="flex-1 overflow-y-auto overscroll-contain bg-[#f5f0e4]">
					{reservationsLoading ? (
						<div className="flex items-center justify-center h-full">
							<Spinner size="lg" />
						</div>
					) : (
						<div className="flex flex-col gap-5 p-4 pb-8">
							{/* Check-in due NOW → one-tap check-in */}
							<CheckInBanner />

							<div className="bg-card border border-border rounded-2xl overflow-hidden">
								<DashboardLeftSidebar
									fullWidth
									reservations={transformedReservations}
									selectedReservationId={selectedReservationId}
									onSelectReservation={setSelectedReservationId}
									onBackToList={() => setSelectedReservationId(null)}
									currentUserId={currentUserId}
									isCollapsed={false}
									onCollapsedChange={() => {}}
									viewMode="week"
									periodOffset={periodOffset}
									weekStartDay={user?.weekStartDay}
									onCancel={handleCancel}
									onCheckIn={handleCheckIn}
									onCheckOut={handleCheckOut}
									onEdit={edit.startEdit}
									selectedDate={selectedDate}
									timezone={siteTimezone}
								/>
							</div>

							{/* Who's In — who's going to be in the office this week */}
							<WhosInView
								viewMode="week"
								periodOffset={periodOffset}
								weekStartDay={user?.weekStartDay as "sunday" | "monday" | undefined}
							/>
						</div>
					)}
				</div>
			) : (
				<SidebarLayout
					leftSidebar={
						<Sidebar position="left" isOpen={true}>
							<DashboardLeftSidebar
								reservations={transformedReservations}
								selectedReservationId={selectedReservationId}
								onSelectReservation={setSelectedReservationId}
								onBackToList={() => setSelectedReservationId(null)}
								currentUserId={currentUserId}
								isCollapsed={leftSidebarCollapsed}
								onCollapsedChange={setLeftSidebarCollapsed}
								viewMode={viewMode}
								periodOffset={periodOffset}
								weekStartDay={user?.weekStartDay}
								onCancel={handleCancel}
								onCheckIn={handleCheckIn}
								onCheckOut={handleCheckOut}
								onEdit={edit.startEdit}
								selectedDate={selectedDate}
								timezone={siteTimezone}
							/>
						</Sidebar>
					}
				>
					{/* Center content — one scroll column of contained modules:
				    "My Week/Month" card, then "Who's In" card.
				    Left margin tracks the responsive sidebar token. */}
					<div
						className={`relative h-full overflow-y-auto bg-[#f5f0e4] transition-all ${
							leftSidebarCollapsed ? "ml-[var(--sidebar-w-collapsed)]" : "ml-[var(--sidebar-w)]"
						}`}
					>
						{reservationsLoading ? (
							<div className="flex items-center justify-center h-full">
								<Spinner size="lg" />
							</div>
						) : (
							<div className="relative flex flex-col gap-5 p-4 lg:p-6">
								{/* Warm paper-grain wash over the whole scroll column
							    (marketing texture; 4.5% multiply — subliminal) */}
								<div aria-hidden="true" className="absolute inset-0 paper-grain" />

								{/* Hero: check-in window open NOW → one-click check-in */}
								<CheckInBanner className="relative" />

								<SectionCard
									icon={CalendarDays}
									title={viewMode === "week" ? "My Week" : "My Month"}
									subtitle="Your bookings and daily status"
									actions={
										visibleBookingCount > 0 ? (
											<span className="inline-flex items-center px-3 py-1 rounded-full bg-pop-50 text-pop-700 text-xs font-medium">
												{visibleBookingCount} booking{visibleBookingCount === 1 ? "" : "s"}
											</span>
										) : undefined
									}
								>
									<div key={viewMode} className="tab-pop-in p-4">
										{viewMode === "month" ? (
											<CalendarView
												reservations={transformedReservations}
												currentUserId={currentUserId}
												onViewOnMap={handleViewOnMap}
												onCancel={handleCancel}
												onCheckIn={handleCheckIn}
												onCheckOut={handleCheckOut}
												onDaySelect={setSelectedDate}
												onReservationClick={setSelectedReservationId}
												selectedDateExternal={selectedDate}
												statusByDate={statusByDate}
												monthOffset={periodOffset}
												hideNavigation={true}
												weekStartDay={user?.weekStartDay}
												workingHoursConfig={calendarHours}
												statusDefaults={statusDefaults}
												onStatusChange={handleStatusChange}
												onStatusClear={handleStatusClear}
												favoriteFloorId={effectiveFloorId}
											/>
										) : (
											<DashboardWeekView
												reservations={transformedReservations}
												selectedReservationId={selectedReservationId}
												selectedDay={selectedDate}
												statusByDate={statusByDate}
												onDayClick={setSelectedDate}
												onReservationClick={setSelectedReservationId}
												onStatusChange={handleStatusChange}
												onStatusClear={handleStatusClear}
												weekOffset={periodOffset}
												weekStartDay={user?.weekStartDay}
												favoriteFloorId={effectiveFloorId}
											/>
										)}
									</div>
								</SectionCard>

								{/* Who's In — team presence for the same visible period */}
								<WhosInView
									viewMode={viewMode}
									periodOffset={periodOffset}
									weekStartDay={user?.weekStartDay as "sunday" | "monday" | undefined}
								/>
							</div>
						)}
					</div>
				</SidebarLayout>
			)}

			{/* Cancel confirmation */}
			<ConfirmModal
				isOpen={cancelTargetId !== null}
				onClose={() => setCancelTargetId(null)}
				onConfirm={handleConfirmCancel}
				title="Cancel Reservation"
				message="Are you sure you want to cancel this reservation? This action cannot be undone."
				confirmLabel="Cancel Reservation"
				cancelLabel="Keep Reservation"
				variant="danger"
				isLoading={cancelMutation.isPending}
			/>

			{/* Edit modal */}
			{edit.editingReservation && (
				<ReservationEditModal
					reservation={edit.editingReservation}
					isOpen={edit.isEditModalOpen}
					onClose={edit.closeAll}
					onSave={edit.handleEditSave}
					isLoading={edit.isLoading}
					siteTimezone={editHours?.timezone ?? siteTimezone}
					workingHoursConfig={editHours}
				/>
			)}
		</main>
	);
}
