import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	clearAllSizeOverrides,
	setSizeChangeCallback,
} from "../components/canvas/pixi/entity-size";
import {
	type ResizableContainer,
	createEntityResizeHandle,
} from "../components/canvas/pixi/utils/entity-resize";
import { useEntityDrag } from "../hooks/admin-mode/useEntityDrag";
import { DESK_1, DESK_2, makeFloor, spaceTypes } from "../lib/__tests__/floor-fixture";
import { endBuilderSession } from "../lib/builder-session";
import { undoDraft } from "../lib/draft-history";
import { getDraft, useMapDraftStore } from "../store/map-draft-store";

interface HandleOptions {
	onResizeStart: () => void;
	onResizeMove: (size: { width: number; height: number }) => void;
	onResizeEnd: () => void;
}

const captured = vi.hoisted(() => ({ options: null as unknown }));

vi.mock("../components/canvas/pixi/utils/entity-handles", () => ({
	createResizeHandle: (options: unknown) => {
		captured.options = options;
		return { handle: {}, sizeOverlay: {}, updatePosition: () => {} };
	},
}));
vi.mock("../components/canvas/pixi/renderers/entity-shadows", () => ({
	scheduleEntityShadowUpdate: () => {},
}));

const TEMPLATE = { width: 80, height: 56 };
const piece = () => ({ _size: { ...TEMPLATE }, _templateSize: TEMPLATE }) as ResizableContainer;

beforeEach(() => {
	endBuilderSession();
	useMapDraftStore.getState().load(makeFloor(), spaceTypes);
	setSizeChangeCallback(renderHook(() => useEntityDrag()).result.current.handleSizeChange);
});

afterEach(() => {
	setSizeChangeCallback(undefined);
	clearAllSizeOverrides();
});

describe("resizing several selected pieces by one handle", () => {
	it("is one undo step for the whole selection", () => {
		const containers = new Map([
			[DESK_1, piece()],
			[DESK_2, piece()],
		]);
		const start = getDraft().positions;
		createEntityResizeHandle({
			kind: "desk",
			id: DESK_1,
			container: containers.get(DESK_1) as ResizableContainer,
			getSelectedIds: () => [DESK_1, DESK_2],
			getContainer: (id) => containers.get(id),
			applySize: () => {},
		});
		const handle = captured.options as HandleOptions;

		handle.onResizeStart();
		handle.onResizeMove({ width: 100, height: 70 });
		handle.onResizeMove({ width: 120, height: 84 });
		expect(useMapDraftStore.getState().past).toHaveLength(0);
		handle.onResizeEnd();

		const { positions } = getDraft();
		expect(positions[DESK_1]).toMatchObject({ width: 120, height: 84 });
		expect(positions[DESK_2]).toMatchObject({ width: 120, height: 84 });
		expect(useMapDraftStore.getState().past).toHaveLength(1);

		undoDraft();
		expect(getDraft().positions).toEqual(start);
		expect(useMapDraftStore.getState().past).toHaveLength(0);
	});

	it("a handle released where it started records nothing", () => {
		const containers = new Map([
			[DESK_1, piece()],
			[DESK_2, piece()],
		]);
		createEntityResizeHandle({
			kind: "desk",
			id: DESK_1,
			container: containers.get(DESK_1) as ResizableContainer,
			getSelectedIds: () => [DESK_1, DESK_2],
			getContainer: (id) => containers.get(id),
			applySize: () => {},
		});
		const handle = captured.options as HandleOptions;
		handle.onResizeStart();
		handle.onResizeEnd();
		expect(useMapDraftStore.getState().past).toHaveLength(0);
	});
});
