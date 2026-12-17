/**
 * useWindowInteraction Hook
 *
 * Handles the window gestures in admin mode:
 *
 * 1. Window-tool press-drag-release placement:
 *    - pointerdown on a wall (within snap range) → store the snapped
 *      anchor (x1, y1) + wallType + wall endpoints in a draft ref.
 *    - pointermove → project the cursor onto the SAME wall (clamped to
 *      the wall's endpoints), update the draft `x2/y2`.
 *    - pointerup → if the drag covered a meaningful length, call
 *      `addWindow(...)`. Clicking an existing window deletes it.
 *
 * 2. Select-tool gestures (window edit mode):
 *    - **Move**: pointerdown on a window selects it; dragging slides it
 *      along whichever wall the cursor snaps to, length preserved, kept
 *      inside the wall, centring on the wall midpoint when close to it.
 *    - **Resize**: pointerdown on an END HANDLE of the already-selected
 *      window (`hitTestWindowEnd`, screen-sized radius) drags that end along
 *      the window's own wall — clamped to the wall, in whole pixels, never
 *      past the other end, `MIN_WINDOW_LENGTH_PX` minimum. Handles are drawn by
 *      `renderers/windows.ts`; the hit-test here is what makes them live.
 *    - **Alt+drag clone**: Alt held on pointerdown drags a GHOST (the
 *      window-preview layer's drag footprint) instead of the window; release
 *      on a wall adds a new window there and selects it. An Alt-click with
 *      no movement adds nothing.
 *
 * Undo: a move/resize gesture pushes ONE history snapshot right before its
 * first store write, so a single undo restores the pre-drag window. (The
 * old code snapshotted on release, after the move — the first undo was a
 * no-op and the original position was unrecoverable.) Placement and clone
 * go through `addWindow`, which snapshots itself.
 *
 * All the 1-D wall math lives in `lib/window-geometry.ts` (pure, tested).
 */

import type { FoundationNode, WindowInstance } from "@app/map-core";
import {
	WINDOW_END_HANDLE_HIT_PX,
	type WindowEnd,
	type WindowEndpoints,
	hitTestWindowEnd,
	moveWindowOnSegment,
	resizeWindowEnd,
	snapPointToSegment,
	windowLength,
} from "@/features/maps/lib/window-geometry";
import { snapToNearestWall } from "@app/map-core";
import { useCallback, useRef } from "react";
import { getWallMidpointReach } from "../../../../store/admin-canvas-store";
import type { SectionTool } from "../../../../store/section-edit-store";
import { useSelectionStore } from "../../../../store/selection-store";
import { useWindowEditStore } from "../../../../store/window-edit-store";
import { getFloorMetrics } from "../floor-metrics";
import {
	type WindowPreviewState,
	renderWindowPreview,
	setWindowPreviewState,
} from "../renderers/window-preview";
import type { PixiLayers } from "../setup";
import { hitTestWindows } from "@app/map-core";
import { getDraft } from "../../../../store/map-draft-store";

interface UseWindowInteractionParams {
	isEditMode: boolean;
	activeSectionTool: SectionTool;
	foundation: FoundationNode | null;
	layersRef: React.RefObject<PixiLayers | null>;
	getWorldPosition: (clientX: number, clientY: number) => { x: number; y: number } | null;
	/** Current viewport zoom — end handles are hit-tested at a screen size. */
	getViewportScale: () => number;
}

export interface UseWindowInteractionReturn {
	handleWindowPointerDown: (e: PointerEvent) => boolean;
	handleWindowPointerMove: (e: PointerEvent) => void;
	handleWindowPointerUp: () => void;
	/**
	 * Pure helper used by the canvas pointermove handler to render a wall-
	 * anchored hover affordance (dot + strip highlight) when the window tool
	 * is active. Returns null when no wall is in snap range. The caller is
	 * responsible for clearing the preview when the tool deactivates / when
	 * a drag is in progress (the drag state owns the preview at that point).
	 */
	computeWindowHoverPreview: (worldPos: { x: number; y: number }) => WindowPreviewState | null;
	/** True while any window gesture is in progress — pointermove should
	 *  defer to the drag rather than overwriting it with a hover preview. */
	isDragging: () => boolean;
}

/** Minimum drag distance (px) before a placed window is committed. Below
 *  this we treat the gesture as a click and drop the draft. */
const MIN_WINDOW_LENGTH = 8;

/** Snap range (world px) from the cursor to a wall for every gesture. */
const WALL_SNAP_RANGE = 30;

type WallType = "exterior" | "interior";

interface Segment {
	from: { x: number; y: number };
	to: { x: number; y: number };
}

