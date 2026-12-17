/**
 * AssignmentPickerModal — centered modal for adding booking assignments to a
 * space or Space Group. Built to scale past 100+ teams: tabbed list views
 * (Users | Teams | Departments) with search/filter, checkbox-style rows, and
 * a single "Add N" commit.
 *
 * Shared by AssignmentsEditor (spaces via EditSpacePanel, groups via
 * SpaceGroupsContent).
 */

import { Button, TabButtons } from "@/components";
import { type SearchUser, UserSearchCombobox } from "@/components/ui";
import { userDepartmentsApi, userGroupsApi } from "@/lib/api";
import { getUserDisplayName } from "@/lib/user-utils";
import { UserAvatar } from "@/features/users/components/shared/UserAvatar";
import { useQuery } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { findCoveringAncestor, getDepartmentDescendants } from "@/lib/departments";

export interface AssignmentAdditions {
	userIds: string[];
	/** Display info for freshly picked users so the caller can render rows
	 *  without refetching. */
	users: SearchUser[];
	groupIds: string[];
	departmentIds: string[];
}

interface AssignmentPickerModalProps {
	open: boolean;
	onClose: () => void;
	/** Already-assigned ids — shown as checked/disabled so they can't be re-added */
	current: { userIds: string[]; groupIds: string[]; departmentIds: string[] };
	onAdd: (additions: AssignmentAdditions) => void;
}

type PickerTab = "users" | "teams" | "departments";

