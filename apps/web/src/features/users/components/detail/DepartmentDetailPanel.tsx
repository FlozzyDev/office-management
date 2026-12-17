import { Button, DetailPanel, Input, Spinner, SyncBanner } from "@/components";
import { userDepartmentsApi, usersApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Building2 } from "lucide-react";
import { useState } from "react";
import { UserAvatar } from "../shared/UserAvatar";

interface DepartmentDetailPanelProps {
	departmentId: string;
	onClose: () => void;
}

export function DepartmentDetailPanel({ departmentId, onClose }: DepartmentDetailPanelProps) {
	const queryClient = useQueryClient();
	const [isEditing, setIsEditing] = useState(false);
	const [editedName, setEditedName] = useState("");
	const [editedDescription, setEditedDescription] = useState("");

	// Fetch department details
	const { data: department, isLoading } = useQuery({
		queryKey: ["user-department", departmentId],
		queryFn: () => userDepartmentsApi.getById(departmentId),
	});

	// Fetch all users
	const { data: users = [] } = useQuery({
		queryKey: ["users"],
		queryFn: usersApi.list,
	});

	// Update department mutation
	const updateDeptMutation = useMutation({
		mutationFn: (data: { name?: string; description?: string }) =>
			userDepartmentsApi.update(departmentId, data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["user-departments"] });
			queryClient.invalidateQueries({
				queryKey: ["user-department", departmentId],
			});
			setIsEditing(false);
		},
	});

	// Delete department mutation
	const deleteDeptMutation = useMutation({
		mutationFn: () => userDepartmentsApi.delete(departmentId),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["user-departments"] });
			queryClient.invalidateQueries({ queryKey: ["users"] });
			onClose();
		},
	});

	// Determine if this department is managed by directory sync
	const isSynced = !!department?.syncSource && department.syncSource !== "manual";

	// Get department members
	const departmentMembers = users.filter((u) => u.departmentId === departmentId);

	const handleStartEdit = () => {
		setEditedName(department?.name || "");
		setEditedDescription(department?.description || "");
		setIsEditing(true);
	};

	const handleSave = () => {
		if (editedName.trim()) {
			updateDeptMutation.mutate({
				name: editedName.trim(),
				description: editedDescription.trim() || undefined,
			});
		}
	};

	const handleDelete = () => {
		if (confirm(`Are you sure you want to delete the "${department?.name}" department?`)) {
			deleteDeptMutation.mutate();
		}
	};

	// Title icon
	const titleIcon = <Building2 className="w-4 h-4 text-muted-foreground" />;

	if (isLoading) {
		return (
			<DetailPanel title="Department Details" titleIcon={titleIcon} onClose={onClose}>
				<div className="flex items-center justify-center py-8">
					<Spinner />
				</div>
			</DetailPanel>
		);
	}

	if (!department) {
		return (
			<DetailPanel title="Department Details" titleIcon={titleIcon} onClose={onClose}>
				<div className="flex items-center justify-center py-8 text-muted-foreground">
					Department not found
				</div>
			</DetailPanel>
		);
	}

	return (
		<DetailPanel title="Department Details" titleIcon={titleIcon} onClose={onClose}>
			<div className="space-y-6">
				{/* Directory Managed Banner */}
				{isSynced && (
					<SyncBanner title="Directory Managed" message="Department synced from Google Workspace" />
				)}

				{/* Department Name & Description */}
				<div>
					{isEditing ? (
						<div className="space-y-3">
							<div>
								<label
									htmlFor="dept-name"
									className="block text-sm font-medium text-foreground mb-1"
								>
									Name
								</label>
								<Input
									id="dept-name"
									value={editedName}
									onChange={(e) => setEditedName(e.target.value)}
									autoFocus
								/>
							</div>
							<div>
								<label
									htmlFor="dept-description"
									className="block text-sm font-medium text-foreground mb-1"
								>
									Description
								</label>
								<textarea
									id="dept-description"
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
							<div className="flex gap-2">
								<Button size="sm" onClick={handleSave} disabled={updateDeptMutation.isPending}>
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
								<h3 className="text-xl font-semibold text-foreground">{department.name}</h3>
								{!isSynced && (
									<button
										type="button"
										onClick={handleStartEdit}
										className="p-1 hover:bg-muted rounded transition-colors"
										aria-label="Edit department"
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
							{department.description && (
								<p className="text-sm text-muted-foreground mt-1">{department.description}</p>
							)}
						</>
					)}
				</div>

				{/* Department Info */}
				<div>
					<h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
						Department Info
					</h4>
					<div className="space-y-2 text-sm">
						{department.path && department.depth > 0 && (
							<div className="flex justify-between">
								<span className="text-muted-foreground">Path</span>
								<span className="truncate ml-2">{department.path}</span>
							</div>
						)}
						<div className="flex justify-between">
							<span className="text-muted-foreground">Source</span>
							<span
								className={`inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium ${
									isSynced
										? "bg-blue-100 text-blue-700"
										: "bg-badge-neutral text-badge-neutral-foreground"
								}`}
							>
								{isSynced ? "Google Sync" : "Manual"}
							</span>
						</div>
						{department.createdAt && (
							<div className="flex justify-between">
								<span className="text-muted-foreground">Created</span>
								<span>{new Date(department.createdAt).toLocaleDateString()}</span>
							</div>
						)}
					</div>
				</div>

				{/* Members */}
				<div>
					<h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
						Members ({departmentMembers.length})
					</h4>
					{departmentMembers.length === 0 ? (
						<p className="text-sm text-muted-foreground">No members yet</p>
					) : (
						<div className="space-y-2">
							{departmentMembers.map((user) => (
								<div key={user._id} className="flex items-center bg-muted/50 rounded-lg px-3 py-2">
									<div className="flex items-center gap-3">
										<UserAvatar name={user.name || ""} email={user.email || ""} size="sm" />
										<div>
											<p className="text-sm font-medium text-foreground">{user.name}</p>
											<p className="text-xs text-muted-foreground">{user.email}</p>
										</div>
									</div>
								</div>
							))}
						</div>
					)}
				</div>

				{/* Footer Actions */}
				<div className="pt-4 border-t border-border">
					{isSynced ? (
						<SyncBanner
							variant="subtle"
							message="This department is managed by your directory provider. To delete it, remove it from your directory and re-sync."
						/>
					) : (
						<Button
							variant="danger-outline"
							className="w-full"
							onClick={handleDelete}
							disabled={deleteDeptMutation.isPending}
						>
							{deleteDeptMutation.isPending ? "Deleting..." : "Delete Department"}
						</Button>
					)}
				</div>
			</div>
		</DetailPanel>
	);
}
