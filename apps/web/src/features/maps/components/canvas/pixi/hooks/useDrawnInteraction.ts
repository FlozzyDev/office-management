/**
 * Pointer gestures for the drawn elements (counters, cabinets, panels and
 * stairs). They have no display objects of their own, so everything is
 * picked by maths from map-core: handles of the selected element first, then
 * the element under the pointer.
 *
 * Active only on the Design → Counters and Design → Stairs tabs.
 * - Shape tool: drag draws a rectangle (a click drops one at a usual size);
 *   a click places a stair of the chosen kind. It never picks what is there.
 * - Select tool: click selects, drag moves (a counter snaps to the alignment
 *   guides), Alt+drag moves a copy of a counter, handles resize and rotate.
 *
 * One undo step per gesture: the draft is checkpointed before the first
 * change of a drag.
 */

import type { TraceRect, TraceStair } from "@/lib/api/places";
import {
	EDIT_HANDLE_RADIUS,
	type Point,
	type RectHandleId,
	type StairHandleId,
	dragStairHandle,
	hitTestHandles,
	hitTestRects,
	hitTestStairs,
	moveStair,
	rectFromDrag,
	rectHandles,
	resizeRect,
	rotationFromHandle,
	stairHandles,
} from "@app/map-core";
import { useCallback, useRef } from "react";
import { replaceStair, updateRect } from "../../../../lib/draft-structure";
import { useDrawnEditStore } from "../../../../store/drawn-edit-store";
import { checkpointDraft, getDraft, patchDraft } from "../../../../store/map-draft-store";
import type { SectionTool } from "../../../../store/section-edit-store";
import { useSelectionStore } from "../../../../store/selection-store";
import { clearPlacementGuides, snapFreeBox } from "../canvas-interaction";
import { getFloorMetrics } from "../floor-metrics";

interface UseDrawnInteractionParams {
	isEditMode: boolean;
	activeSectionTool: SectionTool;
	getWorldPosition: (clientX: number, clientY: number) => Point | null;
	getViewportScale: () => number;
}

export interface UseDrawnInteractionReturn {
	handleDrawnPointerDown: (e: PointerEvent) => boolean;
	handleDrawnPointerMove: (e: PointerEvent) => void;
	handleDrawnPointerUp: () => void;
	/** The counter or stair under a point, for double-click navigation. */
	hitTestDrawn: (point: Point) => { kind: "rect" | "stair"; id: string } | null;
}

/** A drag shorter than this, in screen pixels, is a click. */
const CLICK_SLOP_PX = 4;
const DEFAULT_RECT = { width: 160, height: 48 };

type Gesture =
	| { type: "draw"; from: Point }
	| { type: "move-rect"; id: string; grabX: number; grabY: number; recorded: boolean }
	| { type: "move-stair"; id: string; lastX: number; lastY: number; recorded: boolean }
	| { type: "rect-handle"; id: string; handle: RectHandleId; recorded: boolean }
	| { type: "stair-handle"; id: string; handle: StairHandleId; recorded: boolean };

const findRect = (id: string): TraceRect | undefined =>
	getDraft().rects.find((rect) => rect.id === id);
const findStair = (id: string): TraceStair | undefined =>
	getDraft().stairs.find((stair) => stair.stair_id === id);

function record(gesture: { recorded: boolean }): void {
	if (gesture.recorded) return;
	checkpointDraft();
	gesture.recorded = true;
}

