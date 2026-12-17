import type { Context } from "hono";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { AppEnv } from "../../app";
import { HttpError } from "../../lib/errors";

const STATUS: Record<string, ContentfulStatusCode> = {
	RESERVATION_NOT_FOUND: 404,
	SPACE_NOT_FOUND: 404,
	SPACE_TYPE_NOT_FOUND: 404,
	USER_NOT_FOUND: 404,
	DELEGATE_PERMISSION_DENIED: 403,
	ORGANIZER_NOT_ACTIVE: 403,
	ACCESS_DENIED: 403,
	EDIT_PERMISSION_DENIED: 403,
	CANCEL_PERMISSION_DENIED: 403,
	CHECK_IN_PERMISSION_DENIED: 403,
	CHECK_OUT_PERMISSION_DENIED: 403,
	CONFLICT: 409,
	ALREADY_CANCELLED: 409,
	ALREADY_CHECKED_IN: 409,
	SPACE_NOT_RESERVABLE: 422,
	SPACE_NOT_ACTIVE: 422,
	INVALID_BOOKING_MODE: 422,
	DURATION_TOO_SHORT: 422,
	DURATION_TOO_LONG: 422,
	TOO_FAR_IN_ADVANCE: 422,
	DAILY_RESERVATION_LIMIT: 422,
	BOOKING_NOT_ALLOWED: 422,
	CANNOT_EDIT_CANCELLED: 422,
	CANNOT_EDIT_PAST: 422,
	CHECK_IN_NOT_REQUIRED: 422,
	CHECK_IN_TOO_EARLY: 422,
	CHECK_IN_TOO_LATE: 422,
	NOT_CHECKED_IN: 422,
	RESERVATION_CANCELLED: 422,
	RESERVATION_ALREADY_ENDED: 422,
	UPDATE_FAILED: 500,
	CANCEL_FAILED: 500,
	CHECK_IN_FAILED: 500,
	CHECK_OUT_FAILED: 500,
	SPACE_BUSY: 503,
	QR_TOKEN_INVALID: 400,
	QR_TOKEN_REVOKED: 400,
	QR_SHORT_CODE_INVALID: 400,
	QR_ORG_MISMATCH: 403,
	QR_NO_RESERVATION: 404,
	QR_SERVICE_UNAVAILABLE: 503,
};

export type ErrorDetails = Record<string, unknown>;

/**
 * A refused booking action. Sent as `{ error: { code, message, details } }`
 * plus any `extra` fields at the top level, which is what the web app reads.
 */
export class ReservationError extends HttpError {
	constructor(
		readonly code: string,
		message: string,
		readonly info?: ErrorDetails,
		readonly extra?: Record<string, unknown>,
		status?: ContentfulStatusCode,
	) {
		super(status ?? STATUS[code] ?? 400, message);
	}
}

export function fail(
	code: string,
	message: string,
	details?: ErrorDetails,
	extra?: Record<string, unknown>,
): never {
	throw new ReservationError(code, message, details, extra);
}

export function reservationErrorHandler(err: Error, c: Context<AppEnv>) {
	if (err instanceof ReservationError) {
		return c.json(
			{
				error: {
					code: err.code,
					message: err.message,
					...(err.info ? { details: err.info } : {}),
				},
				...err.extra,
			},
			err.status,
		);
	}
	if (err instanceof HttpError) {
		return c.json(
			err.details === undefined
				? { error: err.message }
				: { error: err.message, details: err.details },
			err.status,
		);
	}
	console.error(err);
	return c.json({ error: "Internal error" }, 500);
}
