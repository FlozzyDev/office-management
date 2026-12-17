import { describe, expect, it } from "vitest";
import { getDateInTimezone, parseDateTimeInTimezone } from "../time";

describe("parseDateTimeInTimezone", () => {
	it("converts a winter time in New York", () => {
		expect(parseDateTimeInTimezone("2026-02-05", "14:00", "America/New_York").toISOString()).toBe(
			"2026-02-05T19:00:00.000Z",
		);
	});

	it("handles the hours just after clocks go forward", () => {
		// 2026-03-08 is the US spring change. 03:30 local is already daylight time.
		expect(parseDateTimeInTimezone("2026-03-08", "03:30", "America/New_York").toISOString()).toBe(
			"2026-03-08T07:30:00.000Z",
		);
	});

	it("handles the evening before clocks go back", () => {
		expect(
			parseDateTimeInTimezone("2026-10-31", "23:30", "America/Los_Angeles").toISOString(),
		).toBe("2026-11-01T06:30:00.000Z");
	});

	it("handles zones east of UTC", () => {
		expect(parseDateTimeInTimezone("2026-06-01", "00:15", "Pacific/Auckland").toISOString()).toBe(
			"2026-05-31T12:15:00.000Z",
		);
	});
});

describe("getDateInTimezone", () => {
	it("returns the local calendar date, not the UTC one", () => {
		const instant = new Date("2026-06-02T02:00:00.000Z");
		expect(getDateInTimezone(instant, "America/Los_Angeles")).toBe("2026-06-01");
		expect(getDateInTimezone(instant, "Pacific/Auckland")).toBe("2026-06-02");
	});
});
