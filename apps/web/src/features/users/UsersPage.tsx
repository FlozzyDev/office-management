import { Button, Spinner } from "@/components";
import type { FilterConfig, SortState } from "@/components/data-table";
import { DataViewHeader } from "@/components/data-view";
import { Sidebar, SidebarLayout } from "@/components/layout";
import { ConfirmModal } from "@/components/modals";
import { TabButtons } from "@/components/ui";
import { usePermissions, useStableEventListener } from "@/hooks";
import { usePlaces } from "@/hooks/usePlaces";
import { useRoles } from "@/hooks/useRoles";
import { useUserDepartments } from "@/hooks/useUserDepartments";
import { useUserGroups } from "@/hooks/useUserGroups";
import { userGroupsApi, usersApi } from "@/lib/api";
import {
	DndContext,
	type DragEndEvent,
	type DragOverEvent,
	DragOverlay,
	type DragStartEvent,
	PointerSensor,
	pointerWithin,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
	AddUserModal,
	CreateDepartmentPanel,
	CreateGroupPanel,
	CreateRolePanel,
	DepartmentDetailPanel,
	GroupDetailPanel,
	GroupTag,
	MultiSelectDetailPanel,
	RoleBadge,
	RoleDetailPanel,
	UserDetailPanel,
} from "./components";
import { useUsersUrlState } from "./hooks/useUsersUrlState";
import { useUsersUIStore } from "./store/users-store";
import { DepartmentsTableView, GroupsTableView, UsersTableView } from "./views";

import type { User, UserDepartment, UserGroup } from "@/lib/api";

type UsersPageTab = "users" | "departments" | "groups";

const BULK_CONFIRM_THRESHOLD = 5;
const PAGE_SIZE = 50;

