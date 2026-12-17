import { describe, expect, it } from "vitest";
import { ApiError } from "../client";
import { describeReservationError } from "../reservation-errors";

describe("describeReservationError", () => {
	it("shows the server's message when a booking is refused", () => {
		const full = new ApiError(409, "'Bench' is fully booked for that time (3 of 3 slots taken)", {
			error: { code: "CONFLICT" },
		});
		expect(describeReservationError(full, "Failed")).toBe(
			"'Bench' is fully booked for that time (3 of 3 slots taken)",
		);
	});

	it("asks to try again when the space was busy being booked", () => {
		const busy = new ApiError(503, "'Bench' is being booked by someone else right now.", {
			error: { code: "SPACE_BUSY", details: { retryable: true } },
		});
		expect(describeReservationError(busy, "Failed")).toBe(
			"Someone else is booking this space right now. Try again.",
		);
	});

	it("falls back when the error carries no message", () => {
		expect(describeReservationError({}, "Failed to create reservation")).toBe(
			"Failed to create reservation",
		);
		expect(describeReservationError(null, "Failed")).toBe("Failed");
	});
});
