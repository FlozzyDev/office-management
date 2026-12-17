import { describe, expect, it } from "vitest";
import { reservationsInView } from "../availability";
import {
	deskLabelFits,
	getEffectiveLayout,
	getLabelPositionForRotation,
	seatPointOnMap,
} from "../desk-layouts";
import { DEFAULT_MAP_METRICS, clampSlots, seatNodeSizeFor } from "../metrics";
import { resolvePortraitGlyph } from "../portraits";
import { buildSectionOccupancy, occupancyHashToken } from "../section-occupancy";
import { parseSpacesWithPosition } from "../spaces";
import {
	type DisplayRange,
	assignTimelineLanes,
	computeOccupancyStatus,
	fullyBookedIntervals,
} from "../timeline";

const DATE = "2026-03-10";
const timed = (
	start: string,
	end: string,
	extra: { id?: string; space_id?: string; status?: string } = {},
) => ({
	id: "",
	space_id: "bench",
	date: DATE,
	is_all_day: false,
	start_datetime: `${DATE}T${start}:00Z`,
	end_datetime: `${DATE}T${end}:00Z`,
	status: "confirmed",
	...extra,
});
const day: DisplayRange = {
	startMinutes: 7 * 60,
	endMinutes: 19 * 60,
	openMinutes: 8 * 60,
	closeMinutes: 18 * 60,
	isClosed: false,
};

describe("slot limits and node size", () => {
	it("keeps a multi resource's slots inside the limits", () => {
		expect(DEFAULT_MAP_METRICS.slotLimits.min).toBe(2);
		expect(clampSlots(DEFAULT_MAP_METRICS, 1)).toBe(2);
		expect(clampSlots(DEFAULT_MAP_METRICS, 7)).toBe(7);
		expect(clampSlots(DEFAULT_MAP_METRICS, 9999)).toBe(DEFAULT_MAP_METRICS.slotLimits.max);
	});

	it("gives a multi resource the larger node", () => {
		expect(seatNodeSizeFor(DEFAULT_MAP_METRICS, 1)).toBe(37);
		expect(seatNodeSizeFor(DEFAULT_MAP_METRICS, undefined)).toBe(37);
		expect(seatNodeSizeFor(DEFAULT_MAP_METRICS, 3)).toBe(48);
	});

	it("passes a space's slots on to its visual", () => {
		const [visual] = parseSpacesWithPosition([{ _id: "s1", template_id: "t", slots: 3 }], {
			s1: { x: 1, y: 2 },
		});
		expect(visual.slots).toBe(3);
	});
});

describe("resolvePortraitGlyph", () => {
	it("shows the plus on a single resource and the open count on a multi one", () => {
		expect(resolvePortraitGlyph({ status: "available" })).toMatchObject({ shape: "plus" });
		expect(resolvePortraitGlyph({ status: "available", openSlots: 2 })).toMatchObject({
			shape: "count",
			value: 2,
		});
	});

	it("shows no count on a full, booked or unavailable node", () => {
		expect(resolvePortraitGlyph({ status: "busy", reservationType: "multiple" })).toBeUndefined();
		expect(resolvePortraitGlyph({ status: "unavailable", openSlots: 2 })).toBeUndefined();
	});
});

describe("computeOccupancyStatus with slots", () => {
	const allDay = { is_all_day: true, status: "confirmed" };

	it("one booking fills a single resource but not a multi one", () => {
		expect(computeOccupancyStatus([allDay], day, "UTC")).toBe("booked");
		expect(computeOccupancyStatus([allDay], day, "UTC", 3)).toBe("partial");
		expect(computeOccupancyStatus([allDay, allDay, allDay], day, "UTC", 3)).toBe("booked");
	});

	it("counts time as taken only while every slot is held", () => {
		const two = [timed("08:00", "18:00"), timed("08:00", "17:30")];
		expect(computeOccupancyStatus(two, day, "UTC", 2)).toBe("booked");
		const gap = [timed("08:00", "18:00"), timed("08:00", "16:00")];
		expect(computeOccupancyStatus(gap, day, "UTC", 2)).toBe("partial");
	});

	it("ignores cancelled bookings", () => {
		expect(
			computeOccupancyStatus([allDay, { ...allDay, status: "cancelled" }], day, "UTC", 2),
		).toBe("partial");
		expect(computeOccupancyStatus([], day, "UTC", 2)).toBe("open");
	});
});

describe("assignTimelineLanes", () => {
	it("keeps blocks that do not overlap on one row", () => {
		expect(
			assignTimelineLanes([
				{ left: 0, width: 20 },
				{ left: 20, width: 30 },
			]),
		).toEqual({ lanes: [0, 0], laneCount: 1 });
	});

	it("gives overlapping blocks their own rows and reuses a row once free", () => {
		expect(
			assignTimelineLanes([
				{ left: 0, width: 50 },
				{ left: 10, width: 20 },
				{ left: 40, width: 20 },
				{ left: 60, width: 10 },
			]),
		).toEqual({ lanes: [0, 1, 1, 0], laneCount: 2 });
		expect(assignTimelineLanes([])).toEqual({ lanes: [], laneCount: 1 });
	});
});

