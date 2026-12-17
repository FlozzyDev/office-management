import { useMemo } from "react";
import { DataTable, DataTablePagination } from "@/components/data-table";
import type { SortState, PaginationState } from "@/components/data-table";
import type { User, UserGroup, Role, Place, UserDepartment } from "@/lib/api";
import { createUserColumns } from "../columns";

interface UsersTableViewProps {
	/** Users to display */
	users: User[];
	/** Roles for lookup */
	roles: Role[];
	/** Groups for lookup */
	groups: UserGroup[];
	/** Sites for lookup */
	sites: Place[];
	/** Departments for lookup */
	departments?: UserDepartment[];
	/** Selected user IDs */
	selectedIds: string[];
	/** Selection change callback */
	onSelectionChange: (ids: string[]) => void;
	/** Row click callback */
	onRowClick: (user: User) => void;
	/** Current sort state */
	sort: SortState;
	/** Sort change callback */
	onSortChange: (sort: SortState) => void;
	/** Pagination state */
	pagination: PaginationState;
	/** Pagination change callback */
	onPageChange: (cursor?: string) => void;
	/** Loading state */
	isLoading?: boolean;
	/** Whether user has admin permission */
	isAdmin?: boolean;
}

/**
 * Table view for users list with sorting, selection, and pagination.
 */
export function UsersTableView({
	users,
	roles,
	groups,
	sites,
	departments = [],
	selectedIds,
	onSelectionChange,
	onRowClick,
	sort,
	onSortChange,
	pagination,
	onPageChange,
	isLoading = false,
	isAdmin = false,
}: UsersTableViewProps) {
	// Create columns with role/group/site context
	const columns = useMemo(
		() => createUserColumns({ roles, groups, sites, departments }),
		[roles, groups, sites, departments],
	);

	return (
		<div className="flex flex-col h-full bg-background">
			{/* Table */}
			<div className="flex-1 min-h-0 overflow-auto">
				<DataTable
					data={users}
					columns={columns}
					getRowId={(user) => user._id}
					selectedIds={selectedIds}
					onSelectionChange={onSelectionChange}
					selectable={isAdmin}
					onRowClick={onRowClick}
					sort={sort}
					onSortChange={onSortChange}
					isLoading={isLoading}
					emptyMessage="No users found"
					isAdmin={isAdmin}
					showRowIndex
				/>
			</div>

			{/* Pagination */}
			<DataTablePagination
				pagination={pagination}
				onPageChange={onPageChange}
				displayedCount={users.length}
				isLoading={isLoading}
			/>
		</div>
	);
}
