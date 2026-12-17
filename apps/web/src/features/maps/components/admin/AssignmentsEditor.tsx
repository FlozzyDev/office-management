/**
 * AssignmentsEditor — THE shared editor for booking assignments.
 *
 * Used by SpaceGroupsContent (group-level assignments, inherited by member
 * spaces) and EditSpacePanel's Assignments tab (space-level). Renders the
 * assigned users / teams / departments as a LIST (scales past 100+ teams)
 * with an "Add assignment" button opening AssignmentPickerModal.
 *
 * Manages ONE permanent (undated) assignment; any date-ranged assignments
 * already on the entity (e.g. seeded ones) are preserved untouched.
 * Whether the assignments RESTRICT booking is a separate flag on the owning
 * entity (`restrict_to_assignments`) — the consumers render that toggle.
 */

import { Button, Spinner } from "@/components";
import { userDepartmentsApi, userGroupsApi, usersApi } from "@/lib/api";
import type { Assignment } from "@/lib/api";
import { formatIncludedSubDepartments, getDepartmentDescendants } from "@/lib/departments";
import { getUserDisplayName } from "@/lib/user-utils";
import { UserAvatar } from "@/features/users/components/shared/UserAvatar";
import { useQuery } from "@tanstack/react-query";
import { Plus, X } from "lucide-react";
import { useMemo, useState } from "react";
import { type AssignmentAdditions, AssignmentPickerModal } from "./AssignmentPickerModal";

interface AssignmentsEditorProps {
	value: Assignment[];
	onChange: (next: Assignment[]) => void;
	disabled?: boolean;
}

function generateAssignmentId(): string {
	return crypto.randomUUID();
}

/** The permanent (undated) assignment this editor manages, if present. */
function findPermanent(assignments: Assignment[]): Assignment | undefined {
	return assignments.find((a) => !a.start_date && !a.end_date);
}