type DragState =
	| {
			kind: "placement";
			x1: number;
			y1: number;
			x2: number;
			y2: number;
			wallType: WallType;
			seg: Segment;
	  }
	| {
			kind: "move";
			windowId: string;
			original: WindowInstance;
			length: number;
			historyPushed: boolean;
	  }
	| {
			kind: "resize";
			windowId: string;
			movingEnd: WindowEnd;
			/** The wall the window sits on, fixed for the whole gesture. */
			seg: Segment;
			historyPushed: boolean;
	  }
	| {
			kind: "clone";
			source: WindowInstance;
			length: number;
			/** Where the ghost currently sits; null until the pointer moved onto a wall. */
			ghost: (WindowEndpoints & { wallType: WallType }) | null;
	  };

function segmentOf(snap: { segFrom: { x: number; y: number }; segTo: { x: number; y: number } }) {
	return { from: snap.segFrom, to: snap.segTo };
}

export function useWindowInteraction({
	isEditMode,
	activeSectionTool,
	foundation,
	layersRef,
	getWorldPosition,
	getViewportScale,
}: UseWindowInteractionParams): UseWindowInteractionReturn {
	const dragRef = useRef<DragState | null>(null);

	const renderPreview = useCallback(() => {
		const layer = layersRef.current?.windowPreview;
		if (layer) renderWindowPreview(layer);
	}, [layersRef]);

	const clearPreview = useCallback(() => {
		setWindowPreviewState(null);
		renderPreview();
	}, [renderPreview]);

	const showGhost = useCallback(
		(g: WindowEndpoints & { wallType: WallType }) => {
			setWindowPreviewState({ kind: "drag", ...g });
			renderPreview();
		},
		[renderPreview],
	);

	const handleWindowPointerDown = useCallback(
		(e: PointerEvent): boolean => {
			if (!isEditMode || !foundation) return false;
			const worldPos = getWorldPosition(e.clientX, e.clientY);
			if (!worldPos) return false;

			const { windows } = getDraft();

			const { removeWindow, pushHistory, isWindowEditMode } = useWindowEditStore.getState();

			// ── Window tool: click existing = delete, else start placement drag ──
			if (activeSectionTool === "window") {
				const hitWindowId = hitTestWindows(worldPos, windows.values(), getFloorMetrics());
				if (hitWindowId) {
					pushHistory();
					removeWindow(hitWindowId);
					return true;
				}

				const snap = snapToNearestWall(worldPos, foundation, WALL_SNAP_RANGE);
				if (!snap) return false;

				const seg = segmentOf(snap);
				const anchor = snapPointToSegment(seg, snap);

				dragRef.current = {
					kind: "placement",
					x1: anchor.x,
					y1: anchor.y,
					x2: anchor.x,
					y2: anchor.y,
					wallType: snap.edgeType,
					seg,
				};
				showGhost({
					x1: anchor.x,
					y1: anchor.y,
					x2: anchor.x,
					y2: anchor.y,
					wallType: snap.edgeType,
				});
				return true;
			}

			if (activeSectionTool !== "select" || !isWindowEditMode) return false;

			// ── Resize: an end handle of the SELECTED window wins over body hits
			//    (the body hit-test's padding covers both ends). ──
			const selection = useSelectionStore.getState().selection;
			const selectedId = selection.type === "window" ? selection.windowId : null;
			const selected = selectedId ? windows.get(selectedId) : undefined;
			if (selected && !e.altKey) {
				const radius = WINDOW_END_HANDLE_HIT_PX / Math.max(getViewportScale(), 0.0001);
				const end = hitTestWindowEnd(worldPos, selected, radius);
				if (end) {
					const mid = { x: (selected.x1 + selected.x2) / 2, y: (selected.y1 + selected.y2) / 2 };
					const snap = snapToNearestWall(mid, foundation, WALL_SNAP_RANGE);
					if (!snap) return false;
					dragRef.current = {
						kind: "resize",
						windowId: selected.id,
						movingEnd: end,
						seg: segmentOf(snap),
						historyPushed: false,
					};
					return true;
				}
			}

			const hitWindowId = hitTestWindows(worldPos, windows.values(), getFloorMetrics());
			if (!hitWindowId) return false;
			const w = windows.get(hitWindowId);
			if (!w) return false;

			// ── Alt+drag: clone. The source stays put; a ghost follows the cursor. ──
			if (e.altKey) {
				useSelectionStore.getState().select({ type: "window", windowId: hitWindowId });
				dragRef.current = { kind: "clone", source: w, length: windowLength(w), ghost: null };
				return true;
			}

			// ── Move ──
			useSelectionStore.getState().select({ type: "window", windowId: hitWindowId });
			dragRef.current = {
				kind: "move",
				windowId: hitWindowId,
				original: { ...w },
				length: windowLength(w),
				historyPushed: false,
			};
			return true;
		},
		[isEditMode, activeSectionTool, foundation, getWorldPosition, getViewportScale, showGhost],
	);

	const handleWindowPointerMove = useCallback(
		(e: PointerEvent): void => {
			const drag = dragRef.current;
			if (!drag || !foundation) return;
			const worldPos = getWorldPosition(e.clientX, e.clientY);
			if (!worldPos) return;
			const store = useWindowEditStore.getState();

			if (drag.kind === "placement") {
				// The far end follows the cursor along the same wall.
				const snapped = snapPointToSegment(drag.seg, worldPos);
				drag.x2 = snapped.x;
				drag.y2 = snapped.y;
				showGhost({ x1: drag.x1, y1: drag.y1, x2: drag.x2, y2: drag.y2, wallType: drag.wallType });
				return;
			}

			if (drag.kind === "resize") {
				const w = getDraft().windows.get(drag.windowId);
				if (!w) return;
				const next = resizeWindowEnd(w, drag.movingEnd, worldPos, drag.seg);
				if (!next) return;
				if (next.x1 === w.x1 && next.y1 === w.y1 && next.x2 === w.x2 && next.y2 === w.y2) return;
				if (!drag.historyPushed) {
					store.pushHistory();
					drag.historyPushed = true;
				}
				store.updateWindow(drag.windowId, next.x1, next.y1, next.x2, next.y2, w.wallType);
				return;
			}

			// Move + clone: slide along whichever wall the cursor snaps to,
			// preserving the length. Hold the last valid position off-wall.
			const snap = snapToNearestWall(worldPos, foundation, WALL_SNAP_RANGE);
			if (!snap) return;
			const next = moveWindowOnSegment(segmentOf(snap), snap, drag.length, getWallMidpointReach());
			if (!next) return; // wall shorter than the window

			if (drag.kind === "clone") {
				drag.ghost = { ...next, wallType: snap.edgeType };
				showGhost(drag.ghost);
				return;
			}

			const w = getDraft().windows.get(drag.windowId);
			if (!w) return;
			if (next.x1 === w.x1 && next.y1 === w.y1 && next.x2 === w.x2 && next.y2 === w.y2) return;
			if (!drag.historyPushed) {
				store.pushHistory();
				drag.historyPushed = true;
			}
			store.updateWindow(drag.windowId, next.x1, next.y1, next.x2, next.y2, snap.edgeType);
		},
		[getWorldPosition, foundation, showGhost],
	);

	const handleWindowPointerUp = useCallback((): void => {
		const drag = dragRef.current;
		dragRef.current = null;
		if (!drag) {
			clearPreview();
			return;
		}
		const store = useWindowEditStore.getState();

		if (drag.kind === "placement") {
			const len = Math.hypot(drag.x2 - drag.x1, drag.y2 - drag.y1);
			if (len >= MIN_WINDOW_LENGTH) {
				store.addWindow(drag.x1, drag.y1, drag.x2, drag.y2, drag.wallType);
			}
			clearPreview();
			return;
		}

		if (drag.kind === "clone") {
			clearPreview();
			const g = drag.ghost;
			const s = drag.source;
			if (!g || (g.x1 === s.x1 && g.y1 === s.y1 && g.x2 === s.x2 && g.y2 === s.y2)) return;
			const id = store.addWindow(g.x1, g.y1, g.x2, g.y2, g.wallType);
			useSelectionStore.getState().select({ type: "window", windowId: id });
			return;
		}

		if (drag.kind === "move" && drag.historyPushed && foundation) {
			// Every move lands on a wall, but keep the revert as a safety net.
			const w = getDraft().windows.get(drag.windowId);
			if (!w) return;
			const mid = { x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 };
			if (!snapToNearestWall(mid, foundation, WALL_SNAP_RANGE)) {
				const o = drag.original;
				store.updateWindow(drag.windowId, o.x1, o.y1, o.x2, o.y2, o.wallType);
			}
		}
		// Resize commits on every move; nothing left to do on release.
	}, [clearPreview, foundation]);

	const computeWindowHoverPreview = useCallback(
		(worldPos: { x: number; y: number }): WindowPreviewState | null => {
			if (!isEditMode || !foundation) return null;
			if (activeSectionTool !== "window") return null;

			// Hovering an existing window: suppress the hover hint — the window
			// itself shows the delete affordance (matches the door tool's UX).
			const { windows } = getDraft();
			if (hitTestWindows(worldPos, windows.values(), getFloorMetrics())) return null;

			const snap = snapToNearestWall(worldPos, foundation, WALL_SNAP_RANGE);
			if (!snap) return null;

			return {
				kind: "hover",
				x: snap.x,
				y: snap.y,
				wallAngle: snap.wallAngle,
				wallType: snap.edgeType,
			};
		},
		[isEditMode, activeSectionTool, foundation],
	);

	const isDragging = useCallback(() => dragRef.current !== null, []);

	return {
		handleWindowPointerDown,
		handleWindowPointerMove,
		handleWindowPointerUp,
		computeWindowHoverPreview,
		isDragging,
	};
}
