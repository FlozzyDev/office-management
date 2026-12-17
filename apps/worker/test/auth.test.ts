import { eq } from "drizzle-orm";
import { SignJWT, createLocalJWKSet, exportJWK, generateKeyPair } from "jose";
import { describe, expect, it } from "vitest";
import { normalizeTeamDomain, verifyAccessJwt } from "../src/auth/access";
import { roles, users } from "../src/db/schema";
import { OWNER, api, db, json } from "./helpers";

const TEAM = "team.cloudflareaccess.com";
const AUD = "aud-tag-123";

async function keypair() {
	const { publicKey, privateKey } = await generateKeyPair("RS256", { extractable: true });
	const jwk = { ...(await exportJWK(publicKey)), kid: "k1", alg: "RS256" };
	return { privateKey, keys: createLocalJWKSet({ keys: [jwk] }) };
}

function token(
	privateKey: CryptoKey,
	claims: Record<string, unknown> = {},
	opts: { iss?: string; aud?: string; exp?: string } = {},
) {
	return new SignJWT({ email: "Ana@Example.com", ...claims })
		.setProtectedHeader({ alg: "RS256", kid: "k1" })
		.setSubject("sub-1")
		.setIssuer(opts.iss ?? `https://${TEAM}`)
		.setAudience(opts.aud ?? AUD)
		.setIssuedAt()
		.setExpirationTime(opts.exp ?? "5m")
		.sign(privateKey);
}

describe("normalizeTeamDomain", () => {
	it("takes the host from a bare domain, a URL or the key address", () => {
		for (const value of [TEAM, ` https://${TEAM}/ `, `https://${TEAM}/cdn-cgi/access/certs`]) {
			expect(normalizeTeamDomain(value)).toBe(TEAM);
		}
	});
});

describe("verifyAccessJwt", () => {
	it("accepts a valid token and lowercases the email", async () => {
		const { privateKey, keys } = await keypair();
		const identity = await verifyAccessJwt(await token(privateKey), {
			teamDomain: TEAM,
			audience: AUD,
			keys,
		});
		expect(identity).toMatchObject({ email: "ana@example.com", subject: "sub-1" });
	});

	it("accepts the team domain with or without https://", async () => {
		const { privateKey, keys } = await keypair();
		const jwt = await token(privateKey);
		for (const teamDomain of [`https://${TEAM}`, `https://${TEAM}/`, ` ${TEAM} `]) {
			const identity = await verifyAccessJwt(jwt, { teamDomain, audience: AUD, keys });
			expect(identity.email).toBe("ana@example.com");
		}
	});

	it("rejects a token for another application", async () => {
		const { privateKey, keys } = await keypair();
		const jwt = await token(privateKey, {}, { aud: "other-app" });
		await expect(verifyAccessJwt(jwt, { teamDomain: TEAM, audience: AUD, keys })).rejects.toThrow();
	});

	it("rejects a token from another team", async () => {
		const { privateKey, keys } = await keypair();
		const jwt = await token(privateKey, {}, { iss: "https://evil.cloudflareaccess.com" });
		await expect(verifyAccessJwt(jwt, { teamDomain: TEAM, audience: AUD, keys })).rejects.toThrow();
	});

	it("rejects an expired token", async () => {
		const { privateKey, keys } = await keypair();
		const jwt = await token(privateKey, {}, { exp: "-1m" });
		await expect(verifyAccessJwt(jwt, { teamDomain: TEAM, audience: AUD, keys })).rejects.toThrow();
	});

	it("rejects a token signed with another key", async () => {
		const { keys } = await keypair();
		const other = await keypair();
		const jwt = await token(other.privateKey);
		await expect(verifyAccessJwt(jwt, { teamDomain: TEAM, audience: AUD, keys })).rejects.toThrow();
	});

	it("rejects a token without an email", async () => {
		const { privateKey, keys } = await keypair();
		const jwt = await token(privateKey, { email: undefined });
		await expect(verifyAccessJwt(jwt, { teamDomain: TEAM, audience: AUD, keys })).rejects.toThrow();
	});
});

describe("request authentication", () => {
	it("refuses to serve until Access or dev auth is configured", async () => {
		const res = await api("/api/me", { as: null });
		expect(res.status).toBe(503);
		expect(await json(res)).toEqual({ error: "setup_required" });
	});

	it("leaves health and setup status open", async () => {
		expect((await api("/api/health", { as: null })).status).toBe(200);
		const status = await json(await api("/api/setup/status", { as: null }));
		expect(status).toMatchObject({ access: false, owner: true });
	});

	it("requires the Access header once Access is configured, even with dev auth set", async () => {
		const res = await api("/api/me", { env: { ACCESS_AUD: AUD, ACCESS_TEAM_DOMAIN: TEAM } });
		expect(res.status).toBe(401);
	});

	it("rejects a forged Access header", async () => {
		const res = await api("/api/me", {
			env: { ACCESS_AUD: AUD, ACCESS_TEAM_DOMAIN: TEAM },
			headers: { "Cf-Access-Jwt-Assertion": "not.a.token" },
		});
		expect(res.status).toBe(401);
	});

	it("creates the owner on first login with the Owner role", async () => {
		const body = await json(await api("/api/me"));
		expect(body.user.email).toBe(OWNER);
		expect(body.role).toMatchObject({ name: "Owner", isOwner: true });
		expect(body.permissions).toContain("manage_organization");
	});

	it("creates other people with the default role and a readable name", async () => {
		const body = await json(await api("/api/me", { as: "Sam.Lee@Example.com" }));
		expect(body.user).toMatchObject({ email: "sam.lee@example.com", name: "Sam Lee" });
		expect(body.role.name).toBe("Member");
		expect(body.permissions).not.toContain("manage_users");
	});

	it("does not create a second row on later logins", async () => {
		await api("/api/me", { as: "sam@example.com" });
		await api("/api/me", { as: "SAM@example.com" });
		const rows = await db.select().from(users).where(eq(users.email, "sam@example.com"));
		expect(rows).toHaveLength(1);
		expect(rows[0]?.directorySource).toBe("access");
	});

	it("blocks a suspended user", async () => {
		await api("/api/me", { as: "sam@example.com" });
		await db.update(users).set({ status: "suspended" }).where(eq(users.email, "sam@example.com"));
		const res = await api("/api/me", { as: "sam@example.com" });
		expect(res.status).toBe(403);
		expect(await json(res)).toEqual({ error: "account_suspended" });
	});

	it("seeds exactly one owner role and one default role", async () => {
		await api("/api/me");
		const all = await db.select().from(roles);
		expect(all.filter((r) => r.isOwner)).toHaveLength(1);
		expect(all.filter((r) => r.isDefault)).toHaveLength(1);
	});
});

describe("first sign-in", () => {
	it("loads the map art when the owner first signs in", async () => {
		const { objectTemplates, iconTemplates } = await import("../src/db/schema");
		expect(await db.select().from(objectTemplates)).toHaveLength(0);
		await api("/api/me", { as: "someone@example.com" });
		expect(await db.select().from(objectTemplates)).toHaveLength(0);
		await api("/api/me");
		expect((await db.select().from(objectTemplates)).length).toBeGreaterThan(0);
		expect((await db.select().from(iconTemplates)).length).toBeGreaterThan(0);
	});
});