describe("reservationsInView", () => {
	const view = { mode: "schedule" as const, date: DATE, timezone: "UTC" };
	const bookings = [
		timed("09:00", "10:00", { id: "a" }),
		timed("11:00", "12:00", { id: "b" }),
		timed("09:30", "10:30", { id: "c", status: "cancelled" }),
		timed("09:00", "10:00", { id: "d", space_id: "desk" }),
	];

	it("lists the bookings overlapping the picked range, by space", () => {
		const inView = reservationsInView({
			...view,
			reservations: bookings,
			timeStart: "09:30",
			timeEnd: "11:00",
		});
		expect(inView.get("bench")?.map((r) => r.id)).toEqual(["a"]);
		expect(inView.get("desk")?.map((r) => r.id)).toEqual(["d"]);
	});

	it("lists the bookings in force at a single time, or all day's with no time", () => {
		const at = reservationsInView({ ...view, reservations: bookings, timeStart: "11:30" });
		expect(at.get("bench")?.map((r) => r.id)).toEqual(["b"]);
		expect(at.has("desk")).toBe(false);
		const wholeDay = reservationsInView({ ...view, reservations: bookings });
		expect(wholeDay.get("bench")?.map((r) => r.id)).toEqual(["a", "b"]);
	});
});

describe("multi rooms on the map", () => {
	const section = { linked_space_id: "room", space_type_category: "room" as const };
	const schedule = {
		currentReservation: {
			title: "Sync",
			organizer: { user_id: "u1", email: "ana@example.com", display_name: "Ana" },
			attendees: [],
		},
	};

	it("shows the open-slot node while a slot is open, the meeting once full", () => {
		const open = buildSectionOccupancy(section, schedule, { status: "available", openSlots: 1 });
		expect(open?.kind).toBe("portrait");
		const full = buildSectionOccupancy(section, schedule, {
			status: "busy",
			reservationType: "multiple",
		});
		expect(full?.kind).toBe("meeting");
	});

	it("rebuilds the node when the open count changes", () => {
		const token = (openSlots: number) =>
			occupancyHashToken({ kind: "portrait", portraitData: { status: "available", openSlots } });
		expect(token(2)).not.toBe(token(1));
	});
});

describe("desk labels", () => {
	const desk = getEffectiveLayout({ width: 80, height: 56, seat_anchor: { x: 0, y: -19 } });
	const small = getEffectiveLayout(
		{ width: 80, height: 56, seat_anchor: { x: 0, y: -19 } },
		{ size: { width: 24, height: 17 } },
	);

	it("keeps the fixed size when the text fits the piece", () => {
		expect(deskLabelFits(desk, ["D-012"])).toBe(9);
		expect(getLabelPositionForRotation(desk, 0, 0, ["D-012"])).toMatchObject({
			fontSize: 9,
			visible: true,
		});
	});

	it("shrinks to fit a small piece and hides below 6 px", () => {
		expect(deskLabelFits(small, ["D-012"])).toBe(8);
		expect(deskLabelFits(small, ["D-012-LONG"])).toBeNull();
		expect(getLabelPositionForRotation(small, 0, 0, ["D-012-LONG"]).visible).toBe(false);
	});

	it("measures against the piece's height when it is turned sideways", () => {
		expect(deskLabelFits(desk, ["DESK-0001-AB"], 0)).toBe(9);
		expect(deskLabelFits(desk, ["DESK-0001-AB"], 90)).toBe(7.5);
	});
});

describe("seatPointOnMap", () => {
	const couch = { width: 100, height: 40, seat_anchor: { x: 20, y: 10 } };

	it("is the centre plus the anchor, scaled, mirrored and turned with the piece", () => {
		expect(seatPointOnMap({ x: 500, y: 300 }, couch)).toEqual({ x: 520, y: 310 });
		expect(seatPointOnMap({ x: 500, y: 300, width: 200 }, couch)).toEqual({ x: 540, y: 320 });
		expect(seatPointOnMap({ x: 500, y: 300, flip: true }, couch)).toEqual({ x: 480, y: 310 });
		expect(seatPointOnMap({ x: 500, y: 300, rotation: 90 }, couch)).toEqual({ x: 490, y: 320 });
	});

	it("is the centre for a piece with no anchor", () => {
		expect(seatPointOnMap({ x: 5, y: 6 }, { width: 10, height: 10 })).toEqual({ x: 5, y: 6 });
	});
});

describe("fullyBookedIntervals", () => {
	it("is every booking for a single resource, touching ones merged", () => {
		expect(
			fullyBookedIntervals([
				[600, 660],
				[540, 600],
				[720, 780],
			]),
		).toEqual([
			[540, 660],
			[720, 780],
		]);
	});

	it("is only where every slot is held on a multi resource", () => {
		const held: Array<[number, number]> = [
			[540, 660],
			[600, 720],
			[630, 645],
		];
		expect(fullyBookedIntervals(held, 2)).toEqual([[600, 660]]);
		expect(fullyBookedIntervals(held, 3)).toEqual([[630, 645]]);
		expect(fullyBookedIntervals(held, 4)).toEqual([]);
	});

	it("ignores empty intervals and treats a slot count below one as one", () => {
		expect(fullyBookedIntervals([[600, 600]], 1)).toEqual([]);
		expect(fullyBookedIntervals([[600, 660]], 0)).toEqual([[600, 660]]);
	});
});
