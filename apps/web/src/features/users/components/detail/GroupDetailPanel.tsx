import { Button, DetailPanel, Input, Spinner, SyncBanner } from "@/components";
import { userGroupsApi, usersApi } from "@/lib/api";
import type { UserGroup } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Users } from "lucide-react";
import { useState } from "react";
import { UserAvatar } from "../shared/UserAvatar";

interface GroupDetailPanelProps {
	groupId: string;
	onClose: () => void;
}

export function GroupDetailPanel({ groupId, onClose }: GroupDetailPanelProps) {
	const queryClient = useQueryClient();
	const [isEditing, setIsEditing] = useState(false);
	const [editedName, setEditedName] = useState("");
	const [editedDescription, setEditedDescription] = useState("");
	const [editedColor, setEditedColor] = useState("#7AAD85");

	// Fetch group details
	const { data: group, isLoading } = useQuery({
		queryKey: ["user-group", groupId],
		queryFn: () => userGroupsApi.getById(groupId),
	});

	// Fetch all users
	const { data: users = [] } = useQuery({
		queryKey: ["users"],
		queryFn: usersApi.list,
	});

	// Update group mutation
	const updateGroupMutation = useMutation({
		mutationFn: (data: Partial<UserGroup>) => userGroupsApi.update(groupId, data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
			queryClient.invalidateQueries({ queryKey: ["user-group", groupId] });
			setIsEditing(false);
		},
	});

	// Remove member mutation
	const removeMemberMutation = useMutation({
		mutationFn: (userId: string) => userGroupsApi.removeMember(groupId, userId),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
			queryClient.invalidateQueries({ queryKey: ["user-group", groupId] });
		},
	});

	// Delete group mutation
	const deleteGroupMutation = useMutation({
		mutationFn: () => userGroupsApi.delete(groupId),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
			queryClient.invalidateQueries({ queryKey: ["users"] });
			onClose();
		},
	});

	const handleStartEdit = () => {
		setEditedName(group?.name || "");
		setEditedDescription(group?.description || "");
		setEditedColor(group?.color || "#7AAD85");
		setIsEditing(true);
	};

	const handleSave = () => {
		if (editedName.trim()) {
			updateGroupMutation.mutate({
				name: editedName.trim(),
				description: editedDescription.trim() || undefined,
				color: editedColor,
			});
		}
	};

	const handleRemoveMember = (userId: string) => {
		removeMemberMutation.mutate(userId);
	};

	const handleDelete = () => {
		if (confirm(`Are you sure you want to delete the "${group?.name}" group?`)) {
			deleteGroupMutation.mutate();
		}
	};

	// Determine if this group is managed by directory sync
	const isSynced = !!group?.source && group.source !== "manual";

	// Get group members (User.groupIds is the single source of truth)
	const groupMembers = users.filter((u) => u.groupIds?.includes(groupId));

	// Title icon
	const titleIcon = <Users className="w-4 h-4 text-muted-foreground" />;

	if (isLoading) {
		return (
			<DetailPanel title="Group Details" titleIcon={titleIcon} onClose={onClose}>
				<div className="flex items-center justify-center py-8">
					<Spinner />
				</div>
			</DetailPanel>
		);
	}

	if (!group) {
		return (
			<DetailPanel title="Group Details" titleIcon={titleIcon} onClose={onClose}>
				<div className="flex items-center justify-center py-8 text-muted-foreground">
					Group not found
				</div>
			</DetailPanel>
		);
	}

	return (
		<DetailPanel title="Group Details" titleIcon={titleIcon} onClose={onClose}>
			<div className="space-y-6">
				{/* Directory Managed Banner */}
				{isSynced && (
					<SyncBanner
						title="Directory Managed"
						message={
							group.source === "google-group"
								? "Group synced from Google Workspace"
								: group.source === "entra-group"
									? "Group synced from Entra ID"
									: group.source === "okta-group"
										? "Group synced from Okta"
										: "Group synced from directory provider"
						}
					/>
				)}

				{/* Group Name & Description */}
				<div>
					{isEditing ? (
						<div className="space-y-3">
							<div>
								<label
									htmlFor="group-name"
									className="block text-sm font-medium text-foreground mb-1"
								>
									Name
								</label>
								<Input
									id="group-name"
									value={editedName}
									onChange={(e) => setEditedName(e.target.value)}
									autoFocus
								/>
							</div>
							<div>
								<label
									htmlFor="group-description"
									className="block text-sm font-medium text-foreground mb-1"
								>
									Description
								</label>
								<textarea
									id="group-description"
									value={editedDescription}
									onChange={(e) => setEditedDescription(e.target.value)}
									rows={3}
									className={cn(
										"w-full px-3 py-2 rounded-lg border border-border bg-background",
										"focus:outline-none focus:ring-2 focus:ring-brand-pop/30",
										"transition-colors resize-none",
									)}
								/>
							</div>
							<div>
								<label
									htmlFor="group-color"
									className="block text-sm font-medium text-foreground mb-1"
								>
									Color
								</label>
								<div className="flex items-center gap-2">
									<input
										id="group-color"
										type="color"
										value={editedColor}
										onChange={(e) => setEditedColor(e.target.value)}
										className="w-10 h-10 rounded-lg border border-border cursor-pointer"
									/>
									<span className="text-sm text-muted-foreground">{editedColor}</span>
								</div>
							</div>
							<div className="flex gap-2">
								<Button size="sm" onClick={handleSave} disabled={updateGroupMutation.isPending}>
									Save
								</Button>
								<Button size="sm" variant="outline" onClick={() => setIsEditing(false)}>
									Cancel
								</Button>
							</div>
						</div>
					) : (
						<>
							<div className="flex items-center justify-between">
								<div className="flex items-center gap-2">
									{group.color && (
										<span
											className="w-4 h-4 rounded-full flex-shrink-0"
											style={{ backgroundColor: group.color }}
										/>
									)}
									<h3 className="text-xl font-semibold text-foreground">{group.name}</h3>
								</div>
								{!isSynced && (
									<button
										type="button"
										onClick={handleStartEdit}
										className="p-1 hover:bg-muted rounded transition-colors"
										aria-label="Edit group"
									>
										<svg
											className="w-4 h-4 text-muted-foreground"
											fill="none"
											viewBox="0 0 24 24"
											stroke="currentColor"
											aria-hidden="true"
										>
											<path
												strokeLinecap="round"
												strokeLinejoin="round"
												strokeWidth={2}
												d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
											/>
										</svg>
									</button>
								)}
							</div>
							{group.description && (
								<p className="text-sm text-muted-foreground mt-1">{group.description}</p>
							)}
						</>
					)}
				</div>

				{/* Members */}
				<div>
					<h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
						Members ({groupMembers.length})
					</h4>
					{groupMembers.length === 0 ? (
						<p className="text-sm text-muted-foreground">No members yet</p>
					) : (
						<div className="space-y-2">
							{groupMembers.map((user) => (
								<div
									key={user._id}
									className="flex items-center justify-between bg-muted/50 rounded-lg px-3 py-2"
								>
									<div className="flex items-center gap-3">
										<UserAvatar name={user.name || ""} email={user.email || ""} size="sm" />
										<div>
											<p className="text-sm font-medium text-foreground">{user.name}</p>
											<p className="text-xs text-muted-foreground">{user.email}</p>
										</div>
									</div>
									{!isSynced && (
										<button
											type="button"
											onClick={() => handleRemoveMember(user._id)}
											className="p-1 hover:bg-muted rounded transition-colors"
											aria-label={`Remove ${user.name}`}
											disabled={removeMemberMutation.isPending}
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

				{/* Group Info */}
				<div>
					<h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
						Group Info
					</h4>
					<div className="space-y-2 text-sm">
						<div className="flex justify-between">
							<span className="text-muted-foreground">Source</span>
							<span>
								{group.source === "google-group"
									? "Google Directory Sync"
									: group.source === "entra-group"
										? "Entra ID Sync"
										: group.source === "okta-group"
											? "Okta Sync"
											: "Manual"}
							</span>
						</div>
						{group.email && (
							<div className="flex justify-between">
								<span className="text-muted-foreground">Email</span>
								<span className="truncate ml-2">{group.email}</span>
							</div>
						)}
						{group.createdAt && (
							<div className="flex justify-between">
								<span className="text-muted-foreground">Created</span>
								<span>{new Date(group.createdAt).toLocaleDateString()}</span>
							</div>
						)}
					</div>
				</div>

				{/* Footer Actions */}
				<div className="pt-4 border-t border-border">
					{isSynced ? (
						<SyncBanner
							variant="subtle"
							message="This group is managed by your directory provider. To delete it, remove it from your directory and re-sync."
						/>
					) : (
						<Button
							variant="danger-outline"
							className="w-full"
							onClick={handleDelete}
							disabled={deleteGroupMutation.isPending}
						>
							{deleteGroupMutation.isPending ? "Deleting..." : "Delete Group"}
						</Button>
					)}
				</div>
			</div>
		</DetailPanel>
	);
}

// Create Group Panel
interface CreateGroupPanelProps {
	onClose: () => void;
	onSuccess?: () => void;
}

export function CreateGroupPanel({ onClose, onSuccess }: CreateGroupPanelProps) {
	const queryClient = useQueryClient();
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");
	const [color, setColor] = useState("");
	const [useCustomColor, setUseCustomColor] = useState(false);

	const createGroupMutation = useMutation({
		mutationFn: (data: {
			name: string;
			description?: string;
			color?: string;
		}) => userGroupsApi.create(data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
			onSuccess?.();
			onClose();
		},
	});

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (name.trim()) {
			createGroupMutation.mutate({
				name: name.trim(),
				description: description.trim() || undefined,
				color: useCustomColor && color ? color : undefined,
			});
		}
	};

	// Title icon
	const titleIcon = <Users className="w-4 h-4 text-muted-foreground" />;

	return (
		<DetailPanel title="Create Group" titleIcon={titleIcon} onClose={onClose}>
			<form onSubmit={handleSubmit} className="space-y-6">
				{/* Name */}
				<div>
					<label htmlFor="group-name" className="block text-sm font-medium text-foreground mb-1">
						Group Name
					</label>
					<Input
						id="group-name"
						value={name}
						onChange={(e) => setName(e.target.value)}
						placeholder="e.g., Engineering Team"
						required
					/>
				</div>

				{/* Description */}
				<div>
					<label
						htmlFor="group-description"
						className="block text-sm font-medium text-foreground mb-1"
					>
						Description (optional)
					</label>
					<textarea
						id="group-description"
						value={description}
						onChange={(e) => setDescription(e.target.value)}
						placeholder="Describe what this group is for..."
						rows={3}
						className={cn(
							"w-full px-3 py-2 rounded-lg border border-border bg-background",
							"focus:outline-none focus:ring-2 focus:ring-brand-pop/30",
							"transition-colors resize-none",
						)}
					/>
				</div>

				{/* Color */}
				<div>
					<div className="flex items-center justify-between mb-2">
						<label
							htmlFor="create-group-color"
							className="block text-sm font-medium text-foreground"
						>
							Color
						</label>
						<label className="flex items-center gap-2 cursor-pointer">
							<input
								type="checkbox"
								checked={useCustomColor}
								onChange={(e) => {
									setUseCustomColor(e.target.checked);
									if (e.target.checked && !color) {
										setColor("#7AAD85");
									}
								}}
								className="w-4 h-4 rounded border-border"
							/>
							<span className="text-xs text-muted-foreground">Custom</span>
						</label>
					</div>
					{useCustomColor ? (
						<div className="flex items-center gap-2">
							<input
								id="create-group-color"
								type="color"
								value={color}
								onChange={(e) => setColor(e.target.value)}
								className="w-10 h-10 rounded-lg border border-border cursor-pointer"
							/>
							<span className="text-sm text-muted-foreground">{color}</span>
						</div>
					) : (
						<p className="text-sm text-muted-foreground">A color will be automatically assigned</p>
					)}
				</div>

				{/* Submit */}
				<div className="pt-4">
					<Button
						type="submit"
						className="w-full"
						disabled={!name.trim() || createGroupMutation.isPending}
					>
						{createGroupMutation.isPending ? "Creating..." : "Create Group"}
					</Button>
				</div>
			</form>
		</DetailPanel>
	);
}
