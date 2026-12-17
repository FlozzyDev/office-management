import { type JWTVerifyGetKey, createRemoteJWKSet, jwtVerify } from "jose";

export interface AccessIdentity {
	email: string;
	subject: string;
	name?: string;
}

const keySets = new Map<string, JWTVerifyGetKey>();

function remoteKeys(teamDomain: string): JWTVerifyGetKey {
	let keys = keySets.get(teamDomain);
	if (!keys) {
		keys = createRemoteJWKSet(new URL(`https://${teamDomain}/cdn-cgi/access/certs`));
		keySets.set(teamDomain, keys);
	}
	return keys;
}

/**
 * Accepts "team.cloudflareaccess.com", "https://team.cloudflareaccess.com/"
 * or the team's key address ("https://team.cloudflareaccess.com/cdn-cgi/access/certs").
 */
export function normalizeTeamDomain(value: string): string {
	return value
		.trim()
		.replace(/^https?:\/\//, "")
		.replace(/\/.*$/, "");
}

/**
 * Verifies the JWT Cloudflare Access puts on every request
 * (`Cf-Access-Jwt-Assertion`). Throws when the token is missing a claim,
 * expired, signed by another team or meant for another application.
 */
export async function verifyAccessJwt(
	token: string,
	opts: { teamDomain: string; audience: string; keys?: JWTVerifyGetKey },
): Promise<AccessIdentity> {
	const teamDomain = normalizeTeamDomain(opts.teamDomain);
	const { payload } = await jwtVerify(token, opts.keys ?? remoteKeys(teamDomain), {
		issuer: `https://${teamDomain}`,
		audience: opts.audience,
		algorithms: ["RS256"],
	});
	const email = typeof payload.email === "string" ? payload.email.trim().toLowerCase() : "";
	if (!email || !payload.sub) throw new Error("Access token has no email");
	return {
		email,
		subject: payload.sub,
		name: typeof payload.name === "string" ? payload.name : undefined,
	};
}
