import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";
import type { PlaceType } from "../store/reservations-store";
import { getLocalDateString } from "@/lib/utils";

export type SortDirection = "asc" | "desc";

export interface ReservationsUrlState {
	/** Search query */
	search: string;

	// Place selection (required for querying)
	/** Selected place ID */
	placeId: string | null;
	/** Selected place type */
	placeType: PlaceType | null;
	/** Selected place name (for display) */
	placeName: string | null;

	// Date navigation
	/** Week offset from current week (0 = this week, -1 = last week, etc.) */
	weekOffset: number;
	/** Selected day indices (0=Mon..6=Sun), empty = all days */
	days: number[];

	// Filters
	/** Active status tab: confirmed, tentative, or cancelled */
	status: string;
	/** Space type ID filters (multi-select) */
	spaceTypeIds: string[];
	/** User ID filters (multi-select) */
	userIds: string[];

	// Sorting
	/** Sort field */
	sort: string;
	/** Sort direction */
	order: SortDirection;
}

export interface ReservationsUrlStateActions {
	setSearch: (search: string) => void;
	setPlace: (placeId: string | null, placeType: PlaceType | null, placeName: string | null) => void;
	setWeekOffset: (offset: number) => void;
	setDays: (days: number[]) => void;
	setStatus: (status: string) => void;
	setSpaceTypeIds: (ids: string[]) => void;
	setUserIds: (ids: string[]) => void;
	setSort: (sort: string, order?: SortDirection) => void;
	clearFilters: () => void;
}

/**
 * Get the Monday–Sunday date range for a given week offset.
 * Week starts on Monday (ISO week).
 * @param weekOffset 0 = current week, -1 = last week, +1 = next week
 */
export function getWeekDateRange(weekOffset: number): {
	dateFrom: string;
	dateTo: string;
	weekStart: Date;
} {
	const now = new Date();
	// Get Monday of the current week
	const dayOfWeek = now.getDay(); // 0=Sun, 1=Mon, ..., 6=Sat
	const mondayOffset = dayOfWeek === 0 ? -6 : 1 - dayOfWeek;

	const monday = new Date(now);
	monday.setDate(monday.getDate() + mondayOffset + weekOffset * 7);
	monday.setHours(0, 0, 0, 0);

	const sunday = new Date(monday);
	sunday.setDate(sunday.getDate() + 6);

	return {
		dateFrom: getLocalDateString(monday),
		dateTo: getLocalDateString(sunday),
		weekStart: monday,
	};
}

/**
 * Hook to manage reservations page state via URL search params.
 * Makes the current filters shareable and persists across refresh.
 */
export function useReservationsUrlState(): ReservationsUrlState & ReservationsUrlStateActions {
	const [searchParams, setSearchParams] = useSearchParams();

	// Parse current state from URL params
	const state: ReservationsUrlState = useMemo(() => {
		// Parse days from comma-separated string
		const daysParam = searchParams.get("days");
		const days: number[] = daysParam
			? daysParam
					.split(",")
					.map(Number)
					.filter((n) => !Number.isNaN(n) && n >= 0 && n <= 6)
			: [];

		return {
			search: searchParams.get("search") || "",

			// Place selection
			placeId: searchParams.get("placeId"),
			placeType: searchParams.get("placeType") as PlaceType | null,
			placeName: searchParams.get("placeName"),

			// Date navigation
			weekOffset: Number.parseInt(searchParams.get("weekOffset") || "0", 10) || 0,
			days,

			// Filters
			status: searchParams.get("status") || "confirmed",
			spaceTypeIds: searchParams.get("spaceTypes")?.split(",").filter(Boolean) ?? [],
			userIds: searchParams.get("users")?.split(",").filter(Boolean) ?? [],

			// Sorting
			sort: searchParams.get("sort") || "start",
			order: (searchParams.get("order") as SortDirection) || "asc",
		};
	}, [searchParams]);

	// Helper to update a single param
	const updateParam = useCallback(
		(key: string, value: string | null) => {
			setSearchParams(
				(prev) => {
					const next = new URLSearchParams(prev);
					if (value === null || value === "") {
						next.delete(key);
					} else {
						next.set(key, value);
					}
					return next;
				},
				{ replace: true },
			);
		},
		[setSearchParams],
	);

	// Actions
	const setSearch = useCallback(
		(search: string) => {
			updateParam("search", search || null);
		},
		[updateParam],
	);

	const setPlace = useCallback(
		(placeId: string | null, placeType: PlaceType | null, placeName: string | null) => {
			setSearchParams(
				(prev) => {
					const next = new URLSearchParams(prev);
					if (placeId) {
						next.set("placeId", placeId);
					} else {
						next.delete("placeId");
					}
					if (placeType) {
						next.set("placeType", placeType);
					} else {
						next.delete("placeType");
					}
					if (placeName) {
						next.set("placeName", placeName);
					} else {
						next.delete("placeName");
					}
					return next;
				},
				{ replace: true },
			);
		},
		[setSearchParams],
	);

	const setWeekOffset = useCallback(
		(offset: number) => {
			updateParam("weekOffset", offset === 0 ? null : String(offset));
		},
		[updateParam],
	);

	const setDays = useCallback(
		(days: number[]) => {
			const value =
				days.length === 0 || days.length === 7 ? null : days.sort((a, b) => a - b).join(",");
			updateParam("days", value);
		},
		[updateParam],
	);

	const setStatus = useCallback(
		(status: string) => {
			// "confirmed" is the default, so remove the param to keep URL clean
			updateParam("status", status === "confirmed" ? null : status);
		},
		[updateParam],
	);

	const setSpaceTypeIds = useCallback(
		(ids: string[]) => {
			updateParam("spaceTypes", ids.length > 0 ? ids.join(",") : null);
		},
		[updateParam],
	);

	const setUserIds = useCallback(
		(ids: string[]) => {
			updateParam("users", ids.length > 0 ? ids.join(",") : null);
		},
		[updateParam],
	);

	const setSort = useCallback(
		(sort: string, order?: SortDirection) => {
			setSearchParams(
				(prev) => {
					const next = new URLSearchParams(prev);
					next.set("sort", sort);
					if (order) {
						next.set("order", order);
					}
					return next;
				},
				{ replace: true },
			);
		},
		[setSearchParams],
	);

	const clearFilters = useCallback(() => {
		setSearchParams(
			(prev) => {
				const next = new URLSearchParams();
				// Preserve place selection (required)
				const placeId = prev.get("placeId");
				if (placeId) next.set("placeId", placeId);
				const placeType = prev.get("placeType");
				if (placeType) next.set("placeType", placeType);
				const placeName = prev.get("placeName");
				if (placeName) next.set("placeName", placeName);
				// Preserve week offset
				const weekOffset = prev.get("weekOffset");
				if (weekOffset) next.set("weekOffset", weekOffset);
				return next;
			},
			{ replace: true },
		);
	}, [setSearchParams]);

	return {
		...state,
		setSearch,
		setPlace,
		setWeekOffset,
		setDays,
		setStatus,
		setSpaceTypeIds,
		setUserIds,
		setSort,
		clearFilters,
	};
}
