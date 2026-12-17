import {
	Button,
	ConfirmModal,
	DetailPanel,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	TabButtons,
} from "@/components";
import { useRoles } from "@/hooks/useRoles";
import { userGroupsApi, usersApi } from "@/lib/api";
import type { Place, User, UserDepartment, UserGroup } from "@/lib/api";
import type { DailyStatusType, StatusDefaults } from "@app/core-domain";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
	Ban,
	Building2,
	Calendar,
	ChevronDown,
	MapPin,
	Shield,
	Trash2,
	UserCheck,
	Users,
	X,
} from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { WorkingDaysBubbles } from "../shared/WorkingDaysBubbles";

type BulkTab = "details" | "admin";

interface MultiSelectDetailPanelProps {
	selectedUserIds: string[];
	users: User[];
	groups: UserGroup[];
	departments: UserDepartment[];
	sites: Place[];
	onClearSelection: () => void;
	onSelectAll: () => void;
	totalUsers: number;
}

export function MultiSelectDetailPanel({
	selectedUserIds,
	users,
	groups,
	departments,
	sites,
	onClearSelection,
	onSelectAll,
	totalUsers,
}: MultiSelectDetailPanelProps) {
	const queryClient = useQueryClient();
	const [activeTab, setActiveTab] = useState<BulkTab>("details");
	const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
	const [showSuspendConfirm, setShowSuspendConfirm] = useState(false);
	const [showScheduleEditor, setShowScheduleEditor] = useState(false);
	const [bulkSchedule, setBulkSchedule] = useState<StatusDefaults>({});

	// Fetch roles for dropdown
	const { roles } = useRoles();

	// Get selected users data
	const selectedUsers = useMemo(() => {
		return users.filter((u) => selectedUserIds.includes(u._id));
	}, [users, selectedUserIds]);

	// Calculate group membership counts for selected users (User.groupIds is
	// the single source of truth)
	const groupMembershipCounts = useMemo(() => {
		const counts: Record<string, number> = {};

		for (const user of selectedUsers) {
			for (const groupId of user.groupIds || []) {
				counts[groupId] = (counts[groupId] || 0) + 1;
			}
		}

		return counts;
	}, [selectedUsers]);

	// Groups that have at least one selected user
	const groupsWithSelectedUsers = useMemo(() => {
		return groups
			.filter((g) => groupMembershipCounts[g._id] > 0)
			.sort((a, b) => {
				// Sort by count descending, then by name
				const countDiff = (groupMembershipCounts[b._id] || 0) - (groupMembershipCounts[a._id] || 0);
				if (countDiff !== 0) return countDiff;
				return a.name.localeCompare(b.name);
			});
	}, [groups, groupMembershipCounts]);

	// Bulk role assignment
	const bulkUpdateRoleMutation = useMutation({
		mutationFn: async ({ userIds, roleId }: { userIds: string[]; roleId: string }) => {
			await Promise.all(userIds.map((userId) => usersApi.update(userId, { roleId })));
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			toast.success(`Role assigned to ${selectedUserIds.length} users`);
		},
		onError: () => {
			toast.error("Failed to assign role");
		},
	});

	// Bulk add to group
	const bulkAddToGroupMutation = useMutation({
		mutationFn: ({ groupId, userIds }: { groupId: string; userIds: string[] }) =>
			userGroupsApi.addMembers(groupId, userIds),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
			toast.success(`Added ${selectedUserIds.length} users to group`);
		},
		onError: () => {
			toast.error("Failed to add users to group");
		},
	});

	// Bulk remove from group
	const bulkRemoveFromGroupMutation = useMutation({
		mutationFn: async ({ groupId, userIds }: { groupId: string; userIds: string[] }) => {
			await Promise.all(userIds.map((userId) => userGroupsApi.removeMember(groupId, userId)));
		},
		onSuccess: (_, { groupId }) => {
			const group = groups.find((g) => g._id === groupId);
			const count = groupMembershipCounts[groupId] || 0;
			queryClient.invalidateQueries({ queryKey: ["users"] });
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
			toast.success(`Removed ${count} users from ${group?.name || "group"}`);
		},
		onError: () => {
			toast.error("Failed to remove users from group");
		},
	});

	// Bulk assign department
	const bulkAssignDepartmentMutation = useMutation({
		mutationFn: async ({ userIds, departmentId }: { userIds: string[]; departmentId: string }) => {
			await Promise.all(userIds.map((userId) => usersApi.update(userId, { departmentId })));
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			queryClient.invalidateQueries({ queryKey: ["user-departments"] });
			toast.success(`Department assigned to ${selectedUserIds.length} users`);
		},
		onError: () => {
			toast.error("Failed to assign department");
		},
	});

	// Bulk delete
	const bulkDeleteMutation = useMutation({
		mutationFn: async (userIds: string[]) => {
			await Promise.all(userIds.map((userId) => usersApi.delete(userId)));
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			toast.success(`Deleted ${selectedUserIds.length} users`);
			onClearSelection();
		},
		onError: () => {
			toast.error("Failed to delete users");
		},
	});

	// Bulk suspend
	const bulkSuspendMutation = useMutation({
		mutationFn: async (userIds: string[]) => {
			await Promise.all(userIds.map((userId) => usersApi.update(userId, { status: "suspended" })));
		},
		onSuccess: (_, userIds) => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			setShowSuspendConfirm(false);
			toast.success(`Suspended ${userIds.length} users`);
		},
		onError: () => {
			setShowSuspendConfirm(false);
			toast.error("Failed to suspend users");
		},
	});

	// Bulk unsuspend (reactivate)
	const bulkUnsuspendMutation = useMutation({
		mutationFn: async (userIds: string[]) => {
			await Promise.all(userIds.map((userId) => usersApi.update(userId, { status: "active" })));
		},
		onSuccess: (_, userIds) => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			toast.success(`Reactivated ${userIds.length} users`);
		},
		onError: () => {
			toast.error("Failed to reactivate users");
		},
	});

	// Bulk assign site
	const bulkAssignSiteMutation = useMutation({
		mutationFn: async ({ userIds, siteId }: { userIds: string[]; siteId: string }) => {
			await Promise.all(
				userIds.map((userId) => usersApi.update(userId, { assignedSiteId: siteId })),
			);
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			toast.success(`Site assigned to ${selectedUserIds.length} users`);
		},
		onError: () => {
			toast.error("Failed to assign site");
		},
	});

	// Bulk update schedule
	const bulkUpdateScheduleMutation = useMutation({
		mutationFn: async ({
			userIds,
			statusDefaults,
		}: { userIds: string[]; statusDefaults: StatusDefaults }) => {
			await Promise.all(userIds.map((id) => usersApi.update(id, { statusDefaults } as any)));
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			toast.success(`Work schedule updated for ${selectedUserIds.length} users`);
			setShowScheduleEditor(false);
			setBulkSchedule({});
		},
		onError: () => {
			toast.error("Failed to update work schedule");
		},
	});

	const handleAssignRole = (roleId: string) => {
		bulkUpdateRoleMutation.mutate({ userIds: selectedUserIds, roleId });
	};

	const handleAssignSite = (siteId: string) => {
		bulkAssignSiteMutation.mutate({ userIds: selectedUserIds, siteId });
	};

	const handleAddToGroup = (groupId: string) => {
		bulkAddToGroupMutation.mutate({ groupId, userIds: selectedUserIds });
	};

	const handleAssignDepartment = (departmentId: string) => {
		bulkAssignDepartmentMutation.mutate({
			userIds: selectedUserIds,
			departmentId,
		});
	};

	const handleRemoveFromGroup = (groupId: string) => {
		// Get the user IDs that are actually in this group (via User.groupIds)
		const usersInGroup = selectedUsers
			.filter((u) => u.groupIds?.includes(groupId))
			.map((u) => u._id);

		if (usersInGroup.length > 0) {
			bulkRemoveFromGroupMutation.mutate({ groupId, userIds: usersInGroup });
		}
	};

	const handleBulkDayClick = (day: string, newStatus: DailyStatusType | undefined) => {
		setBulkSchedule((prev) => ({ ...prev, [day]: newStatus }));
	};

	const handleApplySchedule = () => {
		bulkUpdateScheduleMutation.mutate({
			userIds: selectedUserIds,
			statusDefaults: bulkSchedule,
		});
	};

	const activeUsers = useMemo(
		() => selectedUsers.filter((u) => u.status === "active"),
		[selectedUsers],
	);
	const canSuspendAny = activeUsers.length > 0;
	const suspendedUsers = selectedUsers.filter((u) => u.status === "suspended");
	const canUnsuspendAny = suspendedUsers.length > 0;

	const handleSuspend = () => {
		if (activeUsers.length > 0) {
			setShowSuspendConfirm(true);
		}
	};

	const handleConfirmSuspend = () => {
		const userIds = activeUsers.map((u) => u._id);
		bulkSuspendMutation.mutate(userIds);
	};

	const handleUnsuspend = () => {
		const userIds = suspendedUsers.map((u) => u._id);
		if (userIds.length > 0) {
			bulkUnsuspendMutation.mutate(userIds);
		}
	};

	const handleConfirmDelete = () => {
		bulkDeleteMutation.mutate(selectedUserIds);
		setShowDeleteConfirm(false);
	};

	const isAllSelected = totalUsers > 0 && selectedUserIds.length === totalUsers;

	// Title icon
	const titleIcon = <Users className="w-4 h-4 text-muted-foreground" />;

	// Tab options
	const tabOptions = useMemo(
		() => [
			{ value: "details" as const, label: "Details" },
			{ value: "admin" as const, label: "Admin Actions" },
		],
		[],
	);

	return (
		<DetailPanel
			title={`${selectedUserIds.length} Users Selected`}
			titleIcon={titleIcon}
			onClose={onClearSelection}
		>
			{/* Selection info — above tabs, visible on both */}
			<div className="bg-muted/50 rounded-lg p-3 mb-3">
				<div className="flex items-center justify-between">
					<span className="text-sm text-muted-foreground">
						{selectedUserIds.length} of {totalUsers} users selected
					</span>
					{!isAllSelected && (
						<button
							type="button"
							onClick={onSelectAll}
							className="text-xs text-brand-pop hover:underline"
						>
							Select all {totalUsers}
						</button>
					)}
				</div>
			</div>

			{/* Tab Buttons */}
			<div className="px-0 pb-3">
				<TabButtons<BulkTab>
					options={tabOptions}
					activeTab={activeTab}
					onChange={setActiveTab}
					size="sm"
				/>
			</div>

			{/* Details Tab */}
			{activeTab === "details" && (
				<div className="space-y-6">
					{/* Assign Role */}
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Assign Role
						</h3>
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button
									variant="outline"
									className="w-full justify-between"
									disabled={bulkUpdateRoleMutation.isPending}
								>
									<span className="flex items-center gap-2">
										<Shield className="w-4 h-4" />
										Select a role...
									</span>
									<ChevronDown className="w-4 h-4" />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent
								align="start"
								className="w-[var(--radix-dropdown-menu-trigger-width)]"
							>
								{roles.map((role) => (
									<DropdownMenuItem key={role._id} onSelect={() => handleAssignRole(role._id)}>
										{role.name}
									</DropdownMenuItem>
								))}
								{roles.length === 0 && (
									<DropdownMenuItem disabled>No roles available</DropdownMenuItem>
								)}
							</DropdownMenuContent>
						</DropdownMenu>
					</div>

					{/* Assign Site */}
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Assign Site
						</h3>
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button
									variant="outline"
									className="w-full justify-between"
									disabled={bulkAssignSiteMutation.isPending}
								>
									<span className="flex items-center gap-2">
										<MapPin className="w-4 h-4" />
										Select a site...
									</span>
									<ChevronDown className="w-4 h-4" />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent
								align="start"
								className="w-[var(--radix-dropdown-menu-trigger-width)]"
							>
								{sites.map((site) => (
									<DropdownMenuItem key={site._id} onSelect={() => handleAssignSite(site._id)}>
										{site.name}
									</DropdownMenuItem>
								))}
								{sites.length === 0 && (
									<DropdownMenuItem disabled>No sites available</DropdownMenuItem>
								)}
							</DropdownMenuContent>
						</DropdownMenu>
					</div>

					{/* Add to Group — disable synced groups */}
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Add to Group
						</h3>
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button
									variant="outline"
									className="w-full justify-between"
									disabled={bulkAddToGroupMutation.isPending}
								>
									<span className="flex items-center gap-2">
										<Users className="w-4 h-4" />
										Select a group...
									</span>
									<ChevronDown className="w-4 h-4" />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent
								align="start"
								className="w-[var(--radix-dropdown-menu-trigger-width)]"
							>
								{groups.map((group) => {
									const isGroupSynced = !!group.source && group.source !== "manual";
									return (
										<DropdownMenuItem
											key={group._id}
											onSelect={() => {
												if (!isGroupSynced) {
													handleAddToGroup(group._id);
												}
											}}
											disabled={isGroupSynced}
											className={isGroupSynced ? "opacity-50 cursor-not-allowed" : ""}
										>
											<div
												className="w-2 h-2 rounded-full mr-2 shrink-0"
												style={{
													backgroundColor: group.color || "#6b7280",
												}}
											/>
											<span className="flex-1">{group.name}</span>
											{isGroupSynced && (
												<span className="text-xs text-muted-foreground ml-2">Synced</span>
											)}
										</DropdownMenuItem>
									);
								})}
								{groups.length === 0 && (
									<DropdownMenuItem disabled>No groups available</DropdownMenuItem>
								)}
							</DropdownMenuContent>
						</DropdownMenu>
					</div>

					{/* Assign Department — disable synced departments */}
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Assign Department
						</h3>
						<DropdownMenu>
							<DropdownMenuTrigger asChild>
								<Button
									variant="outline"
									className="w-full justify-between"
									disabled={bulkAssignDepartmentMutation.isPending}
								>
									<span className="flex items-center gap-2">
										<Building2 className="w-4 h-4" />
										Select a department...
									</span>
									<ChevronDown className="w-4 h-4" />
								</Button>
							</DropdownMenuTrigger>
							<DropdownMenuContent
								align="start"
								className="w-[var(--radix-dropdown-menu-trigger-width)]"
							>
								{departments.map((dept) => {
									const isDeptSynced = dept.syncSource !== "manual";
									return (
										<DropdownMenuItem
											key={dept._id}
											onSelect={() => {
												if (!isDeptSynced) {
													handleAssignDepartment(dept._id);
												}
											}}
											disabled={isDeptSynced}
											className={isDeptSynced ? "opacity-50 cursor-not-allowed" : ""}
										>
											<span className="flex-1">{dept.name}</span>
											{isDeptSynced && (
												<span className="text-xs text-muted-foreground ml-2">Synced</span>
											)}
										</DropdownMenuItem>
									);
								})}
								{departments.length === 0 && (
									<DropdownMenuItem disabled>No departments available</DropdownMenuItem>
								)}
							</DropdownMenuContent>
						</DropdownMenu>
					</div>

					{/* Remove from Groups */}
					{groupsWithSelectedUsers.length > 0 && (
						<div>
							<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
								Remove from Groups
							</h3>
							<div className="space-y-2">
								{groupsWithSelectedUsers.map((group) => {
									const count = groupMembershipCounts[group._id] || 0;
									const isGroupSynced = !!group.source && group.source !== "manual";
									return (
										<div
											key={group._id}
											className="flex items-center justify-between bg-muted/50 rounded-lg px-3 py-2"
										>
											<div className="flex items-center gap-2 min-w-0">
												<div
													className="w-2 h-2 rounded-full shrink-0"
													style={{ backgroundColor: group.color || "#6b7280" }}
												/>
												<span className="text-sm truncate">{group.name}</span>
												<span className="text-xs text-muted-foreground shrink-0">
													({count} user{count !== 1 ? "s" : ""})
												</span>
											</div>
											{isGroupSynced ? (
												<span className="text-xs text-blue-600 shrink-0">Synced</span>
											) : (
												<button
													type="button"
													onClick={() => handleRemoveFromGroup(group._id)}
													className="p-1 hover:bg-muted rounded transition-colors shrink-0"
													aria-label={`Remove ${count} users from ${group.name}`}
													disabled={bulkRemoveFromGroupMutation.isPending}
												>
													<X className="w-4 h-4 text-muted-foreground hover:text-red-500" />
												</button>
											)}
										</div>
									);
								})}
							</div>
						</div>
					)}

					{/* Set Work Schedule */}
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Work Schedule
						</h3>
						{showScheduleEditor ? (
							<div className="bg-muted/50 rounded-lg p-3 space-y-3">
								<p className="text-xs text-muted-foreground">
									Click days to set the schedule, then apply to all selected users.
								</p>
								<WorkingDaysBubbles
									statusDefaults={bulkSchedule}
									size="md"
									editable
									onChange={handleBulkDayClick}
								/>
								<div className="flex items-center gap-2">
									<Button
										size="sm"
										onClick={handleApplySchedule}
										disabled={bulkUpdateScheduleMutation.isPending}
									>
										{bulkUpdateScheduleMutation.isPending
											? "Applying..."
											: `Apply to ${selectedUserIds.length} users`}
									</Button>
									<Button
										size="sm"
										variant="outline"
										onClick={() => {
											setShowScheduleEditor(false);
											setBulkSchedule({});
										}}
									>
										Cancel
									</Button>
								</div>
							</div>
						) : (
							<Button
								variant="outline"
								className="w-full justify-start"
								onClick={() => setShowScheduleEditor(true)}
							>
								<Calendar className="w-4 h-4 mr-2" />
								Set Work Schedule
							</Button>
						)}
					</div>

					{/* Clear Selection */}
					<Button variant="outline" className="w-full" onClick={onClearSelection}>
						Clear Selection
					</Button>
				</div>
			)}

			{/* Admin Actions Tab */}
			{activeTab === "admin" && (
				<div className="space-y-6">
					{/* Suspend / Reactivate */}
					{(canSuspendAny || canUnsuspendAny) && (
						<div className="space-y-2">
							<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
								Account Status
							</h3>
							{canSuspendAny && (
								<Button
									variant="outline"
									className="w-full text-orange-600 border-orange-300 hover:bg-orange-50"
									onClick={handleSuspend}
									disabled={bulkSuspendMutation.isPending}
								>
									<Ban className="w-4 h-4 mr-2" />
									Suspend {activeUsers.length} User
									{activeUsers.length !== 1 ? "s" : ""}
								</Button>
							)}
							{canUnsuspendAny && (
								<Button
									variant="outline"
									className="w-full"
									onClick={handleUnsuspend}
									disabled={bulkUnsuspendMutation.isPending}
								>
									<UserCheck className="w-4 h-4 mr-2" />
									{bulkUnsuspendMutation.isPending
										? "Reactivating..."
										: `Reactivate ${suspendedUsers.length} User${suspendedUsers.length !== 1 ? "s" : ""}`}
								</Button>
							)}
						</div>
					)}

					{/* Danger Zone */}
					<div className="pt-4 border-t border-border">
						<h3 className="text-xs font-semibold text-red-600 uppercase tracking-wider mb-2">
							Danger Zone
						</h3>
						<Button
							variant="danger-outline"
							className="w-full"
							onClick={() => setShowDeleteConfirm(true)}
							disabled={bulkDeleteMutation.isPending}
						>
							<Trash2 className="w-4 h-4 mr-2" />
							Delete {selectedUsers.length} User
							{selectedUsers.length !== 1 ? "s" : ""}
						</Button>
					</div>

					{/* Clear Selection */}
					<Button variant="outline" className="w-full" onClick={onClearSelection}>
						Clear Selection
					</Button>
				</div>
			)}

			{/* Delete Confirmation Modal */}
			<ConfirmModal
				isOpen={showDeleteConfirm}
				onClose={() => setShowDeleteConfirm(false)}
				onConfirm={handleConfirmDelete}
				title="Delete Users"
				message={`Are you sure you want to delete ${selectedUsers.length} users? This action cannot be undone.`}
				confirmLabel="Delete All"
				variant="danger"
				isLoading={bulkDeleteMutation.isPending}
			/>

			{/* Suspend Confirmation Modal */}
			<ConfirmModal
				isOpen={showSuspendConfirm}
				onClose={() => setShowSuspendConfirm(false)}
				onConfirm={handleConfirmSuspend}
				title="Suspend Users"
				message={`Are you sure you want to suspend ${activeUsers.length} users? They will lose access to the app.`}
				confirmLabel="Suspend All"
				variant="warning"
				isLoading={bulkSuspendMutation.isPending}
			/>
		</DetailPanel>
	);
}
