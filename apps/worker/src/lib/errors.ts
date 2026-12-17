import type { ContentfulStatusCode } from "hono/utils/http-status";

export class HttpError extends Error {
	constructor(
		readonly status: ContentfulStatusCode,
		message: string,
		readonly details?: unknown,
	) {
		super(message);
	}
}

export const notFound = (what = "Not found") => new HttpError(404, what);
export const badRequest = (message: string, details?: unknown) =>
	new HttpError(400, message, details);
export const forbidden = (message = "Forbidden") => new HttpError(403, message);
export const conflict = (message: string, details?: unknown) =>
	new HttpError(409, message, details);
