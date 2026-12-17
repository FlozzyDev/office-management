import { calculateContentBounds } from "@app/map-core";
import { beforeEach, describe, expect, it } from "vitest";
import { makeFloor, spaceTypes } from "../lib/__tests__/floor-fixture";
import { endBuilderSession } from "../lib/builder-session";
import { useAdminCanvasStore } from "../store/admin-canvas-store";
import { useFoundationEditStore } from "../store/foundation-edit-store";
import { getDraft, useMapDraftStore } from "../store/map-draft-store";

const NONE = new Map<string, { width: number; height: number }>();

/** The builder's box, as `useCanvasRendering` derives it: the content box of the draft plus the padding. */
function deriveBounds() {
	const content = calculateContentBounds(getDraft().foundation, [], [], [], [], NONE, NONE, NONE);
	if (content) useAdminCanvasStore.getState().autoDetectBoundingBox(content, true);
	return useAdminCanvasStore.getState().boundingBox;
}

beforeEach(() => {
	endBuilderSession();
	useMapDraftStore.getState().load(makeFloor(), spaceTypes);
});

describe("builder bounds", () => {
	it("are the draft's walls plus 48 px, whatever the stored trace says", () => {
		expect(makeFloor().trace?.bounds).toEqual({ x: -20, y: -20, width: 440, height: 340 });
		expect(deriveBounds()).toEqual({ x: -48, y: -48, width: 496, height: 396 });
	});

	it("follow a wall vertex moved in the draft, growing and shrinking", () => {
		const walls = useFoundationEditStore.getState();
		walls.updateVertex("c", 600, 450);
		expect(deriveBounds()).toEqual({ x: -48, y: -48, width: 696, height: 546 });

		walls.updateVertex("c", 400, 300);
		expect(deriveBounds()).toEqual({ x: -48, y: -48, width: 496, height: 396 });
	});

	it("are tool state: deriving them leaves the draft and its history alone", () => {
		const { doc, past } = useMapDraftStore.getState();
		deriveBounds();
		expect(useMapDraftStore.getState().doc).toBe(doc);
		expect(useMapDraftStore.getState().past).toBe(past);
	});
});
