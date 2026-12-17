import { Sidebar, SidebarLayout, Spinner } from "@/components";
import type { FilterConfig, SortState } from "@/components/data-table";
import { DataViewBulkToolbar, DataViewHeader } from "@/components/data-view";
import type { ReservationCardData } from "@/components/reservations";
import { ReservationEditModal } from "@/features/maps/components/reservations/ReservationEditModal";
import { useReservationEdit } from "@/features/maps/hooks/useReservationEdit";
import { usePermissions, useStableEventListener, useWorkingHours } from "@/hooks";
import { type AdminReservationsQuery, adminReservationsApi } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { useQuery } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useShallow } from "zustand/react/shallow";
import {
	DayBubbleSelector,
	MultiSelectDetailPanel,
	ReservationDetailPanel,
	WeekNavigator,
	useReservationBulkActions,
	useReservationHeaderActions,
} from "./components";
import { getWeekDateRange, useReservationsUrlState } from "./hooks";
import { useReservationFilters } from "./hooks/useReservationFilters";
import { useReservationTransform } from "./hooks/useReservationTransform";
import { type PlaceType as StorePlaceType, useReservationsUIStore } from "./store";
import { ReservationsTableView } from "./views/ReservationsTableView";

/** Number of reservations per client-side page */
const PAGE_SIZE = 25;

/**
 * Admin Reservations Page
 *
 * Loads all reservations for the selected week+location in one query,
 * then filters, sorts, and paginates entirely client-side.
 */
