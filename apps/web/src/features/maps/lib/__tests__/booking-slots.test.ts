import type { ObjectTemplate, SpaceType } from "@/lib/api";
import { seatPointOnMap } from "@app/map-core";
import { describe, expect, it } from "vitest";
import { draftToPayload, summarizeDraftChanges } from "../draft-payload";
import { linkedSpaceVisuals } from "../linked-space-visuals";
import {
	floorMapToDraft,
	makeObjectBookable,
	removeObjectBooking,
	removeRecords,
	updateObject,
	updateSpace,
} from "../map-draft";
import {
	DESK_1,
	OBJECT_1,
	OBJECT_TEMPLATE,
	ROOM_SPACE,
	makeFloor,
	spaceTypes,
} from "./floor-fixture";

const SPOT_TYPE = "9".repeat(24);
const NEW_SPACE = "e".repeat(24);
const spotType = { _id: SPOT_TYPE, category: "spot" } as SpaceType;
const load = () => floorMapToDraft(makeFloor(), spaceTypes);
const bookable = () =>
	makeObjectBookable(load(), OBJECT_1, { spaceId: NEW_SPACE, spaceType: spotType });

describe("slots in the draft", () => {
	it("a desk made multi is one changed space in the summary and is sent with its slots", () => {
		const base = load();
		const draft = updateSpace(base, DESK_1, { slots: 3 });
		expect(draft.spaces.find((s) => s._id === DESK_1)?.slots).toBe(3);
		const summary = summarizeDraftChanges(base, draft);
		expect(summary.kinds.spaces).toEqual({ created: 0, changed: 1, deleted: 0 });
		expect(summary.total).toBe(1);
		const sent = draftToPayload(draft).spaces.find((s) => s._id === DESK_1);
		expect(sent?.slots).toBe(3);
	});

	it("a room made multi and back to single has nothing to save", () => {
		const base = load();
		const multi = updateSpace(base, ROOM_SPACE, { slots: 2 });
		expect(summarizeDraftChanges(base, multi).total).toBe(1);
		const single = updateSpace(multi, ROOM_SPACE, { slots: 1 });
		expect(summarizeDraftChanges(base, single).total).toBe(0);
	});
});

describe("bookable objects", () => {
	it("making an object bookable adds a spot space named after it and links it", () => {
		const base = load();
		const draft = makeObjectBookable(base, OBJECT_1, { spaceId: NEW_SPACE, spaceType: spotType });
		const space = draft.spaces.find((s) => s._id === NEW_SPACE);
		expect(space).toMatchObject({
			label: base.objects[0].name,
			space_type_id: SPOT_TYPE,
			place_id: base.objects[0].floor_id,
			template_id: null,
			capacity: 1,
			slots: 1,
			is_reservable: true,
			is_active: true,
		});
		expect(draft.objects[0].linked_space_id).toBe(NEW_SPACE);
		expect(draft.positions[NEW_SPACE]).toBeUndefined();
		expect(draft.positions).toBe(base.positions);

		const summary = summarizeDraftChanges(base, draft);
		expect(summary.kinds.spaces).toEqual({ created: 1, changed: 0, deleted: 0 });
		expect(summary.kinds.objects).toEqual({ created: 0, changed: 1, deleted: 0 });
		const payload = draftToPayload(draft);
		expect(payload.objects[0].linked_space_id).toBe(NEW_SPACE);
		expect(payload.spaces.some((s) => s._id === NEW_SPACE)).toBe(true);
	});

	it("does nothing for an unknown object or one that is already bookable", () => {
		const base = load();
		expect(makeObjectBookable(base, "nope", { spaceId: NEW_SPACE, spaceType: spotType })).toBe(
			base,
		);
		const once = bookable();
		expect(
			makeObjectBookable(once, OBJECT_1, { spaceId: "d".repeat(24), spaceType: spotType }),
		).toBe(once);
	});

	it("unmarking removes the space and the link, back to nothing to save", () => {
		const base = load();
		const draft = removeObjectBooking(bookable(), OBJECT_1);
		expect(draft.spaces.some((s) => s._id === NEW_SPACE)).toBe(false);
		expect(draft.objects[0].linked_space_id).toBeUndefined();
		expect(summarizeDraftChanges(base, draft).total).toBe(0);
		expect(removeObjectBooking(base, OBJECT_1)).toBe(base);
	});

	it("unmarking a stored bookable object lists its space for the reservation check", () => {
		const stored = bookable();
		const draft = removeObjectBooking(stored, OBJECT_1);
		expect(summarizeDraftChanges(stored, draft).deletedSpaceIds).toEqual([NEW_SPACE]);
	});

	it("removing the object removes its space in the same step", () => {
		const draft = removeRecords(bookable(), "object", [OBJECT_1]);
		expect(draft.objects).toHaveLength(0);
		expect(draft.spaces.some((s) => s._id === NEW_SPACE)).toBe(false);
	});

	it("the space follows the object's name and takes slots like any other", () => {
		let draft = updateObject(bookable(), OBJECT_1, { name: "Window couch" });
		expect(draft.spaces.find((s) => s._id === NEW_SPACE)?.label).toBe("Window couch");
		draft = updateSpace(draft, NEW_SPACE, { slots: 2 });
		expect(draftToPayload(draft).spaces.find((s) => s._id === NEW_SPACE)?.slots).toBe(2);
	});
});

describe("linkedSpaceVisuals", () => {
	const templates = new Map([
		[
			OBJECT_TEMPLATE,
			{ _id: OBJECT_TEMPLATE, width: 100, height: 40, seat_anchor: { x: 10, y: -5 } },
		],
	]) as unknown as Map<string, ObjectTemplate>;

	it("draws the node of a bookable object at its seat point", () => {
		const draft = updateSpace(bookable(), NEW_SPACE, { slots: 2 });
		const template = { width: 100, height: 40, seat_anchor: { x: 10, y: -5 } };
		const at = seatPointOnMap(draft.positions[OBJECT_1], template);
		expect(at).not.toMatchObject({
			x: draft.positions[OBJECT_1].x,
			y: draft.positions[OBJECT_1].y,
		});
		const visuals = linkedSpaceVisuals(
			draft.objects,
			draft.spaces,
			draft.positions,
			templates,
			"spot-template",
		);
		expect(visuals).toEqual([
			{
				id: `space_visual_${NEW_SPACE}`,
				spaceId: NEW_SPACE,
				templateId: "spot-template",
				x: at.x,
				y: at.y,
				rotation: 0,
				slots: 2,
				linkedObjectId: OBJECT_1,
			},
		]);
	});

	it("draws nothing for plain objects or without the node piece", () => {
		const plain = load();
		expect(
			linkedSpaceVisuals(plain.objects, plain.spaces, plain.positions, templates, "spot-template"),
		).toEqual([]);
		const draft = bookable();
		expect(
			linkedSpaceVisuals(draft.objects, draft.spaces, draft.positions, templates, undefined),
		).toEqual([]);
	});
});
