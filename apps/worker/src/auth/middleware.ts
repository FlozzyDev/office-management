import type { Permission } from "@app/core-domain";
import { and, desc, eq, ne, sql } from "drizzle-orm";
import { createMiddleware } from "hono/factory";
import type { AppEnv } from "../app";
import { type Db, createDb } from "../db";
import { ensureBaseData } from "../db/bootstrap";
import { syncLibrary } from "../db/library";
import { objectTemplates, roles, users } from "../db/schema";
import type { Env } from "../env";
import { HttpError, forbidden } from "../lib/errors";
import { type AccessIdentity, verifyAccessJwt } from "./access";

export type UserRow = typeof users.$inferSelect;
export type RoleRow = typeof roles.$inferSelect;

export interface Actor {
	user: UserRow;
	role: RoleRow | null;
	permissions: ReadonlySet<Permission>;
}

const LOGIN_STAMP_INTERVAL_MS = 60 * 60 * 1000;

export function accessConfigured(env: Env): boolean {
	return Boolean(env.ACCESS_AUD && env.ACCESS_TEAM_DOMAIN);
}

function isLocal(url: string): boolean {
	const host = new URL(url).hostname;
	return host === "localhost" || host === "127.0.0.1";
}

async function identify(req: Request, env: Env): Promise<AccessIdentity> {
	if (accessConfigured(env)) {
		const token = req.headers.get("Cf-Access-Jwt-Assertion");
		if (!token) throw new HttpError(401, "Not authenticated");
		try {
			return await verifyAccessJwt(token, {
				teamDomain: env.ACCESS_TEAM_DOMAIN,
				audience: env.ACCESS_AUD,
			});
		} catch {
			throw new HttpError(401, "Not authenticated");
		}
	}
	// Local development only: no Access in front, so trust a configured email.
	if (env.DEV_AUTH_EMAIL && isLocal(req.url)) {
		const email = env.DEV_AUTH_EMAIL.trim().toLowerCase();
		return { email, subject: `dev:${email}` };
	}
	throw new HttpError(503, "setup_required");
}

function displayName(identity: AccessIdentity): string {
	if (identity.name) return identity.name;
	const local = identity.email.split("@")[0] ?? identity.email;
	return local
		.split(/[._-]+/)
		.filter(Boolean)
		.map((part) => part.charAt(0).toUpperCase() + part.slice(1))
		.join(" ");
}

async function findRole(db: Db, kind: "owner" | "default"): Promise<RoleRow | undefined> {
	const where = kind === "owner" ? eq(roles.isOwner, true) : eq(roles.isDefault, true);
	let [role] = await db.select().from(roles).where(where).limit(1);
	if (!role) {
		await ensureBaseData(db);
		[role] = await db.select().from(roles).where(where).limit(1);
	}
	return role;
}

/** Finds the user for an Access identity, creating it on first login. */
export async function resolveUser(db: Db, env: Env, identity: AccessIdentity): Promise<UserRow> {
	const isOwnerEmail =
		Boolean(env.OWNER_EMAIL) && identity.email === env.OWNER_EMAIL.trim().toLowerCase();
	const [existing] = await db
		.select()
		.from(users)
		.where(eq(users.email, identity.email))
		.orderBy(sql`${users.status} = 'deleted'`, desc(users.deletedAt))
		.limit(1);

	// A deleted user stays out until an admin brings the account back.
	if (existing?.status === "deleted") return existing;

	if (existing) {
		const patch: Partial<typeof users.$inferInsert> = {};
		const now = new Date();
		if (
			!existing.lastLoginAt ||
			now.getTime() - existing.lastLoginAt.getTime() > LOGIN_STAMP_INTERVAL_MS
		) {
			patch.lastLoginAt = now;
		}
		if (!existing.accessSubject) patch.accessSubject = identity.subject;
		if (!existing.joinedAt) patch.joinedAt = now;
		if (isOwnerEmail) {
			const owner = await findRole(db, "owner");
			if (owner && existing.roleId !== owner.id) patch.roleId = owner.id;
		}
		if (Object.keys(patch).length === 0) return existing;
		const [updated] = await db
			.update(users)
			.set(patch)
			.where(eq(users.id, existing.id))
			.returning();
		return updated ?? existing;
	}

	const role = await findRole(db, isOwnerEmail ? "owner" : "default");
	// The owner's first sign-in loads the map art, so a new install is usable
	// without any setup calls.
	if (isOwnerEmail) {
		const [anyTemplate] = await db
			.select({ id: objectTemplates.id })
			.from(objectTemplates)
			.limit(1);
		if (!anyTemplate) await syncLibrary(db);
	}
	const now = new Date();
	const [created] = await db
		.insert(users)
		.values({
			email: identity.email,
			accessSubject: identity.subject,
			name: displayName(identity),
			directorySource: "access",
			roleId: role?.id,
			joinedAt: now,
			lastLoginAt: now,
		})
		.onConflictDoNothing()
		.returning();
	if (created) return created;
	// Two first requests raced; the other one created the row.
	const [winner] = await db
		.select()
		.from(users)
		.where(and(eq(users.email, identity.email), ne(users.status, "deleted")))
		.limit(1);
	if (!winner) throw new HttpError(500, "Could not create user");
	return winner;
}

export const authenticate = createMiddleware<AppEnv>(async (c, next) => {
	const db = createDb(c.env.DB);
	c.set("db", db);
	const identity = await identify(c.req.raw, c.env);
	const user = await resolveUser(db, c.env, identity);
	if (user.status !== "active") throw forbidden("account_suspended");
	const [role] = user.roleId
		? await db.select().from(roles).where(eq(roles.id, user.roleId)).limit(1)
		: [];
	c.set("actor", {
		user,
		role: role ?? null,
		permissions: new Set((role?.permissions ?? []) as Permission[]),
	});
	await next();
});

/** Route guard. Every route that is not open to all members declares one. */
export function can(...needed: Permission[]) {
	return createMiddleware<AppEnv>(async (c, next) => {
		const { permissions } = c.get("actor");
		for (const permission of needed) {
			if (!permissions.has(permission)) throw forbidden();
		}
		await next();
	});
}

/** Route guard for reads that either of several permissions allows. */
export function canAny(...allowed: Permission[]) {
	return createMiddleware<AppEnv>(async (c, next) => {
		const { permissions } = c.get("actor");
		if (!allowed.some((permission) => permissions.has(permission))) throw forbidden();
		await next();
	});
}

export function hasPermission(actor: Actor, permission: Permission): boolean {
	return actor.permissions.has(permission);
}
