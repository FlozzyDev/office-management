import type { UserDepartment } from "@/lib/api";

/**
 * Department hierarchy helpers.
 *
 * Assigning a department covers its sub-departments' members (the server
 * matches ancestors — see api access-control.service). These helpers make
 * that coverage VISIBLE in the UI instead of a vague footnote.
 */

/** Map of departmentId → all transitive sub-departments (via parentId chains). */
export function getDepartmentDescendants(
	departments: UserDepartment[],
): Map<string, UserDepartment[]> {
	const childrenByParent = new Map<string, UserDepartment[]>();
	for (const dept of departments) {
		if (!dept.parentId) continue;
		const siblings = childrenByParent.get(dept.parentId) ?? [];
		siblings.push(dept);
		childrenByParent.set(dept.parentId, siblings);
	}

	const result = new Map<string, UserDepartment[]>();
	const collect = (id: string): UserDepartment[] => {
		const cached = result.get(id);
		if (cached) return cached;
		const direct = childrenByParent.get(id) ?? [];
		const all = direct.flatMap((child) => [child, ...collect(child._id)]);
		result.set(id, all);
		return all;
	};
	for (const dept of departments) collect(dept._id);
	return result;
}

/** First ancestor of `dept` whose id is in `assignedIds`, or null. */
export function findCoveringAncestor(
	dept: UserDepartment,
	assignedIds: ReadonlySet<string>,
	deptsById: ReadonlyMap<string, UserDepartment>,
): UserDepartment | null {
	let parentId = dept.parentId ?? null;
	while (parentId) {
		const parent = deptsById.get(parentId);
		if (!parent) return null;
		if (assignedIds.has(parent._id)) return parent;
		parentId = parent.parentId ?? null;
	}
	return null;
}

/** "Includes Design, QA" / "Includes Design, QA +2 more" / null when leaf. */
export function formatIncludedSubDepartments(subs: UserDepartment[]): string | null {
	if (subs.length === 0) return null;
	const names = subs.map((s) => s.name);
	const shown = names.slice(0, 3).join(", ");
	return names.length > 3 ? `Includes ${shown} +${names.length - 3} more` : `Includes ${shown}`;
}