export function useDrawnInteraction({
	isEditMode,
	activeSectionTool,
	getWorldPosition,
	getViewportScale,
}: UseDrawnInteractionParams): UseDrawnInteractionReturn {
	const gestureRef = useRef<Gesture | null>(null);

	const hitTestDrawn = useCallback((point: Point) => {
		const { rects, stairs } = getDraft();
		const rectId = hitTestRects(point, rects);
		if (rectId) return { kind: "rect" as const, id: rectId };
		const stairId = hitTestStairs(point, stairs);
		return stairId ? { kind: "stair" as const, id: stairId } : null;
	}, []);

	const handleDrawnPointerDown = useCallback(
		(e: PointerEvent): boolean => {
			const store = useDrawnEditStore.getState();
			const mode = store.mode;
			if (!isEditMode || !mode) return false;
			if (activeSectionTool !== "select" && activeSectionTool !== "shape") return false;

			const point = getWorldPosition(e.clientX, e.clientY);
			if (!point) return false;
			const scale = getViewportScale() || 1;
			const reach = Math.max(EDIT_HANDLE_RADIUS, 10 / scale);
			const { rects, stairs } = getDraft();
			const selection = useSelectionStore.getState().selection;
			const selectedId =
				selection.type === "drawn" && selection.kind === mode ? selection.id : null;

			const drawing = activeSectionTool === "shape";

			if (mode === "rect") {
				if (drawing) {
					gestureRef.current = { type: "draw", from: point };
					return true;
				}
				const selected = selectedId ? findRect(selectedId) : undefined;
				if (selected) {
					const handle = hitTestHandles(point, rectHandles(selected), reach);
					if (handle) {
						gestureRef.current = { type: "rect-handle", id: selected.id, handle, recorded: false };
						return true;
					}
				}
				let hitId = hitTestRects(point, rects);
				if (!hitId) {
					if (selectedId) useSelectionStore.getState().clearSelection();
					return false;
				}
				if (e.altKey) hitId = store.duplicateRect(hitId, { x: 0, y: 0 }) ?? hitId;
				else useSelectionStore.getState().select({ type: "drawn", kind: "rect", id: hitId });
				const rect = findRect(hitId);
				if (!rect) return true;
				gestureRef.current = {
					type: "move-rect",
					id: hitId,
					grabX: point.x - rect.x,
					grabY: point.y - rect.y,
					recorded: e.altKey,
				};
				return true;
			}

			if (drawing) {
				store.placeStair(point);
				return true;
			}
			const selected = selectedId ? findStair(selectedId) : undefined;
			if (selected) {
				const handle = hitTestHandles(point, stairHandles(selected), reach);
				if (handle) {
					gestureRef.current = {
						type: "stair-handle",
						id: selected.stair_id,
						handle,
						recorded: false,
					};
					return true;
				}
			}
			const hitId = hitTestStairs(point, stairs);
			if (!hitId) {
				if (selectedId) useSelectionStore.getState().clearSelection();
				return false;
			}
			useSelectionStore.getState().select({ type: "drawn", kind: "stair", id: hitId });
			gestureRef.current = {
				type: "move-stair",
				id: hitId,
				lastX: Math.round(point.x),
				lastY: Math.round(point.y),
				recorded: false,
			};
			return true;
		},
		[isEditMode, activeSectionTool, getWorldPosition, getViewportScale],
	);

	const handleDrawnPointerMove = useCallback(
		(e: PointerEvent): void => {
			const gesture = gestureRef.current;
			if (!gesture) return;
			const point = getWorldPosition(e.clientX, e.clientY);
			if (!point) return;
			const metrics = getFloorMetrics();
			const scale = getViewportScale() || 1;

			switch (gesture.type) {
				case "draw": {
					const store = useDrawnEditStore.getState();
					const far =
						Math.hypot(point.x - gesture.from.x, point.y - gesture.from.y) * scale > CLICK_SLOP_PX;
					store.setPreview(
						far ? rectFromDrag(metrics, "preview", store.rectKind, gesture.from, point) : null,
					);
					return;
				}
				case "move-rect": {
					const rect = findRect(gesture.id);
					if (!rect) return;
					const landed = snapFreeBox(
						rect.id,
						{ x: point.x - gesture.grabX, y: point.y - gesture.grabY },
						rect.width,
						rect.height,
						rect.rotation ?? 0,
						scale,
					);
					const { x, y } = landed;
					if (x === rect.x && y === rect.y) return;
					record(gesture);
					patchDraft((draft) => updateRect(draft, rect.id, { x, y }));
					return;
				}
				case "move-stair": {
					const stair = findStair(gesture.id);
					if (!stair) return;
					const x = Math.round(point.x);
					const y = Math.round(point.y);
					if (x === gesture.lastX && y === gesture.lastY) return;
					record(gesture);
					patchDraft((draft) =>
						replaceStair(draft, moveStair(stair, x - gesture.lastX, y - gesture.lastY)),
					);
					gesture.lastX = x;
					gesture.lastY = y;
					return;
				}
				case "rect-handle": {
					const rect = findRect(gesture.id);
					if (!rect) return;
					record(gesture);
					if (gesture.handle === "rotate") {
						const rotation = rotationFromHandle(rect, point, e.shiftKey ? 0 : 15);
						patchDraft((draft) => updateRect(draft, rect.id, { rotation }));
					} else {
						const next = resizeRect(metrics, rect, gesture.handle, point);
						patchDraft((draft) => updateRect(draft, rect.id, next));
					}
					return;
				}
				case "stair-handle": {
					const stair = findStair(gesture.id);
					if (!stair) return;
					record(gesture);
					const next = dragStairHandle(metrics, stair, gesture.handle, point);
					patchDraft((draft) => replaceStair(draft, next));
					return;
				}
			}
		},
		[getWorldPosition, getViewportScale],
	);

	const handleDrawnPointerUp = useCallback((): void => {
		const gesture = gestureRef.current;
		gestureRef.current = null;
		if (!gesture) return;
		clearPlacementGuides();
		if (gesture.type !== "draw") return;

		const store = useDrawnEditStore.getState();
		const preview = store.preview;
		store.setPreview(null);
		if (preview) {
			const { id: _id, ...rect } = preview;
			store.addRect(rect);
			return;
		}
		store.addRect({
			kind: store.rectKind,
			x: Math.round(gesture.from.x),
			y: Math.round(gesture.from.y),
			...DEFAULT_RECT,
			rotation: 0,
		});
	}, []);

	return { handleDrawnPointerDown, handleDrawnPointerMove, handleDrawnPointerUp, hitTestDrawn };
}
