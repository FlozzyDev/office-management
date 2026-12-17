import { type Permission, type Role, canAssignRole } from "@app/core-domain";
import type { Actor } from "../auth/middleware";

/**
 * Whether the actor may give someone this role. Two rules, both must hold:
 * the role ranks below the actor's own (the Owner may assign any role), and
 * it grants nothing the actor does not have.
 */
export function mayAssignRole(actor: Actor, target: Pick<Role, "name" | "permissions">): boolean {
	if (!actor.role) return false;
	if (actor.role.isOwner) return true;
	if (!canAssignRole(actor.role.name, target.name)) return false;
	return target.permissions.every((p) => actor.permissions.has(p as Permission));
}

/** Whether every permission in the list is one the actor holds. */
export function holdsAll(actor: Actor, permissions: readonly string[]): boolean {
	return permissions.every((p) => actor.permissions.has(p as Permission));
}
