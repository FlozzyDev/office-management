import { ApiError } from "./client";

/**
 * What to show when a booking write was refused or failed. A space whose
 * booking lock was busy (503 `SPACE_BUSY`) wrote nothing and can be retried;
 * every other refusal carries the server's own message.
 */
export function describeReservationError(error: unknown, fallback: string): string {
	if (error instanceof ApiError) {
		const code = error.getData<{ error?: { code?: string } }>()?.error?.code;
		if (code === "SPACE_BUSY" || error.status === 503) {
			return "Someone else is booking this space right now. Try again.";
		}
	}
	return (error as { message?: string } | null)?.message || fallback;
}
