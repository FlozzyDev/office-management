/**
 * QR Token Management
 *
 * Stateless HMAC-SHA256 signed tokens for QR code check-in.
 * Tokens encode space identity + version for revocation support.
 *
 * Format: base64url(payload).base64url(signature)
 */

export interface QRTokenPayload {
	orgId: string;
	resourceId: string;
	resourceType: "space" | "building";
	issuedAt: number;
	expiresAt: number;
	version: number;
}

/** 1 year in seconds */
const DEFAULT_EXPIRY_SECONDS = 365 * 24 * 60 * 60;

function toBase64url(bytes: Uint8Array): string {
	let binary = "";
	for (const b of bytes) binary += String.fromCharCode(b);
	return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=/g, "");
}

function base64urlEncode(data: string): string {
	return toBase64url(new TextEncoder().encode(data));
}

function base64urlDecode(data: string): string {
	const padded = data + "=".repeat((4 - (data.length % 4)) % 4);
	const binary = atob(padded.replace(/-/g, "+").replace(/_/g, "/"));
	const bytes = Uint8Array.from(binary, (ch) => ch.charCodeAt(0));
	return new TextDecoder().decode(bytes);
}

/**
 * Create HMAC-SHA256 signature
 */
async function sign(data: string, secret: string): Promise<string> {
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
	return toBase64url(new Uint8Array(signature));
}

/**
 * Verify HMAC-SHA256 signature using constant-time comparison
 */
async function verify(data: string, signature: string, secret: string): Promise<boolean> {
	const expectedSignature = await sign(data, secret);
	if (signature.length !== expectedSignature.length) return false;

	// Constant-time comparison
	let mismatch = 0;
	for (let i = 0; i < signature.length; i++) {
		mismatch |= signature.charCodeAt(i) ^ expectedSignature.charCodeAt(i);
	}
	return mismatch === 0;
}

/**
 * Generate a signed QR token for a space.
 *
 * @param params - Space identity + version
 * @param secret - HMAC signing secret (read from env at call time, not module-level)
 * @returns Signed token string: base64url(payload).base64url(signature)
 */
export async function generateQRToken(
	params: {
		orgId: string;
		resourceId: string;
		version: number;
		resourceType?: "space" | "building";
	},
	secret: string,
): Promise<string> {
	const now = Math.floor(Date.now() / 1000);
	const payload: QRTokenPayload = {
		orgId: params.orgId,
		resourceId: params.resourceId,
		resourceType: params.resourceType ?? "space",
		issuedAt: now,
		expiresAt: now + DEFAULT_EXPIRY_SECONDS,
		version: params.version,
	};

	const encodedPayload = base64urlEncode(JSON.stringify(payload));
	const signature = await sign(encodedPayload, secret);
	return `${encodedPayload}.${signature}`;
}

/**
 * Verify and decode a QR token.
 *
 * @param token - The signed token string
 * @param secret - HMAC signing secret
 * @returns Decoded payload if valid, null if invalid/expired/tampered
 */
export async function verifyQRToken(token: string, secret: string): Promise<QRTokenPayload | null> {
	try {
		const parts = token.split(".");
		if (parts.length !== 2) return null;

		const [encodedPayload, signature] = parts;
		if (!encodedPayload || !signature) return null;

		const isValid = await verify(encodedPayload, signature, secret);
		if (!isValid) return null;

		const payload = JSON.parse(base64urlDecode(encodedPayload)) as QRTokenPayload;

		// Validate required fields
		if (
			!payload.orgId ||
			!payload.resourceId ||
			!payload.resourceType ||
			typeof payload.version !== "number"
		) {
			return null;
		}

		// Check expiration
		const now = Math.floor(Date.now() / 1000);
		if (payload.expiresAt < now) return null;

		return payload;
	} catch {
		return null;
	}
}

/**
 * Generate a human-readable short code for manual entry fallback.
 *
 * Deterministic: derived from HMAC-SHA256(orgId|resourceId|version, secret),
 * NOT from the token (tokens embed issuedAt, so a token-derived code would
 * change on every generation and could never be matched later). The code is
 * stable until the space's qr_version is bumped (QR regeneration), which
 * invalidates it together with the printed QR.
 *
 * @returns 8-character uppercase hex code
 */
export async function generateShortCode(
	params: { orgId: string; resourceId: string; version: number },
	secret: string,
): Promise<string> {
	const encoder = new TextEncoder();
	const key = await crypto.subtle.importKey(
		"raw",
		encoder.encode(secret),
		{ name: "HMAC", hash: "SHA-256" },
		false,
		["sign"],
	);
	const data = `${params.orgId}|${params.resourceId}|${params.version}`;
	const mac = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
	const hex = Array.from(new Uint8Array(mac))
		.map((b) => b.toString(16).padStart(2, "0"))
		.join("");
	return hex.slice(-8).toUpperCase();
}
