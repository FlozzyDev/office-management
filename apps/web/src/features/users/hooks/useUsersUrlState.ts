import { useCallback, useMemo } from "react";
import { useSearchParams } from "react-router-dom";

export type SortDirection = "asc" | "desc";

export interface UsersUrlState {
	/** Search query */
	search: string;
	/** Filter by role ID */
	roleId: string | null;
	/** Filter by department ID */
	departmentId: string | null;
	/** Filter by group ID */
	groupId: string | null;
	/** Filter by site ID (default site assignment) */
	siteId: string | null;
	/** Filter by status */
	status: "active" | "suspended" | null;
	/** Sort field */
	sort: string;
	/** Sort direction */
	order: SortDirection;
	/** Pagination cursor */
	cursor: string | null;
}

export interface UsersUrlStateActions {
	setSearch: (search: string) => void;
	setRoleId: (roleId: string | null) => void;
	setDepartmentId: (departmentId: string | null) => void;
	setGroupId: (groupId: string | null) => void;
	setSiteId: (siteId: string | null) => void;
	setStatus: (status: "active" | "suspended" | null) => void;
	setSort: (sort: string, order?: SortDirection) => void;
	setCursor: (cursor: string | null) => void;
	clearFilters: () => void;
	/** Reset to first page (clear cursor) */
	resetPagination: () => void;
}

/**
 * Hook to manage users page state via URL search params.
 * Makes the current filters shareable and persists across refresh.
 */
export function useUsersUrlState(): UsersUrlState & UsersUrlStateActions {
	const [searchParams, setSearchParams] = useSearchParams();

	// Parse current state from URL params
	const state: UsersUrlState = useMemo(
		() => ({
			search: searchParams.get("search") || "",
			roleId: searchParams.get("roleId"),
			departmentId: searchParams.get("departmentId"),
			groupId: searchParams.get("groupId"),
			siteId: searchParams.get("siteId"),
			status: searchParams.get("status") as UsersUrlState["status"],
			sort: searchParams.get("sort") || "name",
			order: (searchParams.get("order") as SortDirection) || "asc",
			cursor: searchParams.get("cursor"),
		}),
		[searchParams],
	);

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
					// Reset cursor when filters change
					if (key !== "cursor") {
						next.delete("cursor");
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

	const setRoleId = useCallback(
		(roleId: string | null) => {
			updateParam("roleId", roleId);
		},
		[updateParam],
	);

	const setDepartmentId = useCallback(
		(departmentId: string | null) => {
			updateParam("departmentId", departmentId);
		},
		[updateParam],
	);

	const setGroupId = useCallback(
		(groupId: string | null) => {
			updateParam("groupId", groupId);
		},
		[updateParam],
	);

	const setSiteId = useCallback(
		(siteId: string | null) => {
			updateParam("siteId", siteId);
		},
		[updateParam],
	);

	const setStatus = useCallback(
		(status: UsersUrlState["status"]) => {
			updateParam("status", status);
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
					// Reset cursor when sort changes
					next.delete("cursor");
					return next;
				},
				{ replace: true },
			);
		},
		[setSearchParams],
	);

	const setCursor = useCallback(
		(cursor: string | null) => {
			updateParam("cursor", cursor);
		},
		[updateParam],
	);

	const clearFilters = useCallback(() => {
		setSearchParams(new URLSearchParams(), { replace: true });
	}, [setSearchParams]);

	const resetPagination = useCallback(() => {
		setSearchParams(
			(prev) => {
				const next = new URLSearchParams(prev);
				next.delete("cursor");
				return next;
			},
			{ replace: true },
		);
	}, [setSearchParams]);

	return {
		...state,
		setSearch,
		setRoleId,
		setDepartmentId,
		setGroupId,
		setSiteId,
		setStatus,
		setSort,
		setCursor,
		clearFilters,
		resetPagination,
	};
}
