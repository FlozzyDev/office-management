import {
	type Assignment,
	type Space,
	type SpaceGroup,
	isAssignmentOverrideActive,
	isSpaceOwnerRestricted,
} from "@app/core-domain";

export interface AccessCheckResult {
	allowed: boolean;
	reason?: string;
	accessType?: "owner" | "assignment" | "open";
	/** Label of the restricting assignment, for display */
	restrictionLabel?: string;
}

export interface UserAccessContext {
	userId: string;
	groupIds: string[];
	/** The user's department and all its ancestors */
	departmentIds: string[];
}

function matchesAssignment(
	ctx: UserAccessContext,
	assignments: Assignment[],
	bookingDate: Date,
): boolean {
	for (const assignment of assignments) {
		if (assignment.start_date && bookingDate < assignment.start_date) continue;
		if (assignment.end_date && bookingDate > assignment.end_date) continue;
		if (assignment.user_ids.includes(ctx.userId)) return true;
		if (assignment.user_group_ids.some((id) => ctx.groupIds.includes(id))) return true;
		if ((assignment.user_department_ids ?? []).some((id) => ctx.departmentIds.includes(id)))
			return true;
	}
	return false;
}

/**
 * The assignments that gate booking: the space's own when its restrict flag
 * is on, plus its group's when the group's flag is on.
 */
export function getRestrictingAssignments(space: Space, group: SpaceGroup | null): Assignment[] {
	return [
		...(space.restrict_to_assignments ? space.assignments : []),
		...(group?.restrict_to_assignments ? (group.assignments ?? []) : []),
	];
}

/**
 * Whether a user may book a space on a date. In order: the space must be
 * reservable and active; an owner restriction admits only the owner; an
 * active override replaces all base assignments; restricting assignments of
 * the space and its group admit their members; otherwise the space is open.
 */
export function evaluateSpaceAccess(
	space: Space,
	group: SpaceGroup | null,
	ctx: UserAccessContext,
	bookingDate: Date,
): AccessCheckResult {
	if (!space.is_reservable) return { allowed: false, reason: "This space is not reservable" };
	if (!space.is_active) return { allowed: false, reason: "This space is not active" };

	if (isSpaceOwnerRestricted(space, bookingDate)) {
		if (space.space_owner?.user_id === ctx.userId) return { allowed: true, accessType: "owner" };
		return { allowed: false, reason: "This space is assigned to another user" };
	}

	if (isAssignmentOverrideActive(space, bookingDate) && space.assignment_override) {
		const override = space.assignment_override;
		if (matchesAssignment(ctx, override.assignments, bookingDate))
			return { allowed: true, accessType: "assignment" };
		if (override.assignments.length > 0) {
			return {
				allowed: false,
				reason: override.label || "Access restricted during override period",
				restrictionLabel: override.label,
			};
		}
	}

	const restricting = getRestrictingAssignments(space, group);
	if (restricting.length > 0) {
		if (matchesAssignment(ctx, restricting, bookingDate))
			return { allowed: true, accessType: "assignment" };
		return {
			allowed: false,
			reason: "You are not assigned to this space",
			restrictionLabel: restricting.find((a) => a.label)?.label,
		};
	}

	return { allowed: true, accessType: "open" };
}
