import { SignJWT, importPKCS8 } from "jose";

const TOKEN_URL = "https://oauth2.googleapis.com/token";
export const CALENDAR_SCOPE = "https://www.googleapis.com/auth/calendar";
export const ROOMS_SCOPE =
	"https://www.googleapis.com/auth/admin.directory.resource.calendar.readonly";

export interface ServiceAccountKey {
	client_email: string;
	private_key: string;
	token_uri?: string;
}

export type FetchFn = (input: string, init?: RequestInit) => Promise<Response>;

export function parseServiceAccountKey(raw: string): ServiceAccountKey {
	let key: Partial<ServiceAccountKey>;
	try {
		key = JSON.parse(raw);
	} catch {
		throw new Error("GOOGLE_SA_KEY is not valid JSON");
	}
	if (!key.client_email || !key.private_key)
		throw new Error("GOOGLE_SA_KEY is missing client_email or private_key");
	return key as ServiceAccountKey;
}

interface CachedToken {
	token: string;
	expiresAt: number;
}

const cache = new Map<string, CachedToken>();

/**
 * Gets an access token for the service account acting as `subject` (domain-wide
 * delegation). Tokens last an hour and are reused until a minute before expiry.
 */
export async function getAccessToken(
	key: ServiceAccountKey,
	subject: string,
	fetchFn: FetchFn = fetch,
	now: number = Date.now(),
	scope: string = CALENDAR_SCOPE,
): Promise<string> {
	const cacheKey = `${key.client_email}|${subject}|${scope}`;
	const cached = cache.get(cacheKey);
	if (cached && cached.expiresAt - 60_000 > now) return cached.token;

	const tokenUrl = key.token_uri ?? TOKEN_URL;
	const privateKey = await importPKCS8(key.private_key, "RS256");
	const iat = Math.floor(now / 1000);
	const assertion = await new SignJWT({ scope })
		.setProtectedHeader({ alg: "RS256", typ: "JWT" })
		.setIssuer(key.client_email)
		.setSubject(subject)
		.setAudience(tokenUrl)
		.setIssuedAt(iat)
		.setExpirationTime(iat + 3600)
		.sign(privateKey);

	const res = await fetchFn(tokenUrl, {
		method: "POST",
		headers: { "content-type": "application/x-www-form-urlencoded" },
		body: new URLSearchParams({
			grant_type: "urn:ietf:params:oauth:grant-type:jwt-bearer",
			assertion,
		}).toString(),
	});
	if (!res.ok)
		throw new GoogleApiError(res.status, `Google token request failed: ${await res.text()}`);
	const data = (await res.json()) as { access_token: string; expires_in: number };
	cache.set(cacheKey, { token: data.access_token, expiresAt: now + data.expires_in * 1000 });
	return data.access_token;
}

export function clearTokenCache(): void {
	cache.clear();
}

export class GoogleApiError extends Error {
	constructor(
		readonly status: number,
		message: string,
	) {
		super(message);
	}

	/** Worth trying again later: rate limits and server errors. */
	get retryable(): boolean {
		return (
			this.status === 429 ||
			this.status >= 500 ||
			(this.status === 403 && /rateLimitExceeded|userRateLimitExceeded/.test(this.message))
		);
	}
}
