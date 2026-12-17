import {
	Button,
	ConfirmModal,
	DetailPanel,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
	Spinner,
	TabButtons,
} from "@/components";
import { cn } from "@/lib/utils";
import { ChevronDown, User } from "lucide-react";
import { useUserDetail } from "../../hooks/useUserDetail";
import { GroupTag } from "../shared/GroupTag";
import { WorkingDaysBubbles } from "../shared/WorkingDaysBubbles";
import { UserAdminTab } from "./UserAdminTab";
import { UserProfileSection } from "./UserProfileSection";

interface UserDetailPanelProps {
	userId: string;
	onClose: () => void;
}

type DetailTab = "details" | "admin";

export function UserDetailPanel({ userId, onClose }: UserDetailPanelProps) {
	const d = useUserDetail(userId, onClose);

	const titleIcon = <User className="w-4 h-4 text-muted-foreground" />;

	if (d.isLoading) {
		return (
			<DetailPanel title="User Details" titleIcon={titleIcon} onClose={onClose}>
				<div className="flex items-center justify-center py-8">
					<Spinner />
				</div>
			</DetailPanel>
		);
	}

	if (!d.user) {
		return (
			<DetailPanel title="User Details" titleIcon={titleIcon} onClose={onClose}>
				<div className="flex items-center justify-center py-8 text-muted-foreground">
					User not found
				</div>
			</DetailPanel>
		);
	}

	return (
		<DetailPanel title="User Details" titleIcon={titleIcon} onClose={onClose}>
			{/* Tab Buttons - only show Admin tab if user can manage */}
			<div className="px-4 py-2 border-b border-border">
				<TabButtons<DetailTab>
					options={[
						{ value: "details" as const, label: "Details" },
						...(d.canManageUsers ? [{ value: "admin" as const, label: "Admin Actions" }] : []),
					]}
					activeTab={d.activeTab}
					onChange={d.setActiveTab}
					size="sm"
				/>
			</div>

			{/* Details Tab Content */}
			{d.activeTab === "details" && (
				<div className="space-y-6 pt-4">
					<UserProfileSection
						user={d.user}
						userId={userId}
						readOnly={!d.canManageUsers}
						isEditing={d.isEditing}
						editedName={d.editedName}
						onEditedNameChange={d.setEditedName}
						onStartEdit={d.handleStartEdit}
						onSaveName={d.handleSaveName}
						onCancelEdit={() => d.setIsEditing(false)}
						isEditingTitle={d.isEditingTitle}
						editedTitle={d.editedTitle}
						onEditedTitleChange={d.setEditedTitle}
						onStartEditTitle={d.handleStartEditTitle}
						onSaveTitle={d.handleSaveTitle}
						onCancelEditTitle={() => d.setIsEditingTitle(false)}
						isUpdating={d.updateUserMutation.isPending}
					/>

					{/* Role Section */}
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Role
						</h3>
						{d.canManageUsers ? (
							<DropdownMenu>
								<DropdownMenuTrigger asChild disabled={d.updateUserMutation.isPending}>
									<button
										type="button"
										className={cn(
											"flex items-center justify-between w-full px-3 py-2 rounded-lg border border-border bg-background",
											"hover:bg-muted focus:outline-none focus:ring-2 focus:ring-brand-pop/30",
											"text-sm cursor-pointer transition-colors",
											d.updateUserMutation.isPending && "opacity-50 cursor-not-allowed",
										)}
									>
										<span
											className={d.effectiveRoleId ? "text-foreground" : "text-muted-foreground"}
										>
											{d.effectiveRoleId
												? d.roles.find((r) => r._id === d.effectiveRoleId)?.name || "Select role"
												: "Select role"}
										</span>
										<ChevronDown className="h-4 w-4 opacity-50" />
									</button>
								</DropdownMenuTrigger>
								<DropdownMenuContent
									align="start"
									className="w-[var(--radix-dropdown-menu-trigger-width)]"
								>
									<DropdownMenuRadioGroup
										value={d.effectiveRoleId}
										onValueChange={(value) => d.handleRoleChange(value)}
									>
										{d.sortedRoles.map((role) => (
											<DropdownMenuRadioItem key={role._id} value={role._id}>
												{role.name}
											</DropdownMenuRadioItem>
										))}
									</DropdownMenuRadioGroup>
								</DropdownMenuContent>
							</DropdownMenu>
						) : (
							<p className="text-sm text-foreground">
								{d.roles.find((r) => r._id === d.effectiveRoleId)?.name || "No role"}
							</p>
						)}
					</div>

					{/* Assigned Site Section */}
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Assigned Site
						</h3>
						{d.canManageUsers ? (
							<DropdownMenu>
								<DropdownMenuTrigger asChild disabled={d.updateUserMutation.isPending}>
									<button
										type="button"
										className={cn(
											"flex items-center justify-between w-full px-3 py-2 rounded-lg border border-border bg-background",
											"hover:bg-muted focus:outline-none focus:ring-2 focus:ring-brand-pop/30",
											"text-sm cursor-pointer transition-colors",
											d.updateUserMutation.isPending && "opacity-50 cursor-not-allowed",
										)}
									>
										<span className={d.assignedSite ? "text-foreground" : "text-muted-foreground"}>
											{d.assignedSite?.name || "Select a site"}
										</span>
										<ChevronDown className="h-4 w-4 opacity-50" />
									</button>
								</DropdownMenuTrigger>
								<DropdownMenuContent
									align="start"
									className="w-[var(--radix-dropdown-menu-trigger-width)]"
								>
									<DropdownMenuRadioGroup
										value={d.user.assignedSiteId || ""}
										onValueChange={d.handleSiteChange}
									>
										{d.sites.map((site) => (
											<DropdownMenuRadioItem key={site._id} value={site._id}>
												{site.name}
											</DropdownMenuRadioItem>
										))}
									</DropdownMenuRadioGroup>
								</DropdownMenuContent>
							</DropdownMenu>
						) : (
							<p className="text-sm text-foreground">
								{d.assignedSite?.name || "No site assigned"}
							</p>
						)}
					</div>

					{/* Department Section */}
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Department
						</h3>
						{!d.canManageUsers ? (
							<p className="text-sm text-foreground">{d.userDepartment?.name || "No department"}</p>
						) : (
							<DropdownMenu>
								<DropdownMenuTrigger asChild disabled={d.updateUserMutation.isPending}>
									<button
										type="button"
										className={cn(
											"flex items-center justify-between w-full px-3 py-2 rounded-lg border border-border bg-background",
											"hover:bg-muted focus:outline-none focus:ring-2 focus:ring-brand-pop/30",
											"text-sm cursor-pointer transition-colors",
											d.updateUserMutation.isPending && "opacity-50 cursor-not-allowed",
										)}
									>
										<span
											className={d.userDepartment ? "text-foreground" : "text-muted-foreground"}
										>
											{d.userDepartment?.name || "No department assigned"}
										</span>
										<ChevronDown className="h-4 w-4 opacity-50" />
									</button>
								</DropdownMenuTrigger>
								<DropdownMenuContent
									align="start"
									className="w-[var(--radix-dropdown-menu-trigger-width)]"
								>
									<DropdownMenuRadioGroup
										value={d.user.departmentId || "none"}
										onValueChange={d.handleDepartmentChange}
									>
										<DropdownMenuRadioItem value="none">No department</DropdownMenuRadioItem>
										{d.sortedDepartments.map((dept) => (
											<DropdownMenuRadioItem key={dept._id} value={dept._id}>
												{dept.name}
											</DropdownMenuRadioItem>
										))}
									</DropdownMenuRadioGroup>
								</DropdownMenuContent>
							</DropdownMenu>
						)}
					</div>

					{/* Primary Group Section */}
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Primary Group
						</h3>
						<p className="text-xs text-muted-foreground mb-2">
							Determines which group-based workplace policy applies to this user.
						</p>
						{d.canManageUsers ? (
							<DropdownMenu>
								<DropdownMenuTrigger asChild disabled={d.updateUserMutation.isPending}>
									<button
										type="button"
										className={cn(
											"flex items-center justify-between w-full px-3 py-2 rounded-lg border border-border bg-background",
											"hover:bg-muted focus:outline-none focus:ring-2 focus:ring-brand-pop/30",
											"text-sm cursor-pointer transition-colors",
											d.updateUserMutation.isPending && "opacity-50 cursor-not-allowed",
										)}
									>
										<span className={d.primaryGroup ? "text-foreground" : "text-muted-foreground"}>
											{d.primaryGroup?.name || "No primary group"}
										</span>
										<ChevronDown className="h-4 w-4 opacity-50" />
									</button>
								</DropdownMenuTrigger>
								<DropdownMenuContent
									align="start"
									className="w-[var(--radix-dropdown-menu-trigger-width)]"
								>
									<DropdownMenuRadioGroup
										value={d.user.primaryGroupId || "none"}
										onValueChange={d.handlePrimaryGroupChange}
									>
										<DropdownMenuRadioItem value="none">No primary group</DropdownMenuRadioItem>
										{d.sortedGroups.map((group) => (
											<DropdownMenuRadioItem key={group._id} value={group._id}>
												{group.name}
											</DropdownMenuRadioItem>
										))}
									</DropdownMenuRadioGroup>
								</DropdownMenuContent>
							</DropdownMenu>
						) : (
							<p className="text-sm text-foreground">
								{d.primaryGroup?.name || "No primary group"}
							</p>
						)}
					</div>

					{/* Groups Section */}
					<div>
						<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
							Groups ({d.userGroups.length})
						</h3>
						{d.userGroups.length === 0 ? (
							<p className="text-sm text-muted-foreground">Not a member of any groups</p>
						) : (
							<div className="space-y-2">
								{d.userGroups.map((group) => (
									<div
										key={group._id}
										className="flex items-center justify-between bg-muted/50 rounded-lg px-3 py-2"
									>
										<div className="flex items-center gap-2">
											<GroupTag group={group.name} />
										</div>
										{d.canManageUsers && (
											<button
												type="button"
												onClick={() => d.handleRemoveFromGroup(group._id)}
												className="p-1 hover:bg-muted rounded transition-colors"
												aria-label={`Remove from ${group.name}`}
												disabled={d.removeFromGroupMutation.isPending}
											>
												<svg
													className="w-4 h-4 text-muted-foreground hover:text-red-500"
													fill="none"
													viewBox="0 0 24 24"
													stroke="currentColor"
													aria-hidden="true"
												>
													<path
														strokeLinecap="round"
														strokeLinejoin="round"
														strokeWidth={2}
														d="M6 18L18 6M6 6l12 12"
													/>
												</svg>
											</button>
										)}
									</div>
								))}
							</div>
						)}
					</div>

					{/* Work Schedule Section */}
					<div>
						<div className="flex items-center justify-between mb-2">
							<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
								Work Schedule
							</h3>
							{d.hasScheduleChanges && d.canManageUsers && (
								<Button
									size="sm"
									onClick={d.handleSaveSchedule}
									disabled={d.updateUserMutation.isPending}
								>
									{d.updateUserMutation.isPending ? "Saving..." : "Save"}
								</Button>
							)}
						</div>
						<div className="bg-muted/50 rounded-lg px-3 py-2.5">
							<WorkingDaysBubbles
								statusDefaults={d.localSchedule ?? d.user.statusDefaults}
								size="md"
								editable={d.canManageUsers}
								onChange={d.handleDayClick}
								closedDays={d.closedDays}
							/>
						</div>
						{d.closedDays.length > 0 && (
							<p className="text-xs text-muted-foreground mt-1">
								Strikethrough days are closed at the assigned site.
							</p>
						)}
					</div>
				</div>
			)}

			{/* Admin Actions Tab Content */}
			{d.activeTab === "admin" && d.canManageUsers && (
				<UserAdminTab
					user={d.user}
					canSuspend={d.canSuspend}
					canUnsuspend={d.canUnsuspend}
					onSuspend={() => d.setShowSuspendConfirm(true)}
					onUnsuspend={() => d.unsuspendMutation.mutate()}
					onDelete={d.handleDelete}
					isSuspending={d.suspendMutation.isPending}
					isUnsuspending={d.unsuspendMutation.isPending}
					isDeleting={d.deleteUserMutation.isPending}
				/>
			)}

			{/* Delete Confirmation Modal */}
			<ConfirmModal
				isOpen={d.showDeleteConfirm}
				onClose={() => d.setShowDeleteConfirm(false)}
				onConfirm={d.handleConfirmDelete}
				title="Delete User"
				message={`Are you sure you want to delete ${d.user?.name || "this user"}? This action cannot be undone.`}
				confirmLabel="Delete"
				variant="danger"
				isLoading={d.deleteUserMutation.isPending}
			/>

			{/* Suspend Confirmation Modal */}
			<ConfirmModal
				isOpen={d.showSuspendConfirm}
				onClose={() => d.setShowSuspendConfirm(false)}
				onConfirm={() => d.suspendMutation.mutate()}
				title="Suspend User"
				message={`Are you sure you want to suspend ${d.user?.name || "this user"}? They will lose access to the app.`}
				confirmLabel="Suspend"
				variant="warning"
				isLoading={d.suspendMutation.isPending}
			/>
		</DetailPanel>
	);
}
