import { CLOSED_DAY, DEFAULT_WEEKLY_SCHEDULE } from "@app/core-domain";
import { describe, it, expect } from "vitest";
import type { WorkingHoursConfig } from "@/lib/api";
import { generateOfficeTimeOptions } from "../working-days";

/**
 * Helper to build a WorkingHoursConfig with custom schedule and optional exceptions.
 */
function makeConfig(overrides: Partial<WorkingHoursConfig> = {}): WorkingHoursConfig {
	return {
		timezone: "America/New_York",
		inherits: false,
		...overrides,
	};
}

describe("generateOfficeTimeOptions", () => {
	// 2026-03-02 is a Monday
	const monday = "2026-03-02";
	// 2026-03-07 is a Saturday
	const saturday = "2026-03-07";

	it("returns default 08:00-18:00 options when config is undefined", () => {
		const options = generateOfficeTimeOptions(monday, undefined, "start");
		// 08:00 to 17:45 in 15-min increments = (17*60+45 - 8*60) / 15 + 1 = 40
		expect(options).toHaveLength(40);
		expect(options[0]).toEqual({ value: "08:00", label: "8:00 AM" });
		expect(options[options.length - 1]).toEqual({
			value: "17:45",
			label: "5:45 PM",
		});
	});

	it("returns empty array for a closed day (schedule isOpen=false)", () => {
		const config = makeConfig({
			schedule: { ...DEFAULT_WEEKLY_SCHEDULE, saturday: CLOSED_DAY },
		});
		const options = generateOfficeTimeOptions(saturday, config, "start");
		expect(options).toEqual([]);
	});

	it("returns empty array for a closed day via exception (type=closed)", () => {
		const config = makeConfig({
			exceptions: [
				{
					date: monday,
					type: "closed",
					description: "Holiday",
				},
			],
		});
		const options = generateOfficeTimeOptions(monday, config, "start");
		expect(options).toEqual([]);
	});

	it("restricts range when exception has modified hours", () => {
		const config = makeConfig({
			exceptions: [
				{
					date: monday,
					type: "modified",
					description: "Short day",
					start: "10:00",
					end: "14:00",
				},
			],
		});
		const options = generateOfficeTimeOptions(monday, config, "start");
		// 10:00 to 13:45 in 15-min increments = (13*60+45 - 10*60) / 15 + 1 = 16
		expect(options).toHaveLength(16);
		expect(options[0]).toEqual({ value: "10:00", label: "10:00 AM" });
		expect(options[options.length - 1]).toEqual({
			value: "13:45",
			label: "1:45 PM",
		});
	});

	it("role=start returns options from officeStart to officeEnd-15min", () => {
		const options = generateOfficeTimeOptions(monday, undefined, "start");
		const values = options.map((o) => o.value);
		expect(values[0]).toBe("08:00");
		expect(values[values.length - 1]).toBe("17:45");
		// Should not include 18:00
		expect(values).not.toContain("18:00");
	});

	it("role=end with startTime returns options from startTime+15min to officeEnd", () => {
		const options = generateOfficeTimeOptions(monday, undefined, "end", "09:00");
		// 09:15 to 18:00 in 15-min increments = (18*60 - 9*60-15) / 15 + 1 = 36
		expect(options).toHaveLength(36);
		expect(options[0]).toEqual({ value: "09:15", label: "9:15 AM" });
		expect(options[options.length - 1]).toEqual({
			value: "18:00",
			label: "6:00 PM",
		});
	});

	it("role=end without startTime returns empty array", () => {
		const options = generateOfficeTimeOptions(monday, undefined, "end");
		expect(options).toEqual([]);
	});

	it("boundary: startTime at officeEnd-15min yields exactly 1 end option", () => {
		const options = generateOfficeTimeOptions(monday, undefined, "end", "17:45");
		expect(options).toHaveLength(1);
		expect(options[0]).toEqual({ value: "18:00", label: "6:00 PM" });
	});

	it("handles custom schedule hours (09:00-17:00)", () => {
		const config = makeConfig({
			schedule: {
				sunday: { isOpen: false },
				monday: { isOpen: true, start: "09:00", end: "17:00" },
				tuesday: { isOpen: true, start: "09:00", end: "17:00" },
				wednesday: { isOpen: true, start: "09:00", end: "17:00" },
				thursday: { isOpen: true, start: "09:00", end: "17:00" },
				friday: { isOpen: true, start: "09:00", end: "17:00" },
				saturday: { isOpen: false },
			},
		});
		const options = generateOfficeTimeOptions(monday, config, "start");
		// 09:00 to 16:45 in 15-min increments = (16*60+45 - 9*60) / 15 + 1 = 32
		expect(options).toHaveLength(32);
		expect(options[0]).toEqual({ value: "09:00", label: "9:00 AM" });
		expect(options[options.length - 1]).toEqual({
			value: "16:45",
			label: "4:45 PM",
		});
	});

	it("handles non-standard hours with minutes (07:30-19:30)", () => {
		const config = makeConfig({
			schedule: {
				sunday: { isOpen: false },
				monday: { isOpen: true, start: "07:30", end: "19:30" },
				tuesday: { isOpen: true, start: "07:30", end: "19:30" },
				wednesday: { isOpen: true, start: "07:30", end: "19:30" },
				thursday: { isOpen: true, start: "07:30", end: "19:30" },
				friday: { isOpen: true, start: "07:30", end: "19:30" },
				saturday: { isOpen: false },
			},
		});
		const options = generateOfficeTimeOptions(monday, config, "start");
		// 07:30 to 19:15 in 15-min increments = (19*60+15 - 7*60-30) / 15 + 1 = 48
		expect(options).toHaveLength(48);
		expect(options[0]).toEqual({ value: "07:30", label: "7:30 AM" });
		expect(options[options.length - 1]).toEqual({
			value: "19:15",
			label: "7:15 PM",
		});
	});
});