export function AssignmentPickerModal({
	open,
	onClose,
	current,
	onAdd,
}: AssignmentPickerModalProps) {
	const [activeTab, setActiveTab] = useState<PickerTab>("users");
	const [pickedUsers, setPickedUsers] = useState<SearchUser[]>([]);
	const [pickedGroupIds, setPickedGroupIds] = useState<string[]>([]);
	const [pickedDeptIds, setPickedDeptIds] = useState<string[]>([]);
	const [teamFilter, setTeamFilter] = useState("");

	const { data: userGroups = [] } = useQuery({
		queryKey: ["userGroups"],
		queryFn: userGroupsApi.list,
		enabled: open,
		staleTime: 5 * 60 * 1000,
	});
	const { data: departments = [] } = useQuery({
		queryKey: ["userDepartments"],
		queryFn: userDepartmentsApi.list,
		enabled: open,
		staleTime: 5 * 60 * 1000,
	});

	const filteredGroups = useMemo(() => {
		const q = teamFilter.trim().toLowerCase();
		if (!q) return userGroups;
		return userGroups.filter((g) => g.name.toLowerCase().includes(q));
	}, [userGroups, teamFilter]);

	// Sub-department coverage: assigning a parent includes its descendants,
	// so descendants of picked/assigned parents render as "included via X".
	const deptsById = useMemo(() => new Map(departments.map((d) => [d._id, d])), [departments]);
	const deptDescendants = useMemo(() => getDepartmentDescendants(departments), [departments]);
	const coveringDeptIds = useMemo(
		() => new Set([...current.departmentIds, ...pickedDeptIds]),
		[current.departmentIds, pickedDeptIds],
	);

	const tabs = useMemo(() => {
		const t: Array<{ value: PickerTab; label: string; count?: number }> = [
			{ value: "users", label: "Users", count: pickedUsers.length || undefined },
			{ value: "teams", label: "Teams", count: pickedGroupIds.length || undefined },
		];
		if (departments.length > 0) {
			t.push({
				value: "departments",
				label: "Departments",
				count: pickedDeptIds.length || undefined,
			});
		}
		return t;
	}, [departments.length, pickedUsers.length, pickedGroupIds.length, pickedDeptIds.length]);

	if (!open) return null;

	const totalPicked = pickedUsers.length + pickedGroupIds.length + pickedDeptIds.length;

	const reset = () => {
		setPickedUsers([]);
		setPickedGroupIds([]);
		setPickedDeptIds([]);
		setTeamFilter("");
		setActiveTab("users");
	};

	const handleClose = () => {
		reset();
		onClose();
	};

	const handleAdd = () => {
		onAdd({
			userIds: pickedUsers.map((u) => u._id),
			users: pickedUsers,
			groupIds: pickedGroupIds,
			departmentIds: pickedDeptIds,
		});
		reset();
		onClose();
	};

	const toggleGroup = (groupId: string) => {
		setPickedGroupIds((prev) =>
			prev.includes(groupId) ? prev.filter((id) => id !== groupId) : [...prev, groupId],
		);
	};

	const toggleDept = (deptId: string) => {
		setPickedDeptIds((prev) =>
			prev.includes(deptId) ? prev.filter((id) => id !== deptId) : [...prev, deptId],
		);
	};

	// PORTAL to <body>: the panels hosting this editor use backdrop-blur,
	// which turns `position: fixed` into panel-relative positioning — without
	// the portal this "centered" modal renders squeezed inside the 380px
	// panel instead of the middle of the screen.
	return createPortal(
		<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50 p-4">
			<div className="bg-white rounded-2xl border border-gray-100 shadow-xl w-full max-w-2xl flex flex-col max-h-[85vh]">
				{/* Header */}
				<div className="flex items-center justify-between px-5 pt-4 pb-3">
					<h3 className="text-base font-semibold text-gray-900">Add Assignment</h3>
					<button
						type="button"
						onClick={handleClose}
						aria-label="Close"
						className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-50 transition-colors"
					>
						<X className="w-4 h-4" />
					</button>
				</div>

				<div className="px-5">
					<TabButtons<PickerTab> options={tabs} activeTab={activeTab} onChange={setActiveTab} />
				</div>

				{/* Body */}
				<div className="flex-1 overflow-y-auto px-5 py-4">
					{activeTab === "users" && (
						<div className="space-y-3">
							<UserSearchCombobox
								onSelect={(user) => {
									setPickedUsers((prev) =>
										prev.some((u) => u._id === user._id) ? prev : [...prev, user],
									);
								}}
								placeholder="Search people by name or email…"
								excludeUserIds={[...current.userIds, ...pickedUsers.map((u) => u._id)]}
							/>
							{pickedUsers.length === 0 ? (
								<p className="text-xs text-gray-400">
									Search and select people to assign them individually.
								</p>
							) : (
								<div className="space-y-1">
									{pickedUsers.map((user) => (
										<div
											key={user._id}
											className="flex items-center justify-between px-2 py-1.5 bg-pop-50 rounded-xl"
										>
											<div className="flex items-center gap-2 min-w-0">
												<UserAvatar
													name={getUserDisplayName(user)}
													email={user.email}
													avatar={user.avatar}
													size="sm"
												/>
												<div className="min-w-0">
													<span className="text-sm text-gray-900 truncate block">
														{getUserDisplayName(user)}
													</span>
													<span className="text-xs text-gray-400 truncate block">{user.email}</span>
												</div>
											</div>
											<button
												type="button"
												aria-label={`Remove ${getUserDisplayName(user)}`}
												onClick={() =>
													setPickedUsers((prev) => prev.filter((u) => u._id !== user._id))
												}
												className="p-1 rounded-lg text-gray-400 hover:text-red-600 transition-colors"
											>
												<X className="w-3.5 h-3.5" />
											</button>
										</div>
									))}
								</div>
							)}
						</div>
					)}

					{activeTab === "teams" && (
						<div className="space-y-3">
							<input
								type="text"
								value={teamFilter}
								onChange={(e) => setTeamFilter(e.target.value)}
								placeholder="Filter teams…"
								className="w-full px-3 py-2 text-sm border border-gray-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
							/>
							<div className="space-y-1">
								{filteredGroups.length === 0 && (
									<p className="text-xs text-gray-400 text-center py-3">No teams found.</p>
								)}
								{filteredGroups.map((group) => {
									const alreadyAssigned = current.groupIds.includes(group._id);
									const picked = pickedGroupIds.includes(group._id);
									return (
										<button
											key={group._id}
											type="button"
											disabled={alreadyAssigned}
											onClick={() => toggleGroup(group._id)}
											className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-all ${
												picked
													? "border-pop-500 bg-pop-50"
													: alreadyAssigned
														? "border-gray-100 bg-gray-50 opacity-50 cursor-not-allowed"
														: "border-gray-100 hover:border-pop-300"
											}`}
										>
											<div className="flex items-center gap-2 min-w-0">
												<span
													className="w-2.5 h-2.5 rounded-full shrink-0"
													style={{ backgroundColor: group.color ?? "#8a8680" }}
												/>
												<span className="text-sm text-gray-900 truncate">{group.name}</span>
												<span className="text-xs text-gray-400 shrink-0">
													{group.memberCount} {group.memberCount === 1 ? "member" : "members"}
												</span>
											</div>
											{(picked || alreadyAssigned) && (
												<Check className="w-4 h-4 text-pop-600 shrink-0" />
											)}
										</button>
									);
								})}
							</div>
						</div>
					)}

					{activeTab === "departments" && (
						<div className="space-y-3">
							<div className="space-y-1">
								{departments.map((dept) => {
									const alreadyAssigned = current.departmentIds.includes(dept._id);
									const picked = pickedDeptIds.includes(dept._id);
									const subs = deptDescendants.get(dept._id) ?? [];
									// A picked/assigned ANCESTOR already covers this one
									const coveredBy = findCoveringAncestor(dept, coveringDeptIds, deptsById);
									const inert = alreadyAssigned || coveredBy !== null;
									return (
										<button
											key={dept._id}
											type="button"
											disabled={inert}
											onClick={() => toggleDept(dept._id)}
											className={`w-full flex items-center justify-between px-3 py-2 rounded-xl border text-left transition-all ${
												picked
													? "border-pop-500 bg-pop-50"
													: coveredBy
														? "border-pop-200 bg-pop-50/60 cursor-default"
														: alreadyAssigned
															? "border-gray-100 bg-gray-50 opacity-50 cursor-not-allowed"
															: "border-gray-100 hover:border-pop-300"
											}`}
											style={{ marginLeft: dept.depth * 16 }}
										>
											<div className="min-w-0">
												<span className="text-sm text-gray-900 truncate block">{dept.name}</span>
												<span className="text-xs text-gray-400">
													{dept.memberCount} {dept.memberCount === 1 ? "member" : "members"}
													{subs.length > 0 && (
														<span className="text-pop-600">
															{" "}
															· +{subs.length} sub-department{subs.length === 1 ? "" : "s"}
														</span>
													)}
												</span>
											</div>
											{coveredBy ? (
												<span className="flex items-center gap-1 text-xs text-pop-600 shrink-0">
													<Check className="w-3.5 h-3.5" aria-hidden="true" />
													via {coveredBy.name}
												</span>
											) : (
												(picked || alreadyAssigned) && (
													<Check className="w-4 h-4 text-pop-600 shrink-0" />
												)
											)}
										</button>
									);
								})}
							</div>
							<p className="text-xs text-gray-400">
								Assigning a department includes its sub-departments — covered ones are shown checked
								above.
							</p>
						</div>
					)}
				</div>

				{/* Footer */}
				<div className="flex gap-2 px-5 py-4 border-t border-gray-100">
					<Button variant="secondary" className="flex-1" onClick={handleClose}>
						Cancel
					</Button>
					<Button className="flex-1" disabled={totalPicked === 0} onClick={handleAdd}>
						Add {totalPicked > 0 ? totalPicked : ""}
					</Button>
				</div>
			</div>
		</div>,
		document.body,
	);
}
