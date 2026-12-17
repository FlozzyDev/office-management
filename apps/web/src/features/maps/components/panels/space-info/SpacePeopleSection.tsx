/**
 * SpacePeopleSection — who this space belongs to.
 *
 * Merges the old owner + assignments sections under one "People" header:
 * - Owner card (fetched on demand) when the space has an owner.
 * - Workspaces with NO owner get a warm "Hot desk" state instead of
 *   nothing — an unowned desk is information, not absence.
 * - Assignments (own + inherited from the space group, "Restricted"
 *   badge) — logic unchanged from the old SpaceAssignmentsSection.
 *
 * Renders nothing for non-workspace spaces with no owner and no
 * assignments (a room having "no owner" is the norm, not information).
 */

import { SpaceOwnerCard } from "@/components/ui";
import type { Space } from "@/lib/api";
import { spaceGroupsApi, userDepartmentsApi, userGroupsApi, usersApi } from "@/lib/api";
import { getUserDisplayName } from "@/lib/user-utils";
import { useQuery } from "@tanstack/react-query";
import { Sparkles } from "lucide-react";

interface SpacePeopleSectionProps {
	space: Space;
	/** Workspaces always render this section (hot-desk empty state). */
	isWorkspace: boolean;
}

export function SpacePeopleSection({ space, isWorkspace }: SpacePeopleSectionProps) {
	const ownerUserId = space.space_owner?.user_id;

	const ownerQuery = useQuery({
		queryKey: ["user", ownerUserId],
		queryFn: () => usersApi.getById(ownerUserId as string),
		enabled: !!ownerUserId,
		staleTime: 60 * 1000,
	});

	const { data: spaceGroups = [] } = useQuery({
		queryKey: ["spaceGroups", space.place_id],
		queryFn: () => spaceGroupsApi.listByPlace(space.place_id),
		enabled: !!space.groupId,
		staleTime: 60 * 1000,
	});
	const group = space.groupId ? spaceGroups.find((g) => g._id === space.groupId) : undefined;

	const own = space.assignments ?? [];
	const inherited = group?.assignments ?? [];
	const ownIds = {
		userIds: own.flatMap((a) => a.user_ids),
		groupIds: own.flatMap((a) => a.user_group_ids),
		deptIds: own.flatMap((a) => a.user_department_ids ?? []),
	};
	const inheritedIds = {
		userIds: inherited.flatMap((a) => a.user_ids),
		groupIds: inherited.flatMap((a) => a.user_group_ids),
		deptIds: inherited.flatMap((a) => a.user_department_ids ?? []),
	};
	const hasOwn = ownIds.userIds.length + ownIds.groupIds.length + ownIds.deptIds.length > 0;
	const hasInherited =
		inheritedIds.userIds.length + inheritedIds.groupIds.length + inheritedIds.deptIds.length > 0;

	const allUserIds = [...new Set([...ownIds.userIds, ...inheritedIds.userIds])];
	const { data: assignedUsers = [] } = useQuery({
		queryKey: ["users", "byIds", [...allUserIds].sort().join(",")],
		queryFn: () => usersApi.getByIds(allUserIds),
		enabled: allUserIds.length > 0,
		staleTime: 5 * 60 * 1000,
	});
	const { data: userGroups = [] } = useQuery({
		queryKey: ["userGroups"],
		queryFn: userGroupsApi.list,
		enabled: ownIds.groupIds.length + inheritedIds.groupIds.length > 0,
		staleTime: 5 * 60 * 1000,
	});
	const { data: departments = [] } = useQuery({
		queryKey: ["userDepartments"],
		queryFn: userDepartmentsApi.list,
		enabled: ownIds.deptIds.length + inheritedIds.deptIds.length > 0,
		staleTime: 5 * 60 * 1000,
	});

	const showSection = isWorkspace || !!ownerUserId || hasOwn || hasInherited;
	if (!showSection) return null;

	const userName = (id: string) => {
		const user = assignedUsers.find((u) => u._id === id);
		return user ? getUserDisplayName(user) : null;
	};
	const teamOf = (id: string) => userGroups.find((g) => g._id === id);
	const deptName = (id: string) => departments.find((d) => d._id === id)?.name ?? null;

	const isRestricted =
		(hasOwn && (space.restrict_to_assignments ?? false)) ||
		(hasInherited && (group?.restrict_to_assignments ?? false));

	const renderChips = (ids: { userIds: string[]; groupIds: string[]; deptIds: string[] }) => (
		<div className="flex flex-wrap gap-1.5">
			{ids.userIds.map((id) => {
				const name = userName(id);
				return name ? (
					<span key={id} className="px-2.5 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700">
						{name}
					</span>
				) : null;
			})}
			{ids.groupIds.map((id) => {
				const team = teamOf(id);
				return team ? (
					<span
						key={id}
						className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700"
					>
						<span
							className="w-2 h-2 rounded-full shrink-0"
							style={{ backgroundColor: team.color ?? "#8a8680" }}
						/>
						{team.name}
					</span>
				) : null;
			})}
			{ids.deptIds.map((id) => {
				const name = deptName(id);
				return name ? (
					<span key={id} className="px-2.5 py-0.5 rounded-full text-xs bg-gray-100 text-gray-700">
						{name}
					</span>
				) : null;
			})}
		</div>
	);

	const hasAssignments = hasOwn || hasInherited;

	return (
		<div className="border-t border-gray-100 pt-4 space-y-3">
			<h4 className="text-xs font-semibold text-gray-500 uppercase tracking-wider">People</h4>

			{/* Owner — card when owned, warm hot-desk state for unowned desks */}
			{ownerUserId ? (
				ownerQuery.isLoading ? (
					<p className="text-sm text-gray-500">Loading owner…</p>
				) : ownerQuery.data ? (
					<SpaceOwnerCard
						user={{
							_id: ownerQuery.data._id,
							firstName: ownerQuery.data.firstName,
							lastName: ownerQuery.data.lastName,
							name: ownerQuery.data.name,
							email: ownerQuery.data.email,
							avatar: ownerQuery.data.avatar,
						}}
					/>
				) : null
			) : isWorkspace ? (
				<div className="rounded-xl bg-pop-50/60 border border-pop-100 p-3 flex items-center gap-3">
					<span className="w-8 h-8 rounded-full bg-pop-100 flex items-center justify-center shrink-0">
						<Sparkles className="w-4 h-4 text-pop-700" aria-hidden="true" />
					</span>
					<div className="min-w-0">
						<p className="text-sm font-medium text-pop-700">Hot desk</p>
						<p className="text-xs text-pop-700/70">
							{/* "anyone can book it" would contradict a Restricted badge below */}
							{isRestricted ? "No owner" : "No owner — anyone can book it"}
						</p>
					</div>
				</div>
			) : null}

			{/* Assignments */}
			{hasAssignments ? (
				<div>
					<div className="flex items-center gap-2 mb-2">
						<span className="text-[11px] font-medium text-gray-500">Assigned To</span>
						{isRestricted ? (
							<span className="px-2 py-0.5 rounded-full text-[10px] font-medium bg-orange-50 text-orange-700">
								Restricted
							</span>
						) : (
							<span className="text-[10px] text-gray-400">not restricted</span>
						)}
					</div>
					<div className="space-y-2">
						{hasOwn && renderChips(ownIds)}
						{hasInherited && (
							<div>
								{group?.name && (
									<p className="text-[10px] text-gray-400 mb-1">via group {group.name}</p>
								)}
								{renderChips(inheritedIds)}
							</div>
						)}
					</div>
				</div>
			) : isWorkspace ? (
				<p className="text-xs text-gray-400">Open to everyone</p>
			) : null}
		</div>
	);
}
