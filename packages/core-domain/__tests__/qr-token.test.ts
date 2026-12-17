import { describe, expect, it } from "vitest";
import { generateQRToken, generateShortCode, verifyQRToken } from "../qr-token";

const TEST_SECRET = "test-secret-key-that-is-long-enough-for-hmac-sha256";

describe("QR Token", () => {
	describe("generateQRToken", () => {
		it("should generate a token with valid format (payload.signature)", async () => {
			const token = await generateQRToken(
				{ orgId: "org-1", resourceId: "space-1", version: 0 },
				TEST_SECRET,
			);

			expect(token).toBeDefined();
			const parts = token.split(".");
			expect(parts).toHaveLength(2);
			expect(parts[0]?.length).toBeGreaterThan(0);
			expect(parts[1]?.length).toBeGreaterThan(0);
		});

		it("should embed the correct payload fields", async () => {
			const token = await generateQRToken(
				{ orgId: "org-123", resourceId: "space-456", version: 3 },
				TEST_SECRET,
			);

			const payload = await verifyQRToken(token, TEST_SECRET);
			expect(payload).not.toBeNull();
			expect(payload?.orgId).toBe("org-123");
			expect(payload?.resourceId).toBe("space-456");
			expect(payload?.resourceType).toBe("space");
			expect(payload?.version).toBe(3);
			expect(payload?.issuedAt).toBeTypeOf("number");
			expect(payload?.expiresAt).toBeGreaterThan(payload?.issuedAt ?? 0);
		});

		it("should set expiry ~1 year from now", async () => {
			const before = Math.floor(Date.now() / 1000);
			const token = await generateQRToken(
				{ orgId: "org-1", resourceId: "space-1", version: 0 },
				TEST_SECRET,
			);
			const after = Math.floor(Date.now() / 1000);

			const payload = await verifyQRToken(token, TEST_SECRET);
			expect(payload).not.toBeNull();

			const oneYearInSeconds = 365 * 24 * 60 * 60;
			// expiresAt should be within the test window + 1 year
			expect(payload?.expiresAt).toBeGreaterThanOrEqual(before + oneYearInSeconds);
			expect(payload?.expiresAt).toBeLessThanOrEqual(after + oneYearInSeconds);
		});
	});

	describe("verifyQRToken", () => {
		it("should verify a valid token", async () => {
			const token = await generateQRToken(
				{ orgId: "org-1", resourceId: "space-1", version: 0 },
				TEST_SECRET,
			);

			const payload = await verifyQRToken(token, TEST_SECRET);
			expect(payload).not.toBeNull();
			expect(payload?.orgId).toBe("org-1");
		});

		it("should reject a token with wrong secret", async () => {
			const token = await generateQRToken(
				{ orgId: "org-1", resourceId: "space-1", version: 0 },
				TEST_SECRET,
			);

			const payload = await verifyQRToken(token, "wrong-secret");
			expect(payload).toBeNull();
		});

		it("should reject a tampered payload", async () => {
			const token = await generateQRToken(
				{ orgId: "org-1", resourceId: "space-1", version: 0 },
				TEST_SECRET,
			);

			// Tamper with the payload part (first segment)
			const parts = token.split(".");
			// Modify a character in the payload
			const tampered = `X${parts[0]?.slice(1)}.${parts[1]}`;
			const payload = await verifyQRToken(tampered, TEST_SECRET);
			expect(payload).toBeNull();
		});

		it("should reject an expired token", async () => {
			// Manually craft a token with past expiry
			const expiredPayload = {
				orgId: "org-1",
				resourceId: "space-1",
				resourceType: "space" as const,
				issuedAt: Math.floor(Date.now() / 1000) - 7200,
				expiresAt: Math.floor(Date.now() / 1000) - 3600, // Expired 1 hour ago
				version: 0,
			};

			const encodedPayload = Buffer.from(JSON.stringify(expiredPayload))
				.toString("base64")
				.replace(/\+/g, "-")
				.replace(/\//g, "_")
				.replace(/=/g, "");

			// Sign it properly
			const encoder = new TextEncoder();
			const key = await crypto.subtle.importKey(
				"raw",
				encoder.encode(TEST_SECRET),
				{ name: "HMAC", hash: "SHA-256" },
				false,
				["sign"],
			);
			const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(encodedPayload));
			const signature = Buffer.from(sig)
				.toString("base64")
				.replace(/\+/g, "-")
				.replace(/\//g, "_")
				.replace(/=/g, "");

			const expiredToken = `${encodedPayload}.${signature}`;
			const result = await verifyQRToken(expiredToken, TEST_SECRET);
			expect(result).toBeNull();
		});

		it("should reject malformed tokens", async () => {
			expect(await verifyQRToken("", TEST_SECRET)).toBeNull();
			expect(await verifyQRToken("invalid", TEST_SECRET)).toBeNull();
			expect(await verifyQRToken("only.two.three.parts", TEST_SECRET)).toBeNull();
			expect(await verifyQRToken("a.b.c", TEST_SECRET)).toBeNull();
		});

		it("should reject a token missing required fields", async () => {
			const incompletePayload = { orgId: "org-1" }; // Missing resourceId, etc.

			const encodedPayload = Buffer.from(JSON.stringify(incompletePayload))
				.toString("base64")
				.replace(/\+/g, "-")
				.replace(/\//g, "_")
				.replace(/=/g, "");

			const encoder = new TextEncoder();
			const key = await crypto.subtle.importKey(
				"raw",
				encoder.encode(TEST_SECRET),
				{ name: "HMAC", hash: "SHA-256" },
				false,
				["sign"],
			);
			const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(encodedPayload));
			const signature = Buffer.from(sig)
				.toString("base64")
				.replace(/\+/g, "-")
				.replace(/\//g, "_")
				.replace(/=/g, "");

			const incompleteToken = `${encodedPayload}.${signature}`;
			const result = await verifyQRToken(incompleteToken, TEST_SECRET);
			expect(result).toBeNull();
		});
	});

	describe("generateShortCode", () => {
		it("should generate an 8-character uppercase hex code", async () => {
			const shortCode = await generateShortCode(
				{ orgId: "org-1", resourceId: "space-1", version: 0 },
				TEST_SECRET,
			);
			expect(shortCode).toHaveLength(8);
			expect(shortCode).toMatch(/^[0-9A-F]{8}$/);
		});

		it("should be STABLE across calls (printed codes must stay valid)", async () => {
			// Deterministic by construction — unlike the old token-derived code,
			// which changed on every token generation (issuedAt in the payload)
			const code1 = await generateShortCode(
				{ orgId: "org-1", resourceId: "space-1", version: 0 },
				TEST_SECRET,
			);
			const code2 = await generateShortCode(
				{ orgId: "org-1", resourceId: "space-1", version: 0 },
				TEST_SECRET,
			);
			expect(code1).toBe(code2);
		});

		it("should produce different codes for different spaces", async () => {
			const code1 = await generateShortCode(
				{ orgId: "org-1", resourceId: "space-1", version: 0 },
				TEST_SECRET,
			);
			const code2 = await generateShortCode(
				{ orgId: "org-1", resourceId: "space-2", version: 0 },
				TEST_SECRET,
			);
			expect(code1).not.toBe(code2);
		});

		it("should produce different codes for different versions (regeneration revokes)", async () => {
			const code1 = await generateShortCode(
				{ orgId: "org-1", resourceId: "space-1", version: 0 },
				TEST_SECRET,
			);
			const code2 = await generateShortCode(
				{ orgId: "org-1", resourceId: "space-1", version: 1 },
				TEST_SECRET,
			);
			expect(code1).not.toBe(code2);
		});
	});

	describe("version-based revocation", () => {
		it("should verify tokens with matching version", async () => {
			const token = await generateQRToken(
				{ orgId: "org-1", resourceId: "space-1", version: 5 },
				TEST_SECRET,
			);

			const payload = await verifyQRToken(token, TEST_SECRET);
			expect(payload?.version).toBe(5);
		});

		it("should cryptographically verify but produce different tokens per version", async () => {
			const token0 = await generateQRToken(
				{ orgId: "org-1", resourceId: "space-1", version: 0 },
				TEST_SECRET,
			);
			const token1 = await generateQRToken(
				{ orgId: "org-1", resourceId: "space-1", version: 1 },
				TEST_SECRET,
			);

			// Both verify
			const payload0 = await verifyQRToken(token0, TEST_SECRET);
			const payload1 = await verifyQRToken(token1, TEST_SECRET);
			expect(payload0).not.toBeNull();
			expect(payload1).not.toBeNull();

			// But have different versions (service layer does version matching)
			expect(payload0?.version).toBe(0);
			expect(payload1?.version).toBe(1);

			// And different tokens
			expect(token0).not.toBe(token1);
		});
	});
});
