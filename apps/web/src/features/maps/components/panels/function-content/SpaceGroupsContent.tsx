/**
 * Space Groups sub-tab (Spaces → Groups).
 *
 * Lists the floor's space groups (color dot, name, member count) and hosts
 * the create/edit form: name, preset color swatches, and group-level
 * assignments (inherited by every member space — the "assign this pod to
 * Sales" workflow). Spaces are added to a group via the multi-select panel
 * ("Add to group") or the single-space Group picker.
 */

import { Button, Checkbox, Input, Spinner } from "@/components";
import { ConfirmModal } from "@/components/modals";
import { spaceGroupsApi } from "@/lib/api";
import type { Assignment, SpaceGroup } from "@/lib/api";
import { SPACE_GROUP_COLOR_PRESETS } from "@app/core-domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState } from "react";
import { AssignmentsEditor } from "../../admin/AssignmentsEditor";
import { SpaceGroupColorSwatches } from "../../admin/SpaceGroupColorSwatches";
import type { FunctionContentProps } from "../FunctionPanel";

interface GroupFormState {
	/** null = creating a new group */
	groupId: string | null;
	name: string;
	color: string;
	assignments: Assignment[];
	restrictToAssignments: boolean;
}

export function SpaceGroupsContent({ placeId }: FunctionContentProps) {
	const queryClient = useQueryClient();
	const [form, setForm] = useState<GroupFormState | null>(null);
	const [deleteTarget, setDeleteTarget] = useState<SpaceGroup | null>(null);

	const { data: groups = [], isLoading } = useQuery({
		queryKey: ["spaceGroups", placeId],
		queryFn: () => spaceGroupsApi.listByPlace(placeId),
	});

	const invalidate = () => {
		queryClient.invalidateQueries({ queryKey: ["spaceGroups", placeId] });
		// Members' dots + viewer access can change with group edits
		queryClient.invalidateQueries({ queryKey: ["spaces", placeId] });
		queryClient.invalidateQueries({ queryKey: ["spaceViewerAccess", placeId] });
	};

	const createMutation = useMutation({
		mutationFn: (state: GroupFormState) =>
			spaceGroupsApi.create({
				place_id: placeId,
				name: state.name.trim(),
				color: state.color,
				assignments: state.assignments,
				restrict_to_assignments: state.restrictToAssignments,
			}),
		onSuccess: () => {
			invalidate();
			setForm(null);
		},
	});

	const updateMutation = useMutation({
		mutationFn: (state: GroupFormState) =>
			spaceGroupsApi.update(state.groupId as string, {
				name: state.name.trim(),
				color: state.color,
				assignments: state.assignments,
				restrict_to_assignments: state.restrictToAssignments,
			}),
		onSuccess: () => {
			invalidate();
			setForm(null);
		},
	});

	const deleteMutation = useMutation({
		mutationFn: (groupId: string) => spaceGroupsApi.delete(groupId),
		onSuccess: () => {
			invalidate();
			setDeleteTarget(null);
		},
	});

	const openCreate = () =>
		setForm({
			groupId: null,
			name: "",
			color: SPACE_GROUP_COLOR_PRESETS[0].hex,
			assignments: [],
			restrictToAssignments: false,
		});

	const openEdit = (group: SpaceGroup) =>
		setForm({
			groupId: group._id,
			name: group.name,
			color: group.color ?? SPACE_GROUP_COLOR_PRESETS[0].hex,
			assignments: group.assignments ?? [],
			restrictToAssignments: group.restrict_to_assignments ?? false,
		});

	const handleSubmit = () => {
		if (!form || !form.name.trim()) return;
		if (form.groupId) {
			updateMutation.mutate(form);
		} else {
			createMutation.mutate(form);
		}
	};

	const isSaving = createMutation.isPending || updateMutation.isPending;

	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center justify-between">
				<h3 className="text-sm font-semibold text-gray-900">Space Groups</h3>
				{!form && (
					<button
						type="button"
						onClick={openCreate}
						className="flex items-center gap-1 text-xs font-medium text-pop-600 hover:text-pop-700 transition-colors"
					>
						<Plus className="w-3.5 h-3.5" />
						New Group
					</button>
				)}
			</div>

			<p className="text-xs text-gray-500 leading-relaxed">
				Groups organize spaces with a colored tag on the map. Assignments on a group apply to every
				space in it. Select spaces on the canvas and use "Add to group" to add members.
			</p>

			{form ? (
				<div className="bg-gray-50 rounded-xl p-3 space-y-3">
					<Input
						label="Name"
						value={form.name}
						onChange={(e) => setForm({ ...form, name: e.target.value })}
						placeholder="e.g., Sales Pod"
						autoFocus
					/>
					<div>
						<span className="block text-xs font-medium text-muted-foreground mb-1.5">Color</span>
						<SpaceGroupColorSwatches
							value={form.color}
							onChange={(hex) => setForm({ ...form, color: hex })}
						/>
					</div>
					<div>
						<span className="block text-xs font-medium text-muted-foreground mb-1.5">
							Assignments
						</span>
						<AssignmentsEditor
							value={form.assignments}
							onChange={(assignments) => setForm({ ...form, assignments })}
						/>
						<div className="mt-2">
							<Checkbox
								checked={form.restrictToAssignments}
								onChange={(restrict) => setForm({ ...form, restrictToAssignments: restrict })}
								label="Restrict to assignments"
								description="Only assignees can reserve spaces in this group. Off = informational only."
							/>
						</div>
					</div>
					<div className="flex gap-2 pt-1">
						<Button variant="secondary" size="sm" onClick={() => setForm(null)} className="flex-1">
							Cancel
						</Button>
						<Button
							size="sm"
							onClick={handleSubmit}
							isLoading={isSaving}
							disabled={!form.name.trim()}
							className="flex-1"
						>
							{form.groupId ? "Save" : "Create"}
						</Button>
					</div>
				</div>
			) : isLoading ? (
				<div className="flex items-center justify-center py-6">
					<Spinner size="sm" />
				</div>
			) : groups.length === 0 ? (
				<p className="text-sm text-gray-500 italic text-center py-4">
					No groups on this floor yet.
				</p>
			) : (
				<div className="space-y-1.5">
					{groups.map((group) => (
						<div
							key={group._id}
							className="flex items-center justify-between px-3 py-2 bg-white border border-gray-100 rounded-xl group"
						>
							<div className="flex items-center gap-2 min-w-0">
								<span
									className="w-3 h-3 rounded-full shrink-0 border border-black/5"
									style={{ backgroundColor: group.color ?? "#E8E5DD" }}
								/>
								<div className="min-w-0">
									<span className="text-sm text-gray-900 truncate block">{group.name}</span>
									<span className="text-xs text-gray-400">
										{group.memberIds?.length ?? 0}{" "}
										{(group.memberIds?.length ?? 0) === 1 ? "space" : "spaces"}
										{(group.assignments?.length ?? 0) > 0
											? group.restrict_to_assignments
												? " · restricted"
												: " · assigned"
											: ""}
									</span>
								</div>
							</div>
							<div className="flex items-center gap-0.5 opacity-0 group-hover:opacity-100 transition-opacity">
								<button
									type="button"
									onClick={() => openEdit(group)}
									aria-label={`Edit ${group.name}`}
									className="p-1.5 rounded-lg text-gray-400 hover:text-gray-600 hover:bg-gray-50 transition-colors"
								>
									<Pencil className="w-3.5 h-3.5" />
								</button>
								<button
									type="button"
									onClick={() => setDeleteTarget(group)}
									aria-label={`Delete ${group.name}`}
									className="p-1.5 rounded-lg text-gray-400 hover:text-red-600 hover:bg-red-50 transition-colors"
								>
									<Trash2 className="w-3.5 h-3.5" />
								</button>
							</div>
						</div>
					))}
				</div>
			)}

			{deleteTarget && (
				<ConfirmModal
					isOpen
					title={`Delete "${deleteTarget.name}"?`}
					message="Member spaces keep their positions — they just leave the group (and lose its assignments and color tag)."
					confirmLabel="Delete"
					variant="danger"
					isLoading={deleteMutation.isPending}
					onConfirm={() => deleteMutation.mutate(deleteTarget._id)}
					onClose={() => setDeleteTarget(null)}
				/>
			)}
		</div>
	);
}