export function AssignmentsEditor({ value, onChange, disabled }: AssignmentsEditorProps) {
	const [pickerOpen, setPickerOpen] = useState(false);

	const permanent = useMemo(() => findPermanent(value), [value]);
	const userIds = permanent?.user_ids ?? [];
	const groupIds = permanent?.user_group_ids ?? [];
	const deptIds = permanent?.user_department_ids ?? [];
	const hasAny = userIds.length > 0 || groupIds.length > 0 || deptIds.length > 0;

	// Name resolution — all cached, cheap
	const { data: assignedUsers = [], isLoading: usersLoading } = useQuery({
		queryKey: ["users", "byIds", [...userIds].sort().join(",")],
		queryFn: () => usersApi.getByIds(userIds),
		enabled: userIds.length > 0,
		staleTime: 5 * 60 * 1000,
	});
	const { data: userGroups = [] } = useQuery({
		queryKey: ["userGroups"],
		queryFn: userGroupsApi.list,
		enabled: groupIds.length > 0 || pickerOpen,
		staleTime: 5 * 60 * 1000,
	});
	const { data: departments = [] } = useQuery({
		queryKey: ["userDepartments"],
		queryFn: userDepartmentsApi.list,
		enabled: deptIds.length > 0 || pickerOpen,
		staleTime: 5 * 60 * 1000,
	});

	const groupsById = useMemo(() => new Map(userGroups.map((g) => [g._id, g])), [userGroups]);
	const deptsById = useMemo(() => new Map(departments.map((d) => [d._id, d])), [departments]);
	const deptDescendants = useMemo(() => getDepartmentDescendants(departments), [departments]);

	const applyChange = (nextUserIds: string[], nextGroupIds: string[], nextDeptIds: string[]) => {
		const others = value.filter((a) => a.start_date || a.end_date);
		if (nextUserIds.length === 0 && nextGroupIds.length === 0 && nextDeptIds.length === 0) {
			// Nothing assigned — drop the permanent assignment entirely
			onChange(others);
			return;
		}
		const next: Assignment = {
			assignment_id: permanent?.assignment_id ?? generateAssignmentId(),
			label: permanent?.label,
			user_ids: nextUserIds,
			user_group_ids: nextGroupIds,
			user_department_ids: nextDeptIds,
		};
		onChange([next, ...others]);
	};

	const handleAdd = (additions: AssignmentAdditions) => {
		applyChange(
			[...new Set([...userIds, ...additions.userIds])],
			[...new Set([...groupIds, ...additions.groupIds])],
			[...new Set([...deptIds, ...additions.departmentIds])],
		);
	};

	const removeUser = (id: string) =>
		applyChange(
			userIds.filter((u) => u !== id),
			groupIds,
			deptIds,
		);
	const removeGroup = (id: string) =>
		applyChange(
			userIds,
			groupIds.filter((g) => g !== id),
			deptIds,
		);
	const removeDept = (id: string) =>
		applyChange(
			userIds,
			groupIds,
			deptIds.filter((d) => d !== id),
		);

	return (
		<div className="space-y-2">
			{!hasAny && <p className="text-xs text-gray-400 leading-snug">No one is assigned yet.</p>}

			{/* Assigned users */}
			{userIds.length > 0 && (
				<div className="space-y-1">
					{usersLoading ? (
						<div className="flex justify-center py-2">
							<Spinner size="sm" />
						</div>
					) : (
						assignedUsers.map((user) => (
							<div
								key={user._id}
								className="flex items-center justify-between px-2 py-1.5 bg-white border border-gray-100 rounded-xl"
							>
								<div className="flex items-center gap-2 min-w-0">
									<UserAvatar
										name={getUserDisplayName(user)}
										email={user.email}
										avatar={user.avatar}
										size="sm"
									/>
									<span className="text-sm text-gray-900 truncate">{getUserDisplayName(user)}</span>
								</div>
								{!disabled && (
									<button
										type="button"
										aria-label={`Remove ${getUserDisplayName(user)}`}
										onClick={() => removeUser(user._id)}
										className="p-1 rounded-lg text-gray-400 hover:text-red-600 transition-colors"
									>
										<X className="w-3.5 h-3.5" />
									</button>
								)}
							</div>
						))
					)}
				</div>
			)}

			{/* Assigned teams */}
			{groupIds.length > 0 && (
				<div className="space-y-1">
					{groupIds.map((id) => {
						const group = groupsById.get(id);
						return (
							<div
								key={id}
								className="flex items-center justify-between px-2 py-1.5 bg-white border border-gray-100 rounded-xl"
							>
								<div className="flex items-center gap-2 min-w-0">
									<span
										className="w-2.5 h-2.5 rounded-full shrink-0"
										style={{ backgroundColor: group?.color ?? "#8a8680" }}
									/>
									<span className="text-sm text-gray-900 truncate">{group?.name ?? "Team"}</span>
									{group && (
										<span className="text-xs text-gray-400 shrink-0">
											{group.memberCount} {group.memberCount === 1 ? "member" : "members"}
										</span>
									)}
								</div>
								{!disabled && (
									<button
										type="button"
										aria-label={`Remove ${group?.name ?? "team"}`}
										onClick={() => removeGroup(id)}
										className="p-1 rounded-lg text-gray-400 hover:text-red-600 transition-colors"
									>
										<X className="w-3.5 h-3.5" />
									</button>
								)}
							</div>
						);
					})}
				</div>
			)}

			{/* Assigned departments */}
			{deptIds.length > 0 && (
				<div className="space-y-1">
					{deptIds.map((id) => {
						const dept = deptsById.get(id);
						// Show WHICH sub-departments this assignment covers — "includes
						// sub-departments" as a vague footnote reads like nothing happened
						const includedLine = formatIncludedSubDepartments(deptDescendants.get(id) ?? []);
						return (
							<div
								key={id}
								className="flex items-center justify-between px-2 py-1.5 bg-white border border-gray-100 rounded-xl"
							>
								<div className="min-w-0">
									<span className="text-sm text-gray-900 truncate block">
										{dept?.name ?? "Department"}
									</span>
									{includedLine && (
										<span className="text-xs text-pop-600 truncate block">{includedLine}</span>
									)}
								</div>
								{!disabled && (
									<button
										type="button"
										aria-label={`Remove ${dept?.name ?? "department"}`}
										onClick={() => removeDept(id)}
										className="p-1 rounded-lg text-gray-400 hover:text-red-600 transition-colors"
									>
										<X className="w-3.5 h-3.5" />
									</button>
								)}
							</div>
						);
					})}
				</div>
			)}

			{!disabled && (
				<Button
					variant="secondary"
					size="sm"
					className="w-full"
					onClick={() => setPickerOpen(true)}
				>
					<Plus className="w-3.5 h-3.5 mr-1.5" />
					Add assignment
				</Button>
			)}

			<AssignmentPickerModal
				open={pickerOpen}
				onClose={() => setPickerOpen(false)}
				current={{ userIds, groupIds, departmentIds: deptIds }}
				onAdd={handleAdd}
			/>
		</div>
	);
}
