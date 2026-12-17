import { describe, expect, it } from "vitest";
import { type Space, isAssignmentOverrideActive, isSpaceOwnerRestricted } from "../entities";

/**
 * These helpers must evaluate against the date they are GIVEN (the booking
 * date), never the wall clock — a fixed window far in the past must behave
 * identically no matter when the tests run. Regression coverage for the
 * wall-clock bug fixed 2026-08-11.
 */

const WINDOW_START = new Date("2026-07-01T00:00:00Z");
const WINDOW_END = new Date("2026-07-31T23:59:59Z");
const INSIDE = new Date("2026-07-07T10:00:00Z");
const BEFORE = new Date("2026-06-15T10:00:00Z");
const AFTER = new Date("2026-08-15T10:00:00Z");

function makeSpace(overrides: Partial<Space> = {}): Space {
	return {
		_id: "space-1",
		place_id: "floor-1",
		space_type_id: "type-1",
		orderKey: "a0",
		label: "D-001",
		groupId: null,
		capacity: null,
		amenity_ids: [],
		is_reservable: true,
		assignments: [],
		restrict_to_assignments: false,
		is_active: true,
		qr_version: 0,
		...overrides,
	} as Space;
}

describe("isAssignmentOverrideActive", () => {
	const space = makeSpace({
		assignment_override: {
			label: "Company Event",
			start_date: WINDOW_START,
			end_date: WINDOW_END,
			assignments: [],
		},
	});

	it("is active for a date inside the override window", () => {
		expect(isAssignmentOverrideActive(space, INSIDE)).toBe(true);
	});

	it("is inactive for dates outside the window", () => {
		expect(isAssignmentOverrideActive(space, BEFORE)).toBe(false);
		expect(isAssignmentOverrideActive(space, AFTER)).toBe(false);
	});

	it("treats a missing end_date as open-ended", () => {
		const openEnded = makeSpace({
			assignment_override: {
				label: "Permanent",
				start_date: WINDOW_START,
				assignments: [],
			},
		});
		expect(isAssignmentOverrideActive(openEnded, AFTER)).toBe(true);
		expect(isAssignmentOverrideActive(openEnded, BEFORE)).toBe(false);
	});

	it("is inactive without an override", () => {
		expect(isAssignmentOverrideActive(makeSpace(), INSIDE)).toBe(false);
	});
});

describe("isSpaceOwnerRestricted", () => {
	it("lifts the restriction for a date inside a scheduled release window", () => {
		const space = makeSpace({
			space_owner: {
				user_id: "owner-1",
				restriction_disabled: false,
				scheduled_releases: [{ start_date: WINDOW_START, end_date: WINDOW_END }],
			},
		});
		expect(isSpaceOwnerRestricted(space, INSIDE)).toBe(false);
		expect(isSpaceOwnerRestricted(space, BEFORE)).toBe(true);
		expect(isSpaceOwnerRestricted(space, AFTER)).toBe(true);
	});

	it("treats a release without end_date as open-ended", () => {
		const space = makeSpace({
			space_owner: {
				user_id: "owner-1",
				restriction_disabled: false,
				scheduled_releases: [{ start_date: WINDOW_START }],
			},
		});
		expect(isSpaceOwnerRestricted(space, AFTER)).toBe(false);
		expect(isSpaceOwnerRestricted(space, BEFORE)).toBe(true);
	});

	it("is unrestricted without an owner or with restriction_disabled", () => {
		expect(isSpaceOwnerRestricted(makeSpace(), INSIDE)).toBe(false);
		const disabled = makeSpace({
			space_owner: { user_id: "owner-1", restriction_disabled: true, scheduled_releases: [] },
		});
		expect(isSpaceOwnerRestricted(disabled, INSIDE)).toBe(false);
	});
});
