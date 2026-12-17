/**
 * Unit Tests for Working Hours Helper Functions
 *
 * Pure function tests — no dependencies, fast execution.
 * All functions are in packages/core-domain/entities/working-hours.ts.
 */

import { describe, expect, it } from "vitest";
import {
	CLOSED_DAY,
	DEFAULT_WEEKLY_SCHEDULE,
	DEFAULT_WORKING_DAY,
	type DateException,
	type WeeklySchedule,
	type WorkingHoursConfig,
	formatDateString,
	formatTimeDisplay,
	formatWorkingDaysFromSchedule,
	getEffectiveExceptions,
	getEffectiveSchedule,
	getEffectiveTimezone,
	getHoursForDate,
	isFloorHoursOverride,
	isOpenOnDate,
	parseDateString,
} from "../entities/working-hours";

const WEEKDAYS_ONLY: WeeklySchedule = {
	...DEFAULT_WEEKLY_SCHEDULE,
	saturday: CLOSED_DAY,
	sunday: CLOSED_DAY,
};

// ---------------------------------------------------------------------------
// Test data helpers
// ---------------------------------------------------------------------------

/** Config that inherits from parent */
const inheritingConfig: WorkingHoursConfig = {
	timezone: "America/New_York",
	inherits: true,
	exceptions: [],
};

/** Config with its own schedule */
const ownConfig: WorkingHoursConfig = {
	timezone: "Europe/London",
	inherits: false,
	schedule: {
		sunday: CLOSED_DAY,
		monday: { isOpen: true, start: "09:00", end: "17:00" },
		tuesday: { isOpen: true, start: "09:00", end: "17:00" },
		wednesday: { isOpen: true, start: "09:00", end: "17:00" },
		thursday: { isOpen: true, start: "09:00", end: "17:00" },
		friday: { isOpen: true, start: "09:00", end: "17:00" },
		saturday: CLOSED_DAY,
	},
	exceptions: [],
};

/** Parent config */
const parentConfig: WorkingHoursConfig = {
	timezone: "Asia/Tokyo",
	inherits: false,
	schedule: {
		sunday: CLOSED_DAY,
		monday: { isOpen: true, start: "08:00", end: "18:00" },
		tuesday: { isOpen: true, start: "08:00", end: "18:00" },
		wednesday: { isOpen: true, start: "08:00", end: "18:00" },
		thursday: { isOpen: true, start: "08:00", end: "18:00" },
		friday: { isOpen: true, start: "08:00", end: "18:00" },
		saturday: CLOSED_DAY,
	},
	exceptions: [],
};

// ---------------------------------------------------------------------------
// getEffectiveSchedule
// ---------------------------------------------------------------------------
describe("getEffectiveSchedule", () => {
	it("should return parent schedule when config is undefined", () => {
		const result = getEffectiveSchedule(undefined, parentConfig);
		expect(result).toEqual(parentConfig.schedule);
	});

	it("should return parent schedule when inherits=true", () => {
		const result = getEffectiveSchedule(inheritingConfig, parentConfig);
		expect(result).toEqual(parentConfig.schedule);
	});

	it("should return own schedule when inherits=false", () => {
		const result = getEffectiveSchedule(ownConfig, parentConfig);
		expect(result).toEqual(ownConfig.schedule);
	});

	it("should return default when both are undefined", () => {
		const result = getEffectiveSchedule(undefined, undefined);
		expect(result).toEqual(DEFAULT_WEEKLY_SCHEDULE);
	});

	it("should return default when inheriting but no parent schedule", () => {
		const parentNoSchedule: WorkingHoursConfig = {
			timezone: "UTC",
			inherits: false,
			exceptions: [],
		};
		const result = getEffectiveSchedule(inheritingConfig, parentNoSchedule);
		expect(result).toEqual(DEFAULT_WEEKLY_SCHEDULE);
	});
});

// ---------------------------------------------------------------------------
// getEffectiveTimezone
// ---------------------------------------------------------------------------
describe("getEffectiveTimezone", () => {
	it("should return own timezone (cascade ensures it matches site)", () => {
		// Timezone is always owned by the Site and cascaded to children.
		// The inherits flag only controls schedule/exceptions, not timezone.
		const result = getEffectiveTimezone(inheritingConfig, parentConfig);
		expect(result).toBe("America/New_York");
	});

	it("should return own timezone when not inheriting", () => {
		const result = getEffectiveTimezone(ownConfig, parentConfig);
		expect(result).toBe("Europe/London");
	});

	it("should return default when config is undefined", () => {
		const result = getEffectiveTimezone(undefined, undefined);
		expect(result).toBe("America/New_York");
	});

	it("should fall back to parent when own config is undefined", () => {
		const result = getEffectiveTimezone(undefined, parentConfig);
		expect(result).toBe("Asia/Tokyo");
	});

	it("should return own timezone when no parent provided", () => {
		const result = getEffectiveTimezone(inheritingConfig, undefined);
		expect(result).toBe("America/New_York");
	});
});

