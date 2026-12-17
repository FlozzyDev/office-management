import { Hono } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import { z } from "zod";
import type { AppEnv } from "../app";
import { audit } from "../lib/audit";
import { body } from "../lib/validate";
import { reservationErrorHandler } from "../services/reservations/errors";
import {
	checkInViaQR,
	checkInViaQRWithReservation,
	lookupShortCode,
	verifyQRTokenInfo,
} from "../services/reservations/qr-check-in";
import { bookingDeps } from "./reservations";

// Every route here is open to signed-in users: scanning a code checks the
// caller in to their own booking of that space, nobody else's.
export const qrCheckinRoutes = new Hono<AppEnv>();
qrCheckinRoutes.onError(reservationErrorHandler);

function verifyStatus(code: string | undefined): ContentfulStatusCode {
	if (code === "QR_TOKEN_INVALID" || code === "QR_TOKEN_REVOKED") return 400;
	if (code === "QR_ORG_MISMATCH") return 403;
	if (code === "QR_NO_RESERVATION") return 404;
	if (code === "QR_SERVICE_UNAVAILABLE") return 503;
	return 422;
}

qrCheckinRoutes.post("/verify", async (c) => {
	const { token } = await body(c, z.object({ token: z.string() }));
	const result = await checkInViaQR(bookingDeps(c), c.get("actor"), token);
	if (!result.success) {
		if (result.error?.code === "QR_MULTIPLE_RESERVATIONS") {
			return c.json({
				success: false,
				disambiguate: result.disambiguate,
				spaceInfo: result.spaceInfo,
				error: result.error,
			});
		}
		return c.json(
			{
				error: result.error,
				spaceInfo: result.spaceInfo,
				reservationSummary: result.reservationSummary,
				checkInOpensAt: result.checkInOpensAt,
			},
			verifyStatus(result.error?.code),
		);
	}
	await audit(c, {
		action: "reservation.checked_in",
		category: "reservations",
		resource: { type: "reservation", id: result.reservation?._id },
		reason: "qr_check_in",
	});
	return c.json({
		success: true,
		checked_in_at: result.reservation?.checked_in_at,
		spaceInfo: result.spaceInfo,
	});
});

qrCheckinRoutes.post("/verify-select", async (c) => {
	const input = await body(
		c,
		z.object({
			token: z.string(),
			reservationId: z.string(),
			occurrenceDate: z.string().optional(),
		}),
	);
	const result = await checkInViaQRWithReservation(
		bookingDeps(c),
		c.get("actor"),
		input.token,
		input.reservationId,
	);
	if (!result.success) {
		return c.json(
			{
				error: result.error,
				spaceInfo: result.spaceInfo,
				reservationSummary: result.reservationSummary,
				checkInOpensAt: result.checkInOpensAt,
			},
			422,
		);
	}
	await audit(c, {
		action: "reservation.checked_in",
		category: "reservations",
		resource: { type: "reservation", id: input.reservationId },
		reason: "qr_check_in",
	});
	return c.json({
		success: true,
		checked_in_at: result.reservation?.checked_in_at,
		spaceInfo: result.spaceInfo,
	});
});

qrCheckinRoutes.post("/info", async (c) => {
	const { token } = await body(c, z.object({ token: z.string() }));
	const result = await verifyQRTokenInfo(c.get("db"), c.env.QR_SIGNING_SECRET, token);
	if (!result.valid) return c.json({ error: result.error }, 400);
	return c.json({ valid: true, spaceInfo: result.spaceInfo });
});

qrCheckinRoutes.post("/short-code", async (c) => {
	const { shortCode } = await body(c, z.object({ shortCode: z.string().min(4).max(16) }));
	const result = await lookupShortCode(c.get("db"), c.env.QR_SIGNING_SECRET, shortCode);
	if (!result.valid) return c.json({ error: result.error }, 400);
	return c.json({ valid: true, token: result.token });
});