export function UsersPage() {
	const queryClient = useQueryClient();
	const { hasPermission } = usePermissions();
	const canManageUsers = hasPermission("manage_users");

	// Tab state
	const [activeTab, setActiveTab] = useState<UsersPageTab>("users");

	// Add User modal state
	const [showAddUserModal, setShowAddUserModal] = useState(false);

	// URL state for filters, sort, pagination
	const navigate = useNavigate();
	const urlState = useUsersUrlState();

	// Use Zustand store for UI state (selection, drag, etc.)
	const {
		isDragging,
		dragType,
		dragItemName,
		setDragState,
		selectedUserIds,
		selectAll,
		clearSelection,
		detailPanelType,
		detailPanelId,
		setDetailPanel,
		// Reset function
		reset,
	} = useUsersUIStore();

	// Reset store on mount - fresh start for each page visit
	useEffect(() => {
		reset();
	}, [reset]);

	// DnD sensors - add a small activation distance to allow clicks
	const sensors = useSensors(
		useSensor(PointerSensor, {
			activationConstraint: {
				distance: 8,
			},
		}),
	);

	// Keyboard shortcuts
	useStableEventListener(document, "keydown", (e: KeyboardEvent) => {
		// Don't trigger if typing in input
		if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) {
			return;
		}

		// Escape - clear selection and panels
		if (e.key === "Escape") {
			clearSelection();
			if (
				detailPanelType === "role" ||
				detailPanelType === "group" ||
				detailPanelType === "department"
			) {
				setDetailPanel(null, null);
			}
			return;
		}
	});

	// Local state for modals

	// Bulk confirmation state (for drag-drop bulk operations)
	const [pendingBulkOperation, setPendingBulkOperation] = useState<{
		type: "role" | "group";
		itemId: string;
		itemName: string;
		userIds: string[];
	} | null>(null);

	// Track current drop target for highlighting
	const [, setActiveDropTargetUserId] = useState<string | null>(null);

	// Fetch users with pagination
	const {
		data: usersData,
		isLoading: isLoadingUsers,
		error: usersError,
	} = useQuery({
		queryKey: [
			"users",
			"paginated",
			urlState.search,
			urlState.roleId,
			urlState.departmentId,
			urlState.groupId,
			urlState.siteId,
			urlState.status,
			urlState.sort,
			urlState.order,
			urlState.cursor,
		],
		queryFn: () =>
			usersApi.listPaginated({
				search: urlState.search || undefined,
				roleId: urlState.roleId ?? undefined,
				departmentId: urlState.departmentId ?? undefined,
				groupId: urlState.groupId ?? undefined,
				siteId: urlState.siteId ?? undefined,
				status: urlState.status ?? undefined,
				sort: urlState.sort,
				order: urlState.order,
				limit: PAGE_SIZE,
				cursor: urlState.cursor ?? undefined,
			}),
	});

	// Fetch user groups
	const { userGroups: groups } = useUserGroups();

	// Fetch departments
	const { userDepartments: departments, isLoading: isLoadingDepartments } = useUserDepartments();

	// Fetch roles
	const { roles } = useRoles();

	// Fetch sites (for default site column/filter)
	const { sites } = usePlaces();

	// Users for table view (paginated)
	const paginatedUsers = usersData?.users ?? [];

	// Mutations for drag-drop actions
	const updateRoleMutation = useMutation({
		mutationFn: async ({ userIds, roleId }: { userIds: string[]; roleId: string }) => {
			await Promise.all(userIds.map((userId) => usersApi.update(userId, { roleId })));
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
		},
	});

	const addToGroupMutation = useMutation({
		mutationFn: ({ groupId, userIds }: { groupId: string; userIds: string[] }) =>
			userGroupsApi.addMembers(groupId, userIds),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
		},
	});

	// Drag event handlers
	const handleDragStart = useCallback(
		(event: DragStartEvent) => {
			const { active } = event;
			const data = active.data.current as {
				type?: string;
				roleId?: string;
				roleName?: string;
				groupId?: string;
				groupName?: string;
			};

			if (data?.type === "role") {
				setDragState(true, "role", data.roleId ?? null, data.roleName ?? null);
			} else if (data?.type === "group") {
				setDragState(true, "group", data.groupId ?? null, data.groupName ?? null);
			}
		},
		[setDragState],
	);

	const handleDragOver = useCallback((event: DragOverEvent) => {
		const overData = event.over?.data.current as { type?: string; userId?: string } | undefined;
		if (overData?.type === "user" && overData.userId) {
			setActiveDropTargetUserId(overData.userId);
		} else {
			setActiveDropTargetUserId(null);
		}
	}, []);

	const handleDragEnd = useCallback(
		(event: DragEndEvent) => {
			const { active, over } = event;

			const currentDragType = active.data.current?.type as string | undefined;
			const roleId = active.data.current?.roleId as string | undefined;
			const roleName = active.data.current?.roleName as string | undefined;
			const groupId = active.data.current?.groupId as string | undefined;
			const groupName = active.data.current?.groupName as string | undefined;

			setDragState(false);
			setActiveDropTargetUserId(null);

			if (!over) return;

			const overData = over.data.current as {
				type?: string;
				userId?: string;
			};

			// Check if dropped on a user card
			if (overData?.type === "user" && overData.userId) {
				const targetUserId = overData.userId;
				const targetIds = selectedUserIds.includes(targetUserId) ? selectedUserIds : [targetUserId];

				if (currentDragType === "role" && roleId) {
					if (targetIds.length > BULK_CONFIRM_THRESHOLD) {
						setPendingBulkOperation({
							type: "role",
							itemId: roleId,
							itemName: roleName || "Role",
							userIds: targetIds,
						});
					} else {
						updateRoleMutation.mutate({ userIds: targetIds, roleId });
					}
				}

				if (currentDragType === "group" && groupId) {
					if (targetIds.length > BULK_CONFIRM_THRESHOLD) {
						setPendingBulkOperation({
							type: "group",
							itemId: groupId,
							itemName: groupName || "Group",
							userIds: targetIds,
						});
					} else {
						addToGroupMutation.mutate({ groupId, userIds: targetIds });
					}
				}
			}
		},
		[selectedUserIds, setDragState, updateRoleMutation, addToGroupMutation],
	);

	// Handle bulk operation confirmation (for drag-drop)
	const handleBulkConfirm = useCallback(() => {
		if (!pendingBulkOperation) return;

		if (pendingBulkOperation.type === "role") {
			updateRoleMutation.mutate({
				userIds: pendingBulkOperation.userIds,
				roleId: pendingBulkOperation.itemId,
			});
		} else if (pendingBulkOperation.type === "group") {
			addToGroupMutation.mutate({
				groupId: pendingBulkOperation.itemId,
				userIds: pendingBulkOperation.userIds,
			});
		}
		setPendingBulkOperation(null);
	}, [pendingBulkOperation, updateRoleMutation, addToGroupMutation]);

	const handleBulkCancel = useCallback(() => {
		setPendingBulkOperation(null);
	}, []);

	// User interaction handlers
	const handleUserClick = useCallback(
		(user: User) => {
			// Allow all users to view user details (read-only for non-admins)
			if (
				detailPanelType === "role" ||
				detailPanelType === "group" ||
				detailPanelType === "department"
			) {
				setDetailPanel(null, null);
			}
			selectAll([user._id]);
		},
		[selectAll, detailPanelType, setDetailPanel],
	);

	const handleGroupRowClick = useCallback(
		(group: UserGroup) => {
			clearSelection();
			setDetailPanel("group", group._id);
		},
		[clearSelection, setDetailPanel],
	);

	const handleDepartmentRowClick = useCallback(
		(department: UserDepartment) => {
			clearSelection();
			setDetailPanel("department", department._id);
		},
		[clearSelection, setDetailPanel],
	);

	const handleSelectAll = useCallback(() => {
		selectAll(paginatedUsers.map((u) => u._id));
	}, [selectAll, paginatedUsers]);

	// Table sort change handler
	const handleSortChange = useCallback(
		(sort: SortState) => {
			urlState.setSort(sort.column, sort.direction);
		},
		[urlState],
	);

	// Table selection change handler
	const handleSelectionChange = useCallback(
		(ids: string[]) => {
			selectAll(ids);
		},
		[selectAll],
	);

	// Pagination change handler
	const handlePageChange = useCallback(
		(cursor?: string) => {
			urlState.setCursor(cursor ?? null);
		},
		[urlState],
	);

	// Filter options
	const filterConfigs: FilterConfig[] = useMemo(
		() => [
			{
				id: "roleId",
				label: "Role",
				type: "select",
				options: roles.map((r) => ({ value: r._id, label: r.name })),
			},
			{
				id: "departmentId",
				label: "Department",
				type: "select",
				options: departments.map((d) => ({ value: d._id, label: d.name })),
			},
			{
				id: "groupId",
				label: "Group",
				type: "select",
				options: groups.map((g) => ({ value: g._id, label: g.name })),
			},
			{
				id: "siteId",
				label: "Site",
				type: "select",
				options: sites.map((s) => ({ value: s._id, label: s.name })),
			},
			{
				id: "status",
				label: "Status",
				type: "select",
				options: [
					{ value: "active", label: "Active" },
					{ value: "suspended", label: "Suspended" },
				],
			},
		],
		[roles, departments, groups, sites],
	);

	const filterValues = useMemo(
		() => [
			{ id: "roleId", value: urlState.roleId ?? "" },
			{ id: "departmentId", value: urlState.departmentId ?? "" },
			{ id: "groupId", value: urlState.groupId ?? "" },
			{ id: "siteId", value: urlState.siteId ?? "" },
			{ id: "status", value: urlState.status ?? "" },
		],
		[urlState.roleId, urlState.departmentId, urlState.groupId, urlState.siteId, urlState.status],
	);

	const handleFilterChange = useCallback(
		(id: string, value: string | string[] | undefined) => {
			const strValue = Array.isArray(value) ? value[0] : value;
			if (id === "roleId") urlState.setRoleId(strValue ?? null);
			else if (id === "departmentId") urlState.setDepartmentId(strValue ?? null);
			else if (id === "groupId") urlState.setGroupId(strValue ?? null);
			else if (id === "siteId") urlState.setSiteId(strValue ?? null);
			else if (id === "status") urlState.setStatus((strValue as any) ?? null);
		},
		[urlState],
	);

	// Header actions for DataViewHeader: tabs + create buttons
	const headerActions = useMemo(
		() => (
			<div className="flex items-center gap-3">
				<TabButtons<UsersPageTab>
					options={[
						{
							value: "users",
							label: "Users",
							count: usersData?.total ?? 0,
						},
						{
							value: "departments",
							label: "Departments",
							count: departments.length,
						},
						{ value: "groups", label: "Groups", count: groups.length },
					]}
					activeTab={activeTab}
					onChange={setActiveTab}
				/>
				{canManageUsers && activeTab === "users" && (
					<div className="flex items-center gap-2">
						<Button variant="outline" onClick={() => navigate("/users/import")}>
							Import users (CSV)
						</Button>
						<Button onClick={() => setShowAddUserModal(true)}>+ User</Button>
					</div>
				)}
				{canManageUsers && activeTab === "departments" && (
					<Button onClick={() => setDetailPanel("department", "__create__")}>+ Department</Button>
				)}
				{canManageUsers && activeTab === "groups" && (
					<Button onClick={() => setDetailPanel("group", "__create__")}>+ Group</Button>
				)}
			</div>
		),
		[
			usersData?.total,
			departments.length,
			groups.length,
			activeTab,
			canManageUsers,
			setDetailPanel,
			navigate,
		],
	);

	// Panel visibility
	const showSingleUserPanel = selectedUserIds.length === 1;
	const showMultiSelectPanel = selectedUserIds.length > 1;
	const showRolePanel =
		detailPanelType === "role" && !!detailPanelId && detailPanelId !== "__create__";
	const showGroupPanel =
		detailPanelType === "group" && !!detailPanelId && detailPanelId !== "__create__";
	const showDepartmentPanel =
		detailPanelType === "department" && !!detailPanelId && detailPanelId !== "__create__";
	const showAnyPanel =
		showSingleUserPanel ||
		showMultiSelectPanel ||
		showRolePanel ||
		showGroupPanel ||
		showDepartmentPanel;

	// Pagination state for table view
	const paginationState = useMemo(
		() => ({
			cursor: urlState.cursor ?? undefined,
			nextCursor: usersData?.nextCursor ?? null,
			prevCursor: usersData?.prevCursor ?? null,
			total: usersData?.total ?? 0,
			pageSize: PAGE_SIZE,
		}),
		[urlState.cursor, usersData],
	);

	return (
		<main className="flex flex-col h-page bg-muted">
			<DndContext
				sensors={sensors}
				collisionDetection={pointerWithin}
				onDragStart={handleDragStart}
				onDragOver={handleDragOver}
				onDragEnd={handleDragEnd}
			>
				{/* Shared Header */}
				<DataViewHeader
					searchPlaceholder="Search users..."
					searchValue={urlState.search}
					onSearchChange={urlState.setSearch}
					filters={filterConfigs}
					filterValues={filterValues}
					onFilterChange={handleFilterChange}
					actions={headerActions}
				/>

				<SidebarLayout
					rightSidebar={
						<Sidebar
							position="right"
							isOpen={showSingleUserPanel || (showAnyPanel && canManageUsers)}
						>
							{showMultiSelectPanel && (
								<MultiSelectDetailPanel
									selectedUserIds={selectedUserIds}
									users={paginatedUsers}
									groups={groups as UserGroup[]}
									departments={departments}
									sites={sites}
									onClearSelection={clearSelection}
									onSelectAll={handleSelectAll}
									totalUsers={paginatedUsers.length}
								/>
							)}
							{showSingleUserPanel && (
								<UserDetailPanel userId={selectedUserIds[0]} onClose={clearSelection} />
							)}
							{showRolePanel && detailPanelId && (
								<RoleDetailPanel
									roleId={detailPanelId}
									onClose={() => setDetailPanel(null, null)}
								/>
							)}
							{showGroupPanel && detailPanelId && (
								<GroupDetailPanel
									groupId={detailPanelId}
									onClose={() => setDetailPanel(null, null)}
								/>
							)}
							{showDepartmentPanel && detailPanelId && (
								<DepartmentDetailPanel
									departmentId={detailPanelId}
									onClose={() => setDetailPanel(null, null)}
								/>
							)}
						</Sidebar>
					}
				>
					{/* Tab Content — key remount replays the pop-in on tab switch */}
					<div key={activeTab} className="tab-pop-in h-full flex flex-col">
						{activeTab === "users" &&
							(isLoadingUsers && paginatedUsers.length === 0 ? (
								<div className="flex-1 flex items-center justify-center">
									<Spinner />
								</div>
							) : usersError ? (
								<div className="flex-1 flex items-center justify-center text-red-600">
									Failed to load users
								</div>
							) : (
								// data-ph-mask: member emails/names are PII — masked in session replay
								<div data-ph-mask className="h-full flex flex-col">
									<UsersTableView
										users={paginatedUsers}
										roles={roles}
										groups={groups as UserGroup[]}
										sites={sites}
										departments={departments}
										selectedIds={selectedUserIds}
										onSelectionChange={handleSelectionChange}
										onRowClick={handleUserClick}
										sort={{ column: urlState.sort, direction: urlState.order }}
										onSortChange={handleSortChange}
										pagination={paginationState}
										onPageChange={handlePageChange}
										isLoading={isLoadingUsers}
										isAdmin={canManageUsers}
									/>
								</div>
							))}

						{activeTab === "departments" && (
							<DepartmentsTableView
								departments={departments}
								isLoading={isLoadingDepartments}
								onRowClick={handleDepartmentRowClick}
							/>
						)}

						{activeTab === "groups" && (
							<GroupsTableView groups={groups as UserGroup[]} onRowClick={handleGroupRowClick} />
						)}
					</div>
				</SidebarLayout>

				{/* Create panels */}
				{detailPanelType === "role" && detailPanelId === "__create__" && (
					<div className="absolute top-0 right-0 bottom-0 z-20">
						<CreateRolePanel onClose={() => setDetailPanel(null, null)} />
					</div>
				)}
				{detailPanelType === "group" && detailPanelId === "__create__" && (
					<div className="absolute top-0 right-0 bottom-0 z-20">
						<CreateGroupPanel onClose={() => setDetailPanel(null, null)} />
					</div>
				)}
				{detailPanelType === "department" && detailPanelId === "__create__" && (
					<div className="absolute top-0 right-0 bottom-0 z-20">
						<CreateDepartmentPanel onClose={() => setDetailPanel(null, null)} />
					</div>
				)}

				{/* Modals */}
				<AddUserModal isOpen={showAddUserModal} onClose={() => setShowAddUserModal(false)} />

				{/* Bulk operation confirmation (drag-drop) */}
				<ConfirmModal
					isOpen={!!pendingBulkOperation}
					onClose={handleBulkCancel}
					onConfirm={handleBulkConfirm}
					title={`Assign to ${pendingBulkOperation?.userIds.length ?? 0} users?`}
					message={`Are you sure you want to assign "${pendingBulkOperation?.itemName}" to ${pendingBulkOperation?.userIds.length ?? 0} selected users?`}
					confirmLabel="Assign"
					variant="default"
				/>

				{/* Drag Overlay */}
				<DragOverlay>
					{isDragging && dragType === "role" && dragItemName && (
						<div className="bg-card border border-border rounded-lg px-3 py-2 shadow-xl opacity-90">
							<RoleBadge role={dragItemName} size="sm" />
						</div>
					)}
					{isDragging && dragType === "group" && dragItemName && (
						<div className="bg-card border border-border rounded-lg px-3 py-2 shadow-xl opacity-90">
							<GroupTag group={dragItemName} />
						</div>
					)}
				</DragOverlay>
			</DndContext>
		</main>
	);
}