// ---------------------------------------------------------------------------
// getEffectiveExceptions
// ---------------------------------------------------------------------------
describe("getEffectiveExceptions", () => {
	const parentExc: DateException = {
		date: "2025-12-25",
		type: "closed",
		description: "Christmas (Parent)",
	};
	const childExc: DateException = {
		date: "2025-07-04",
		type: "closed",
		description: "Independence Day (Child)",
	};
	const childOverride: DateException = {
		date: "2025-12-25",
		type: "modified",
		description: "Christmas - Short Day",
		start: "09:00",
		end: "13:00",
	};

	it("should merge parent and child exceptions", () => {
		const parentCfg: WorkingHoursConfig = {
			...parentConfig,
			exceptions: [parentExc],
		};
		const childCfg: WorkingHoursConfig = {
			...inheritingConfig,
			exceptions: [childExc],
		};

		const result = getEffectiveExceptions(childCfg, parentCfg);

		expect(result).toHaveLength(2);
		expect(result.map((e) => e.date)).toEqual(["2025-07-04", "2025-12-25"]);
	});

	it("should let child override same date", () => {
		const parentCfg: WorkingHoursConfig = {
			...parentConfig,
			exceptions: [parentExc],
		};
		const childCfg: WorkingHoursConfig = {
			...inheritingConfig,
			exceptions: [childOverride],
		};

		const result = getEffectiveExceptions(childCfg, parentCfg);

		expect(result).toHaveLength(1);
		expect(result[0].type).toBe("modified");
		expect(result[0].description).toBe("Christmas - Short Day");
	});

	it("should return empty when both have no exceptions", () => {
		const result = getEffectiveExceptions(inheritingConfig, parentConfig);
		expect(result).toEqual([]);
	});

	it("should return parent exceptions when child has none", () => {
		const parentCfg: WorkingHoursConfig = {
			...parentConfig,
			exceptions: [parentExc],
		};

		const result = getEffectiveExceptions(inheritingConfig, parentCfg);

		expect(result).toHaveLength(1);
		expect(result[0].description).toBe("Christmas (Parent)");
	});

	it("should return child exceptions when parent has none", () => {
		const childCfg: WorkingHoursConfig = {
			...inheritingConfig,
			exceptions: [childExc],
		};

		const result = getEffectiveExceptions(childCfg, parentConfig);

		expect(result).toHaveLength(1);
		expect(result[0].description).toBe("Independence Day (Child)");
	});
});

// ---------------------------------------------------------------------------
// isOpenOnDate
// ---------------------------------------------------------------------------
describe("isFloorHoursOverride", () => {
	it("passes no config and an inheriting config with only a timezone", () => {
		expect(isFloorHoursOverride(undefined)).toBe(false);
		expect(isFloorHoursOverride(null)).toBe(false);
		expect(isFloorHoursOverride({})).toBe(false);
		expect(isFloorHoursOverride({ inherits: true, exceptions: [] })).toBe(false);
	});

	it("flags inherits: false", () => {
		expect(isFloorHoursOverride({ inherits: false })).toBe(true);
	});

	it("flags a schedule even when the config says it inherits", () => {
		expect(isFloorHoursOverride({ inherits: true, schedule: DEFAULT_WEEKLY_SCHEDULE })).toBe(true);
	});

	it("flags a date exception", () => {
		expect(
			isFloorHoursOverride({
				inherits: true,
				exceptions: [{ date: "2026-12-24", type: "closed", description: "Closed" }],
			}),
		).toBe(true);
	});
});

describe("isOpenOnDate", () => {
	const schedule = WEEKDAYS_ONLY;
	const exceptions: DateException[] = [
		{ date: "2025-12-25", type: "closed", description: "Christmas" },
		{
			date: "2025-12-26",
			type: "modified",
			description: "Boxing Day",
			start: "10:00",
			end: "14:00",
		},
	];

	it("should return true for a regular weekday", () => {
		// 2025-01-06 is a Monday
		const date = new Date(2025, 0, 6);
		expect(isOpenOnDate(date, schedule, [])).toBe(true);
	});

	it("should return false for a weekend", () => {
		// 2025-01-05 is a Sunday
		const date = new Date(2025, 0, 5);
		expect(isOpenOnDate(date, schedule, [])).toBe(false);
	});

	it("should return false for a closed exception", () => {
		// 2025-12-25 is Thursday (normally open), but exception says closed
		const date = new Date(2025, 11, 25);
		expect(isOpenOnDate(date, schedule, exceptions)).toBe(false);
	});

	it("should return true for a modified exception", () => {
		// 2025-12-26 is Friday with modified hours
		const date = new Date(2025, 11, 26);
		expect(isOpenOnDate(date, schedule, exceptions)).toBe(true);
	});

	it("should fall back to schedule when exception is for different date", () => {
		// 2025-01-06 is Monday, no exception for this date
		const date = new Date(2025, 0, 6);
		expect(isOpenOnDate(date, schedule, exceptions)).toBe(true);
	});
});

