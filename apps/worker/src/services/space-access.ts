import type { Space, SpaceGroup } from "@app/core-domain";
import type { Db } from "../db";
import { assigneeNames, resolveUserAccessContext } from "../repos/space-access";
import { spaceGroupRepository } from "../repos/space-groups";
import { spaceRepository } from "../repos/spaces";
import {
	type AccessCheckResult,
	type UserAccessContext,
	evaluateSpaceAccess,
	getRestrictingAssignments,
} from "./access-control";

/**
 * Whether a user can book a space on a date. Callers that check many spaces
 * pass the user context and each space's group so nothing is fetched twice.
 */
export async function canUserBookSpace(
	db: Db,
	userId: string,
	space: Space,
	bookingDate: Date,
	opts?: { group?: SpaceGroup | null; context?: UserAccessContext },
): Promise<AccessCheckResult> {
	const ctx = opts?.context ?? (await resolveUserAccessContext(db, userId));
	const group =
		opts?.group !== undefined
			? opts.group
			: space.groupId
				? await spaceGroupRepository.getById(db, space.groupId)
				: null;
	return evaluateSpaceAccess(space, group, ctx, bookingDate);
}

export async function getSpaceAccessType(
	db: Db,
	userId: string,
	space: Space,
	date: Date,
): Promise<"owner" | "assigned" | "open" | "restricted"> {
	if (space.space_owner?.user_id === userId) return "owner";
	const result = await canUserBookSpace(db, userId, space, date);
	if (!result.allowed) return "restricted";
	return result.accessType === "assignment" ? "assigned" : "open";
}

export type ViewerAccess = Record<string, { allowed: boolean; reason?: string; label?: string }>;

/** The verdict for every space on a floor, from the same rules booking uses. */
export async function floorViewerAccess(
	db: Db,
	placeId: string,
	userId: string,
	date: Date,
): Promise<ViewerAccess> {
	const [spaces, groups, ctx] = await Promise.all([
		spaceRepository.getByPlaceId(db, placeId),
		spaceGroupRepository.getByPlaceId(db, placeId),
		resolveUserAccessContext(db, userId),
	]);
	const groupsById = new Map(groups.map((g) => [g._id, g]));

	const access: ViewerAccess = {};
	const unlabeled: { spaceId: string; ids: string[] }[] = [];
	for (const space of spaces) {
		const group = space.groupId ? (groupsById.get(space.groupId) ?? null) : null;
		const result = evaluateSpaceAccess(space, group, ctx, date);
		access[space._id] = {
			allowed: result.allowed,
			reason: result.reason,
			label: result.restrictionLabel,
		};
		// Denied by an assignment with no label: name the groups and departments.
		if (!result.allowed && !result.restrictionLabel && result.reason?.includes("assigned")) {
			const restricting = getRestrictingAssignments(space, group);
			unlabeled.push({
				spaceId: space._id,
				ids: [
					...restricting.flatMap((a) => a.user_group_ids),
					...restricting.flatMap((a) => a.user_department_ids ?? []),
				],
			});
		}
	}

	if (unlabeled.length > 0) {
		const ids = [...new Set(unlabeled.flatMap((u) => u.ids))];
		const names = await assigneeNames(db, ids, ids);
		for (const entry of unlabeled) {
			const found = entry.ids.map((id) => names.get(id)).filter((n): n is string => Boolean(n));
			const verdict = access[entry.spaceId];
			if (verdict && found.length > 0)
				verdict.label = `Assigned to ${found.slice(0, 2).join(", ")}`;
		}
	}
	return access;
}
