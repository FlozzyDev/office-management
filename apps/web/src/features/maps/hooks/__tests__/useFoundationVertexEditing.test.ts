import { renderHook } from "@testing-library/react";
import { beforeEach, describe, expect, it } from "vitest";
import { makeFloor, spaceTypes } from "../../lib/__tests__/floor-fixture";
import { endBuilderSession } from "../../lib/builder-session";
import { undoDraft } from "../../lib/draft-history";
import { useAdminCanvasStore } from "../../store/admin-canvas-store";
import { useFoundationEditStore } from "../../store/foundation-edit-store";
import { getDraft, useMapDraftStore } from "../../store/map-draft-store";
import { useFoundationVertexEditing } from "../useFoundationVertexEditing";

/** The fixture square plus an interior wall e-f that stops 50 px short of the bottom wall. */
function floorWithInteriorWall() {
	const floor = makeFloor();
	const foundation = floor.trace?.foundation;
	if (!foundation) throw new Error("fixture has no walls");
	foundation.vertices.push({ id: "e", x: 200, y: 150 }, { id: "f", x: 200, y: 250 });
	foundation.edges.push({ id: "ef", from: "e", to: "f", type: "interior" });
	return floor;
}

const editing = () =>
	renderHook(() =>
		useFoundationVertexEditing({
			isEditMode: true,
			getWorldPosition: (x, y) => ({ x, y }),
			getScale: () => 1,
			requestRender: () => {},
		}),
	).result.current;

const drag = (
	hook: ReturnType<typeof editing>,
	from: [number, number],
	path: Array<[number, number]>,
) => {
	expect(hook.handlePointerDown(from[0], from[1], false)).toBe(true);
	for (const [x, y] of path) hook.handlePointerMove(x, y);
	hook.handlePointerUp();
};

const past = () => useMapDraftStore.getState().past;
const vertex = (id: string) => getDraft().foundation?.vertices.find((v) => v.id === id);
const edgesAt = (id: string) =>
	(getDraft().foundation?.edges ?? []).filter((e) => e.from === id || e.to === id);

beforeEach(() => {
	endBuilderSession();
	useMapDraftStore.getState().load(floorWithInteriorWall(), spaceTypes);
	useFoundationEditStore.getState().enterFoundationEditMode();
});

describe("dragging a wall vertex", () => {
	it("records one undo step for the whole drag", () => {
		const start = getDraft().foundation;
		drag(
			editing(),
			[400, 0],
			[
				[420, -10],
				[440, -20],
				[460, -40],
			],
		);

		expect(vertex("b")).toMatchObject({ x: 460, y: -40 });
		expect(past()).toHaveLength(1);
		undoDraft();
		expect(getDraft().foundation).toEqual(start);
		expect(past()).toHaveLength(0);
	});

	it("records nothing for a press without a move", () => {
		const hook = editing();
		hook.handlePointerDown(400, 0, false);
		hook.handlePointerUp();
		expect(past()).toHaveLength(0);
	});

	it("dropped on another vertex, the move and the merge are one step", () => {
		const start = getDraft().foundation;
		drag(
			editing(),
			[200, 250],
			[
				[100, 280],
				[2, 298],
			],
		);

		expect(vertex("f")).toBeUndefined();
		expect(
			edgesAt("d")
				.map((e) => e.type)
				.sort(),
		).toEqual(["exterior", "exterior", "interior"]);
		expect(past()).toHaveLength(1);
		undoDraft();
		expect(getDraft().foundation).toEqual(start);
	});

	it("dropped on an exterior wall, both halves stay exterior", () => {
		// The pen is set to interior walls: the split must not take its type from the pen.
		useAdminCanvasStore.getState().setWallDrawingMode("interior");
		const start = getDraft().foundation;
		drag(
			editing(),
			[200, 250],
			[
				[200, 270],
				[200, 299],
			],
		);

		const foundation = getDraft().foundation;
		expect(foundation?.edges.find((e) => e.id === "cd")).toBeUndefined();
		expect(vertex("f")).toBeUndefined();
		const joint = foundation?.vertices.find((v) => v.x === 200 && v.y === 300);
		expect(joint).toBeDefined();
		const atJoint = edgesAt(joint?.id ?? "");
		const other = (e: (typeof atJoint)[number]) => (e.from === joint?.id ? e.to : e.from);
		expect(Object.fromEntries(atJoint.map((e) => [other(e), e.type]))).toEqual({
			c: "exterior",
			d: "exterior",
			e: "interior",
		});

		expect(past()).toHaveLength(1);
		undoDraft();
		expect(getDraft().foundation).toEqual(start);
	});
});