// ---------------------------------------------------------------------------
// getHoursForDate
// ---------------------------------------------------------------------------
describe("getHoursForDate", () => {
	const schedule = WEEKDAYS_ONLY;
	const exceptions: DateException[] = [
		{ date: "2025-12-25", type: "closed", description: "Christmas" },
		{
			date: "2025-12-26",
			type: "modified",
			description: "Boxing Day",
			start: "10:00",
			end: "14:00",
		},
	];

	it("should return regular hours for a normal day", () => {
		// 2025-01-06 is Monday
		const date = new Date(2025, 0, 6);
		const result = getHoursForDate(date, schedule, []);
		expect(result).toEqual({ start: "08:00", end: "18:00" });
	});

	it("should return null for a closed day", () => {
		// 2025-01-05 is a Sunday
		const date = new Date(2025, 0, 5);
		const result = getHoursForDate(date, schedule, []);
		expect(result).toBeNull();
	});

	it("should return null for a closed exception", () => {
		const date = new Date(2025, 11, 25);
		const result = getHoursForDate(date, schedule, exceptions);
		expect(result).toBeNull();
	});

	it("should return custom hours for a modified exception", () => {
		const date = new Date(2025, 11, 26);
		const result = getHoursForDate(date, schedule, exceptions);
		expect(result).toEqual({ start: "10:00", end: "14:00" });
	});

	it("should return null for an open day with missing times", () => {
		const scheduleNoTimes: WeeklySchedule = {
			...DEFAULT_WEEKLY_SCHEDULE,
			monday: { isOpen: true }, // Missing start/end
		};
		const date = new Date(2025, 0, 6); // Monday
		const result = getHoursForDate(date, scheduleNoTimes, []);
		expect(result).toBeNull();
	});
});

// ---------------------------------------------------------------------------
// formatTimeDisplay
// ---------------------------------------------------------------------------
describe("formatTimeDisplay", () => {
	it('should format "08:00" as "8am"', () => {
		expect(formatTimeDisplay("08:00")).toBe("8am");
	});

	it('should format "14:30" as "2:30pm"', () => {
		expect(formatTimeDisplay("14:30")).toBe("2:30pm");
	});

	it('should format "00:00" as "12am"', () => {
		expect(formatTimeDisplay("00:00")).toBe("12am");
	});

	it('should format "12:00" as "12pm"', () => {
		expect(formatTimeDisplay("12:00")).toBe("12pm");
	});
});

// ---------------------------------------------------------------------------
// formatWorkingDaysFromSchedule
// ---------------------------------------------------------------------------
describe("formatWorkingDaysFromSchedule", () => {
	it('should format the default schedule as "Every day"', () => {
		expect(formatWorkingDaysFromSchedule(DEFAULT_WEEKLY_SCHEDULE)).toBe("Every day");
	});

	it('should format a weekday schedule as "Monday - Friday"', () => {
		expect(formatWorkingDaysFromSchedule(WEEKDAYS_ONLY)).toBe("Monday - Friday");
	});

	it('should return "Closed" when all days are closed', () => {
		const allClosed: WeeklySchedule = {
			sunday: CLOSED_DAY,
			monday: CLOSED_DAY,
			tuesday: CLOSED_DAY,
			wednesday: CLOSED_DAY,
			thursday: CLOSED_DAY,
			friday: CLOSED_DAY,
			saturday: CLOSED_DAY,
		};
		expect(formatWorkingDaysFromSchedule(allClosed)).toBe("Closed");
	});

	it('should return "Every day" when all days are open', () => {
		const allOpen: WeeklySchedule = {
			sunday: DEFAULT_WORKING_DAY,
			monday: DEFAULT_WORKING_DAY,
			tuesday: DEFAULT_WORKING_DAY,
			wednesday: DEFAULT_WORKING_DAY,
			thursday: DEFAULT_WORKING_DAY,
			friday: DEFAULT_WORKING_DAY,
			saturday: DEFAULT_WORKING_DAY,
		};
		expect(formatWorkingDaysFromSchedule(allOpen)).toBe("Every day");
	});

	it("should format non-consecutive days as comma-separated", () => {
		const monWedFri: WeeklySchedule = {
			sunday: CLOSED_DAY,
			monday: DEFAULT_WORKING_DAY,
			tuesday: CLOSED_DAY,
			wednesday: DEFAULT_WORKING_DAY,
			thursday: CLOSED_DAY,
			friday: DEFAULT_WORKING_DAY,
			saturday: CLOSED_DAY,
		};
		expect(formatWorkingDaysFromSchedule(monWedFri)).toBe("Mon, Wed, Fri");
	});
});

// ---------------------------------------------------------------------------
// formatDateString / parseDateString
// ---------------------------------------------------------------------------
describe("formatDateString / parseDateString", () => {
	it("should format Date to YYYY-MM-DD", () => {
		const date = new Date(2025, 0, 15); // Jan 15, 2025
		expect(formatDateString(date)).toBe("2025-01-15");
	});

	it("should roundtrip through format and parse", () => {
		const original = new Date(2025, 5, 30); // Jun 30, 2025
		const str = formatDateString(original);
		const parsed = parseDateString(str);
		expect(parsed.getFullYear()).toBe(2025);
		expect(parsed.getMonth()).toBe(5);
		expect(parsed.getDate()).toBe(30);
	});
});