export function ReservationsPage() {
	const user = useAuthStore((state) => state.user);
	const { hasPermission } = usePermissions();

	// Admin permission
	const canManageReservations = hasPermission("manage_reservations");

	// Edit hook
	const edit = useReservationEdit();

	// URL state for filters, sort, week navigation
	const urlState = useReservationsUrlState();

	// ============================================
	// GRANULAR ZUSTAND SELECTORS
	// ============================================

	const actions = useReservationsUIStore(
		useShallow((state) => ({
			selectReservation: state.selectReservation,
			selectRange: state.selectRange,
			selectAll: state.selectAll,
			clearSelection: state.clearSelection,
			marqueeSelect: state.marqueeSelect,
			reset: state.reset,
		})),
	);

	const { selectedReservationIds } = useReservationsUIStore(
		useShallow((state) => ({
			selectedReservationIds: state.selectedReservationIds,
		})),
	);

	// Reset store on mount
	useEffect(() => {
		actions.reset();
	}, [actions]);

	// Client-side pagination — reset to page 0 when filters/sort/view change
	const [page, setPage] = useState(0);
	const filterKey = `${urlState.sort}|${urlState.order}|${urlState.days.join(",")}|${urlState.status}|${urlState.spaceTypeIds.join(",")}|${urlState.userIds.join(",")}|${urlState.search}|${urlState.weekOffset}`;
	const prevFilterKeyRef = useRef(filterKey);
	if (prevFilterKeyRef.current !== filterKey) {
		prevFilterKeyRef.current = filterKey;
		if (page !== 0) {
			setPage(0);
		}
	}

	// Selected place derived from URL state
	const selectedPlace = useMemo(() => {
		if (!urlState.placeId || !urlState.placeType) return null;
		return {
			id: urlState.placeId,
			type: urlState.placeType,
			name: urlState.placeName || "Location",
		};
	}, [urlState.placeId, urlState.placeType, urlState.placeName]);

	// ============================================
	// DATE RANGE CALCULATION
	// ============================================

	const dateRange = useMemo(() => {
		const { dateFrom, dateTo } = getWeekDateRange(urlState.weekOffset);
		return { date_from: dateFrom, date_to: dateTo };
	}, [urlState.weekOffset]);

	// Week start date for DayBubbleSelector
	const weekStartDate = useMemo(() => {
		return getWeekDateRange(urlState.weekOffset).weekStart;
	}, [urlState.weekOffset]);

	// ============================================
	// DATA LOADING — Single query, all weekly data
	// ============================================

	const queryFilters = useMemo((): AdminReservationsQuery => {
		const filters: AdminReservationsQuery = {};
		if (selectedPlace) {
			filters.place_id = selectedPlace.id;
		}
		filters.date_from = dateRange.date_from;
		filters.date_to = dateRange.date_to;
		// Load ALL statuses — filter by status tab client-side
		filters.status = "confirmed,tentative,cancelled";
		// Space type & user are filtered client-side (multi-select)
		filters.limit = 5000;
		return filters;
	}, [selectedPlace, dateRange]);

	const {
		data: reservationsData,
		isLoading: reservationsLoading,
		isFetching: reservationsFetching,
		error: reservationsError,
	} = useQuery({
		queryKey: ["admin-reservations", queryFilters],
		queryFn: () => adminReservationsApi.list(queryFilters),
		staleTime: 30000,
		enabled: !!selectedPlace,
	});

	const rawReservations = reservationsData?.reservations ?? [];

	// ============================================
	// SUPPORTING DATA QUERIES
	// ============================================

	// ============================================
	// TRANSFORM & FILTER (extracted hooks)
	// ============================================

	const { transformedReservations, places, spaceTypes } = useReservationTransform(rawReservations);

	const { filteredReservations, statusCounts } = useReservationFilters(
		transformedReservations,
		urlState,
	);

	// Auto-select a site when no place is selected
	useEffect(() => {
		if (urlState.placeId) return;
		if (places.length === 0) return;

		const sites = places.filter((p) => p.type === "Site");
		if (sites.length === 0) return;

		if (user?.assignedSiteId) {
			const userSite = sites.find((s) => s._id === user.assignedSiteId);
			if (userSite) {
				urlState.setPlace(userSite._id, "Site", userSite.name);
				return;
			}
		}

		if (sites.length === 1) {
			const site = sites[0];
			urlState.setPlace(site._id, "Site", site.name);
		}
	}, [places, urlState.placeId, user?.assignedSiteId, urlState]);

	// ============================================
	// CLIENT-SIDE SORTING
	// ============================================

	const sortedReservations = useMemo(() => {
		const sorted = [...filteredReservations];
		const { sort, order } = urlState;
		const dir = order === "desc" ? -1 : 1;

		sorted.sort((a, b) => {
			let aVal: string;
			let bVal: string;
			switch (sort) {
				case "start":
					aVal = a.start_datetime ?? a.date ?? "";
					bVal = b.start_datetime ?? b.date ?? "";
					break;
				case "space.name":
					aVal = (a.space.label || a.space.name).toLowerCase();
					bVal = (b.space.label || b.space.name).toLowerCase();
					break;
				case "organizer.name":
					aVal = (a.organizer.display_name || a.organizer.email).toLowerCase();
					bVal = (b.organizer.display_name || b.organizer.email).toLowerCase();
					break;
				case "checked_in_at":
					aVal = a.checked_in_at ?? "";
					bVal = b.checked_in_at ?? "";
					break;
				case "checked_out_at":
					aVal = a.checked_out_at ?? "";
					bVal = b.checked_out_at ?? "";
					break;
				case "location.floor.name":
					aVal = a.location.floor.name.toLowerCase();
					bVal = b.location.floor.name.toLowerCase();
					break;
				case "createdAt":
					aVal = a.created_at ?? "";
					bVal = b.created_at ?? "";
					break;
				default:
					aVal = "";
					bVal = "";
			}
			if (aVal < bVal) return -dir;
			if (aVal > bVal) return dir;
			return 0;
		});

		return sorted;
	}, [filteredReservations, urlState]);

	// ============================================
	// CLIENT-SIDE PAGINATION
	// ============================================

	const totalFiltered = sortedReservations.length;
	const hasNextPage = (page + 1) * PAGE_SIZE < totalFiltered;
	const hasPreviousPage = page > 0;

	const paginatedReservations = useMemo(() => {
		const start = page * PAGE_SIZE;
		return sortedReservations.slice(start, start + PAGE_SIZE);
	}, [sortedReservations, page]);

	// All reservation IDs (from filtered set) for range selection
	const allReservationIds = useMemo(
		() => sortedReservations.map((r) => r._id),
		[sortedReservations],
	);

	// ============================================
	// MUTATIONS
	// ============================================

	// Bulk mutations moved to MultiSelectDetailPanel (sidebar owns cancel action)

	// Keyboard shortcuts for selection
	useStableEventListener(document, "keydown", (e: KeyboardEvent) => {
		if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
			return;
		}
		if (e.key === "Escape") {
			actions.clearSelection();
		}
	});

	// ============================================
	// HANDLERS
	// ============================================

	const handlePlaceSelect = useCallback(
		(placeId: string, placeType: StorePlaceType, placeName: string) => {
			urlState.setPlace(placeId, placeType, placeName);
		},
		[urlState],
	);

	const handleReservationClick = useCallback(
		(reservation: ReservationCardData) => {
			actions.selectReservation(reservation._id, false);
		},
		[actions],
	);

	const handleCloseDetail = useCallback(() => {
		actions.clearSelection();
	}, [actions]);

	const handleSelectAll = useCallback(() => {
		actions.selectAll(allReservationIds);
	}, [actions, allReservationIds]);

	const handleSelectionChange = useCallback(
		(ids: string[]) => {
			actions.selectAll(ids);
		},
		[actions],
	);

	const handleSortChange = useCallback(
		(sort: SortState) => {
			urlState.setSort(sort.column, sort.direction);
		},
		[urlState],
	);

	// ============================================
	// DERIVED STATE
	// ============================================

	const selectedReservation = useMemo(() => {
		if (selectedReservationIds.size !== 1) return null;
		const [firstId] = selectedReservationIds;
		return transformedReservations.find((r) => r._id === firstId) ?? null;
	}, [selectedReservationIds, transformedReservations]);

	const selectedReservations = useMemo(() => {
		return transformedReservations.filter((r) => selectedReservationIds.has(r._id));
	}, [transformedReservations, selectedReservationIds]);

	const showSingleDetailPanel = selectedReservationIds.size === 1;
	const showMultiSelectPanel = selectedReservationIds.size > 1;

	// ============================================
	// FILTER CONFIG (DataViewHeader pattern)
	// ============================================

	const filterConfigs: FilterConfig[] = useMemo(
		() => [
			{
				id: "spaceType",
				label: "Space Type",
				type: "select",
				options: spaceTypes.map((st) => ({ value: st._id, label: st.name })),
			},
		],
		[spaceTypes],
	);

	const filterValues = useMemo(
		() => [
			{
				id: "spaceType",
				value: urlState.spaceTypeIds.length > 0 ? urlState.spaceTypeIds[0] : "",
			},
		],
		[urlState.spaceTypeIds],
	);

	const handleFilterChange = useCallback(
		(id: string, value: string | string[] | undefined) => {
			const strValue = Array.isArray(value) ? value[0] : value;
			if (id === "spaceType") {
				urlState.setSpaceTypeIds(strValue ? [strValue] : []);
			}
		},
		[urlState],
	);

	// Bulk actions for toolbar
	const bulkActions = useReservationBulkActions();

	// "Today" button handler — jump to current week and select today's day bubble
	const handleTodayClick = useCallback(() => {
		const todayIndex = (new Date().getDay() + 6) % 7; // Mon=0
		urlState.setDays([todayIndex]);
	}, [urlState]);

	// Header actions: location dropdown + status tabs
	const headerActions = useReservationHeaderActions({
		places,
		selectedPlaceId: selectedPlace?.id ?? null,
		onPlaceSelect: handlePlaceSelect,
		statusCounts,
		activeStatus: urlState.status,
		onStatusChange: urlState.setStatus,
	});

	// Convert selection Set to array for table
	const selectedIdsArray = useMemo(
		() => Array.from(selectedReservationIds),
		[selectedReservationIds],
	);

	// The edit modal offers the hours of the floor the reservation is on.
	const { config: editModalHours } = useWorkingHours(
		edit.editingReservation?.location?.floor?._id || undefined,
	);

	return (
		<main className="flex flex-col h-page bg-muted">
			<h1 className="sr-only">Reservations</h1>
			{/* Subtle loading indicator when refetching */}
			{reservationsFetching && !reservationsLoading && (
				<div className="absolute top-0 left-0 right-0 h-1 bg-primary-500/20 z-50">
					<div className="h-full bg-primary-500 animate-pulse" style={{ width: "100%" }} />
				</div>
			)}

			{/* Shared Header with search + filters */}
			<DataViewHeader
				searchPlaceholder="Search reservations..."
				searchValue={urlState.search}
				onSearchChange={urlState.setSearch}
				filters={filterConfigs}
				filterValues={filterValues}
				onFilterChange={handleFilterChange}
				actions={headerActions}
			/>

			{/* Week Navigator + Day Bubble Selector */}
			{selectedPlace && !reservationsLoading && (
				<div className="flex items-center justify-center gap-6 px-4 py-2 border-b border-border bg-background">
					<WeekNavigator
						weekOffset={urlState.weekOffset}
						onWeekOffsetChange={urlState.setWeekOffset}
						onTodayClick={handleTodayClick}
					/>
					<div className="h-6 w-px bg-border" />
					<DayBubbleSelector
						selectedDays={urlState.days}
						onSelectedDaysChange={urlState.setDays}
						weekStartDate={weekStartDate}
					/>
				</div>
			)}

			<SidebarLayout
				rightSidebar={
					<Sidebar
						position="right"
						isOpen={showSingleDetailPanel || (showMultiSelectPanel && canManageReservations)}
						width="w-80"
					>
						{showSingleDetailPanel && selectedReservation && (
							<ReservationDetailPanel
								reservation={selectedReservation}
								onClose={handleCloseDetail}
								onEdit={canManageReservations ? edit.startEdit : undefined}
								canManageReservations={canManageReservations}
							/>
						)}
						{showMultiSelectPanel && (
							<MultiSelectDetailPanel
								selectedIds={selectedReservationIds}
								totalCount={totalFiltered}
								reservations={transformedReservations}
								onSelectAll={handleSelectAll}
								onClearSelection={actions.clearSelection}
							/>
						)}
					</Sidebar>
				}
			>
				{/* No place selected - show empty state */}
				{!selectedPlace ? (
					<div className="flex-1 flex items-center justify-center">
						<div className="text-center max-w-md p-8">
							<div className="w-16 h-16 mx-auto mb-4 bg-primary-50 rounded-2xl flex items-center justify-center">
								<svg
									className="w-8 h-8 text-primary-500"
									fill="none"
									viewBox="0 0 24 24"
									stroke="currentColor"
									aria-hidden="true"
								>
									<circle cx="12" cy="10" r="3" strokeWidth="2" />
									<path
										d="M12 21.7C17.3 17 20 13 20 10a8 8 0 1 0-16 0c0 3 2.7 7 8 11.7z"
										strokeWidth="2"
									/>
								</svg>
							</div>
							<h2 className="text-lg font-semibold text-foreground mb-2">Select a Location</h2>
							<p className="text-sm text-muted-foreground mb-4">
								Choose a site, building, or floor from the dropdown in the header to view
								reservations.
							</p>
						</div>
					</div>
				) : reservationsLoading ? (
					<div className="flex-1 flex items-center justify-center">
						<Spinner size="lg" />
					</div>
				) : reservationsError ? (
					<div className="flex-1 flex items-center justify-center">
						<div className="bg-red-50 border border-red-200 rounded-lg p-4 text-red-700">
							Failed to load reservations
						</div>
					</div>
				) : (
					<div className="flex-1 flex flex-col overflow-hidden">
						<ReservationsTableView
							reservations={paginatedReservations}
							selectedIds={selectedIdsArray}
							onSelectionChange={handleSelectionChange}
							onRowClick={handleReservationClick}
							sort={{
								column: urlState.sort,
								direction: urlState.order,
							}}
							onSortChange={handleSortChange}
							totalFiltered={totalFiltered}
							hasNextPage={hasNextPage}
							hasPreviousPage={hasPreviousPage}
							onNextPage={() => setPage((p) => p + 1)}
							onPreviousPage={() => setPage((p) => Math.max(0, p - 1))}
							isLoading={reservationsLoading}
							isAdmin={canManageReservations}
							startIndex={page * PAGE_SIZE}
						/>
					</div>
				)}
			</SidebarLayout>

			{/* Bulk Actions Toolbar */}
			{canManageReservations && (
				<DataViewBulkToolbar
					selectedItems={selectedReservations}
					totalCount={totalFiltered}
					onClearSelection={actions.clearSelection}
					onSelectAll={handleSelectAll}
					actions={bulkActions}
				/>
			)}

			{/* Bulk operations handled in MultiSelectDetailPanel sidebar */}

			{/* Edit modal */}
			{edit.editingReservation && (
				<ReservationEditModal
					reservation={edit.editingReservation}
					isOpen={edit.isEditModalOpen}
					onClose={edit.closeAll}
					onSave={edit.handleEditSave}
					isLoading={edit.isLoading}
					siteTimezone={editModalHours?.timezone}
					workingHoursConfig={editModalHours}
				/>
			)}
		</main>
	);
}
