import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
} from "@/components";
import { useRoles } from "@/hooks/useRoles";
import { useUserGroups } from "@/hooks/useUserGroups";
import { userGroupsApi, usersApi } from "@/lib/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Shield, Trash2, Users, X } from "lucide-react";
import { toast } from "sonner";

interface BulkActionsToolbarProps {
	selectedUserIds: string[];
	onClear: () => void;
	onSelectAll?: () => void;
	totalUsers?: number;
}

export function BulkActionsToolbar({
	selectedUserIds,
	onClear,
	onSelectAll,
	totalUsers = 0,
}: BulkActionsToolbarProps) {
	const queryClient = useQueryClient();

	// Fetch roles for dropdown
	const { roles } = useRoles();

	// Fetch groups for dropdown
	const { userGroups: groups } = useUserGroups();

	// Bulk role assignment
	const bulkUpdateRoleMutation = useMutation({
		mutationFn: async ({ userIds, roleId }: { userIds: string[]; roleId: string }) => {
			await Promise.all(userIds.map((userId) => usersApi.update(userId, { roleId })));
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["users"] });
			toast.success(`Role assigned to ${selectedUserIds.length} users`);
			onClear();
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
			onClear();
		},
		onError: () => {
			toast.error("Failed to add users to group");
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
			onClear();
		},
		onError: () => {
			toast.error("Failed to delete users");
		},
	});

	const handleAssignRole = (roleId: string) => {
		bulkUpdateRoleMutation.mutate({ userIds: selectedUserIds, roleId });
	};

	const handleAddToGroup = (groupId: string) => {
		bulkAddToGroupMutation.mutate({ groupId, userIds: selectedUserIds });
	};

	const handleDelete = () => {
		if (
			window.confirm(
				`Are you sure you want to delete ${selectedUserIds.length} users? This action cannot be undone.`,
			)
		) {
			bulkDeleteMutation.mutate(selectedUserIds);
		}
	};

	const isAllSelected = totalUsers > 0 && selectedUserIds.length === totalUsers;

	return (
		<div className="flex items-center gap-2">
			{/* Selection count */}
			<div className="flex items-center gap-2 text-sm">
				<span className="font-medium text-foreground">{selectedUserIds.length} selected</span>
				{onSelectAll && !isAllSelected && totalUsers > selectedUserIds.length && (
					<button
						type="button"
						onClick={onSelectAll}
						className="text-brand-pop hover:underline text-xs"
					>
						Select all {totalUsers}
					</button>
				)}
			</div>

			{/* Divider */}
			<div className="h-4 w-px bg-border" />

			{/* Assign Role dropdown */}
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button variant="outline" size="sm" className="gap-1">
						<Shield className="w-3.5 h-3.5" />
						Assign Role
						<ChevronDown className="w-3 h-3" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="w-48">
					{roles.map((role) => (
						<DropdownMenuItem key={role._id} onSelect={() => handleAssignRole(role._id)}>
							{role.name}
						</DropdownMenuItem>
					))}
					{roles.length === 0 && <DropdownMenuItem disabled>No roles available</DropdownMenuItem>}
				</DropdownMenuContent>
			</DropdownMenu>

			{/* Add to Group dropdown */}
			<DropdownMenu>
				<DropdownMenuTrigger asChild>
					<Button variant="outline" size="sm" className="gap-1">
						<Users className="w-3.5 h-3.5" />
						Add to Group
						<ChevronDown className="w-3 h-3" />
					</Button>
				</DropdownMenuTrigger>
				<DropdownMenuContent align="start" className="w-48">
					{groups.map((group) => (
						<DropdownMenuItem key={group._id} onSelect={() => handleAddToGroup(group._id)}>
							<div
								className="w-2 h-2 rounded-full mr-2"
								style={{ backgroundColor: group.color || "#6b7280" }}
							/>
							{group.name}
						</DropdownMenuItem>
					))}
					{groups.length === 0 && <DropdownMenuItem disabled>No groups available</DropdownMenuItem>}
				</DropdownMenuContent>
			</DropdownMenu>

			{/* Delete button */}
			<Button
				variant="outline"
				size="sm"
				onClick={handleDelete}
				className="gap-1 text-red-600 hover:text-red-700 hover:bg-red-50"
			>
				<Trash2 className="w-3.5 h-3.5" />
				Delete
			</Button>

			{/* Clear selection */}
			<Button variant="ghost" size="sm" onClick={onClear} className="gap-1">
				<X className="w-3.5 h-3.5" />
				Clear
			</Button>
		</div>
	);
}
