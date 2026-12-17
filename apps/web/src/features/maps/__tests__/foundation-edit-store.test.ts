import { beforeEach, describe, expect, it } from "vitest";
import { makeFloor, spaceTypes } from "../lib/__tests__/floor-fixture";
import { draftToPayload } from "../lib/draft-payload";
import { useFoundationEditStore } from "../store/foundation-edit-store";
import { getDraft, selectIsDraftDirty, useMapDraftStore } from "../store/map-draft-store";

// A vertex exists only to anchor walls. The one left by "click once, then
// stop" (Esc, tool switch, tab switch, Save) must go.

const store = useFoundationEditStore;
const draftStore = useMapDraftStore;

const vertexIds = () => (getDraft().foundation?.vertices ?? []).map((v) => v.id);

function loadFloor(
	vertices: Array<{ id: string; x: number; y: number }>,
	edges: Array<[string, string]>,
) {
	const floor = makeFloor();
	const trace = floor.trace as NonNullable<typeof floor.trace>;
	trace.foundation = {
		vertices,
		edges: edges.map(([from, to]) => ({ id: from + to, from, to, type: "exterior" as const })),
		strokeColor: "#cfc2ab",
	};
	draftStore.getState().load(floor, spaceTypes);
}

describe("foundation-edit-store: orphan vertices", () => {
	beforeEach(() => {
		store.getState().reset();
		draftStore.getState().load({ ...makeFloor(), trace: null }, spaceTypes);
		store.getState().enterFoundationEditMode();
	});

	it("Esc (clearVertexSelection) after a single click removes the stray vertex", () => {
		const id = store.getState().addVertex(100, 100, true);
		expect(vertexIds()).toEqual([id]);
		expect(store.getState().vertexSelection.activeId).toBe(id);

		store.getState().clearVertexSelection();

		expect(vertexIds()).toEqual([]);
		expect(store.getState().vertexSelection.activeId).toBeNull();
	});

	it("keeps every vertex a wall uses and drops only the stray", () => {
		const a = store.getState().addVertex(0, 0, true);
		const b = store.getState().addVertex(200, 0, true);
		store.getState().clearVertexSelection();
		expect(vertexIds().sort()).toEqual([a, b].sort());

		const stray = store.getState().addVertex(500, 500, true);
		expect(vertexIds()).toContain(stray);
		store.getState().clearVertexSelection();

		expect(vertexIds().sort()).toEqual([a, b].sort());
		expect(getDraft().foundation?.edges).toHaveLength(1);
	});

	it("exiting foundation edit mode prunes", () => {
		store.getState().addVertex(0, 0, true);
		store.getState().addVertex(200, 0, true);
		store.getState().clearVertexSelection();
		store.getState().addVertex(500, 500, true);

		store.getState().exitFoundationEditMode();

		expect(vertexIds()).toHaveLength(2);
	});

	it("Save never sends a stray vertex", () => {
		store.getState().addVertex(0, 0, true);
		store.getState().addVertex(200, 0, true);
		store.getState().clearVertexSelection();
		store.getState().addVertex(500, 500, true);

		const sent = draftToPayload(getDraft()).trace?.foundation;

		expect(sent?.vertices).toHaveLength(2);
		expect(sent?.edges).toHaveLength(1);
	});

	it("a stray that came from stored data is pruned and makes the draft dirty", () => {
		loadFloor(
			[
				{ id: "a", x: 0, y: 0 },
				{ id: "b", x: 200, y: 0 },
				{ id: "stray", x: 500, y: 500 },
			],
			[["a", "b"]],
		);
		expect(selectIsDraftDirty(draftStore.getState())).toBe(false);

		expect(store.getState().pruneOrphanVertices()).toBe(1);

		expect(vertexIds().sort()).toEqual(["a", "b"]);
		expect(selectIsDraftDirty(draftStore.getState())).toBe(true);
	});

	it("is a no-op on a clean graph", () => {
		loadFloor(
			[
				{ id: "a", x: 0, y: 0 },
				{ id: "b", x: 200, y: 0 },
			],
			[["a", "b"]],
		);

		expect(store.getState().pruneOrphanVertices()).toBe(0);
		expect(selectIsDraftDirty(draftStore.getState())).toBe(false);
	});

	it("one click is one undo step", () => {
		store.getState().addVertex(0, 0, true);
		store.getState().addVertex(200, 0, true);
		store.getState().addVertex(200, 200, true);
		expect(draftStore.getState().past).toHaveLength(3);
		draftStore.getState().undo();
		expect(vertexIds()).toHaveLength(2);
		expect(getDraft().foundation?.edges).toHaveLength(1);
	});
});
