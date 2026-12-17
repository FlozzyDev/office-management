import { useState, useMemo } from "react";
import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { Card, CardHeader, CardTitle, CardContent, Button, Input, Spinner } from "@/components";
import { userGroupsApi, usersApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { UserGroup } from "@/lib/api";

interface MembersModalProps {
	isOpen: boolean;
	onClose: () => void;
	group: UserGroup | null;
}

export function MembersModal({ isOpen, onClose, group }: MembersModalProps) {
	const queryClient = useQueryClient();
	const [searchQuery, setSearchQuery] = useState("");
	const [selectedUserIds, setSelectedUserIds] = useState<string[]>([]);

	const { data: allUsers = [], isLoading: usersLoading } = useQuery({
		queryKey: ["users"],
		queryFn: usersApi.list,
		enabled: isOpen,
	});

	const addMembersMutation = useMutation({
		mutationFn: (userIds: string[]) => {
			if (!group) throw new Error("No group selected");
			return userGroupsApi.addMembers(group._id, userIds);
		},
		onSuccess: () => {
			// Membership lives on User.groupIds — refresh users too
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
			queryClient.invalidateQueries({ queryKey: ["users"] });
			setSelectedUserIds([]);
		},
	});

	const removeMemberMutation = useMutation({
		mutationFn: (userId: string) => {
			if (!group) throw new Error("No group selected");
			return userGroupsApi.removeMember(group._id, userId);
		},
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["user-groups"] });
			queryClient.invalidateQueries({ queryKey: ["users"] });
		},
	});

	// Separate members from non-members (via User.groupIds — source of truth)
	const members = useMemo(() => {
		if (!group) return [];
		return allUsers.filter((u) => u.groupIds?.includes(group._id));
	}, [allUsers, group]);

	const nonMembers = useMemo(() => {
		if (!group) return [];
		return allUsers.filter((u) => !u.groupIds?.includes(group._id));
	}, [allUsers, group]);

	// Filter non-members by search
	const filteredNonMembers = useMemo(() => {
		if (!searchQuery) return nonMembers;
		const query = searchQuery.toLowerCase();
		return nonMembers.filter(
			(u) => u.name?.toLowerCase().includes(query) || u.email.toLowerCase().includes(query),
		);
	}, [nonMembers, searchQuery]);

	const toggleUserSelection = (userId: string) => {
		setSelectedUserIds((prev) =>
			prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId],
		);
	};

	const handleAddSelected = () => {
		if (selectedUserIds.length > 0) {
			addMembersMutation.mutate(selectedUserIds);
		}
	};

	if (!isOpen || !group) return null;

	return (
		<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
			<Card className="w-full max-w-2xl mx-4 max-h-[90vh] overflow-hidden flex flex-col">
				<CardHeader className="flex-shrink-0">
					<CardTitle>Manage Members: {group.name}</CardTitle>
				</CardHeader>
				<CardContent className="overflow-hidden flex flex-col">
					<div className="space-y-4 overflow-hidden flex flex-col">
						{/* Current Members */}
						<div className="flex-shrink-0">
							<h3 className="text-sm font-medium mb-2">Current Members ({members.length})</h3>
							{members.length === 0 ? (
								<p className="text-sm text-muted-foreground">No members in this group yet</p>
							) : (
								<div className="border border-border rounded-lg max-h-40 overflow-y-auto">
									{members.map((user) => (
										<div
											key={user._id}
											className="flex items-center justify-between px-3 py-2 border-b border-border last:border-b-0"
										>
											<div className="flex items-center gap-2">
												<div className="w-8 h-8 bg-muted rounded-full flex items-center justify-center text-sm font-medium">
													{user.name?.charAt(0)?.toUpperCase() ||
														user.email.charAt(0).toUpperCase()}
												</div>
												<div>
													<div className="text-sm font-medium">{user.name || "Unnamed"}</div>
													<div className="text-xs text-muted-foreground">{user.email}</div>
												</div>
											</div>
											<Button
												variant="ghost"
												size="sm"
												onClick={() => removeMemberMutation.mutate(user._id)}
												disabled={removeMemberMutation.isPending}
											>
												Remove
											</Button>
										</div>
									))}
								</div>
							)}
						</div>

						{/* Add Members */}
						<div className="flex-1 overflow-hidden flex flex-col min-h-0">
							<h3 className="text-sm font-medium mb-2 flex-shrink-0">Add Members</h3>
							<Input
								id="search"
								placeholder="Search users..."
								value={searchQuery}
								onChange={(e) => setSearchQuery(e.target.value)}
								className="mb-2 flex-shrink-0"
							/>

							{usersLoading ? (
								<div className="flex items-center justify-center py-8">
									<Spinner />
								</div>
							) : filteredNonMembers.length === 0 ? (
								<p className="text-sm text-muted-foreground py-4">
									{searchQuery ? "No matching users found" : "All users are already members"}
								</p>
							) : (
								<div className="border border-border rounded-lg overflow-y-auto flex-1 min-h-0">
									{filteredNonMembers.map((user) => (
										<label
											key={user._id}
											className={cn(
												"flex items-center gap-3 px-3 py-2 border-b border-border last:border-b-0 cursor-pointer hover:bg-muted/50",
												selectedUserIds.includes(user._id) && "bg-muted",
											)}
										>
											<input
												type="checkbox"
												checked={selectedUserIds.includes(user._id)}
												onChange={() => toggleUserSelection(user._id)}
												className="h-4 w-4 rounded border-border text-brand-pop focus:ring-brand-pop"
											/>
											<div className="w-8 h-8 bg-muted rounded-full flex items-center justify-center text-sm font-medium">
												{user.name?.charAt(0)?.toUpperCase() || user.email.charAt(0).toUpperCase()}
											</div>
											<div>
												<div className="text-sm font-medium">{user.name || "Unnamed"}</div>
												<div className="text-xs text-muted-foreground">{user.email}</div>
											</div>
										</label>
									))}
								</div>
							)}

							{selectedUserIds.length > 0 && (
								<div className="mt-2 flex-shrink-0">
									<Button
										onClick={handleAddSelected}
										isLoading={addMembersMutation.isPending}
										className="w-full"
									>
										Add {selectedUserIds.length} Member
										{selectedUserIds.length !== 1 && "s"}
									</Button>
								</div>
							)}
						</div>

						{/* Close button */}
						<div className="flex justify-end pt-2 flex-shrink-0">
							<Button variant="secondary" onClick={onClose}>
								Close
							</Button>
						</div>
					</div>
				</CardContent>
			</Card>
		</div>
	);
}
