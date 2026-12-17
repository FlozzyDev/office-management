import { eq } from "drizzle-orm";
import { roles, users } from "../src/db/schema";
import { api, db, json } from "./helpers";

export const ADMIN = "admin@example.com";
export const MANAGER = "manager@example.com";
export const MEMBER = "member@example.com";
export const VISITOR = "visitor@example.com";

export async function roleId(name: string): Promise<string> {
	const [role] = await db.select().from(roles).where(eq(roles.name, name)).limit(1);
	if (!role) throw new Error(`No role ${name}`);
	return role.id;
}

/** Signs the user in once (creating the row), then gives them the role. */
export async function seedUserWithRole(email: string, role: string): Promise<string> {
	const me = await json(await api("/api/me", { as: email }));
	await db
		.update(users)
		.set({ roleId: await roleId(role) })
		.where(eq(users.id, me.user._id));
	return me.user._id;
}

export interface People {
	owner: string;
	admin: string;
	manager: string;
	member: string;
	visitor: string;
}

/** One user for each system role. */
export async function seedPeople(): Promise<People> {
	const owner = (await json(await api("/api/me"))).user._id;
	return {
		owner,
		admin: await seedUserWithRole(ADMIN, "Organization Admin"),
		manager: await seedUserWithRole(MANAGER, "Site Manager"),
		member: await seedUserWithRole(MEMBER, "Member"),
		visitor: await seedUserWithRole(VISITOR, "Visitor"),
	};
}

export function png(name = "a.png"): FormData {
	const bytes = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
	const form = new FormData();
	form.set("file", new File([bytes], name, { type: "image/png" }));
	return form;
}
