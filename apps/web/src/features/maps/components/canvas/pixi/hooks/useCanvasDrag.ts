/**
 * useCanvasDrag Hook
 *
 * Manages drag interaction for the PixiJS map canvas:
 * - Window-level drag tracking (move/end)
 * - Drag handler registration for renderers
 *
 * Memory fix #4: Cleans up active window listeners on unmount during drag
 */

import type * as PIXI from "pixi.js";
import { useEffect, useMemo, useRef } from "react";
import {
	type DragState,
	type InteractionRefs,
	createDragEndHandler,
	createDragMoveHandler,
	createIsDragInProgressFn,
	createStartDragFn,
} from "../canvas-interaction";
import type { RenderCallbacks } from "../canvas-rendering";
import { clearDragHandler, setActiveDragIds, setDragHandler } from "../drag-manager";

interface UseCanvasDragParams {
	containerRef: React.RefObject<HTMLDivElement | null>;
	viewportRef: React.RefObject<PIXI.Container | null>;
	isEditModeRef: React.RefObject<boolean>;
	contentBoundsRef: React.RefObject<{
		x: number;
		y: number;
		width: number;
		height: number;
	}>;
	callbacksRef: React.RefObject<RenderCallbacks>;
}

export function useCanvasDrag(params: UseCanvasDragParams): void {
	const { containerRef, viewportRef, isEditModeRef, contentBoundsRef, callbacksRef } = params;

	const dragStateRef = useRef<DragState | null>(null);

	const interactionRefs: InteractionRefs = useMemo(
		() => ({
			containerRef,
			viewportRef,
			dragStateRef,
			isEditModeRef,
			contentBoundsRef,
			callbacksRef,
		}),
		[containerRef, viewportRef, isEditModeRef, contentBoundsRef, callbacksRef],
	);

	const handleDragMove = useMemo(() => createDragMoveHandler(interactionRefs), [interactionRefs]);

	const handleDragEnd = useMemo(
		() => createDragEndHandler(interactionRefs, handleDragMove),
		[interactionRefs, handleDragMove],
	);

	const startDrag = useMemo(
		() => createStartDragFn(interactionRefs, handleDragMove, handleDragEnd),
		[interactionRefs, handleDragMove, handleDragEnd],
	);

	const isDragInProgress = useMemo(() => createIsDragInProgressFn(dragStateRef), []);

	// Register the drag handler so renderers can use it
	useEffect(() => {
		const wrappedStartDrag = (dragParams: {
			id: string;
			type: "space" | "icon" | "object" | "iconLabel" | "label";
			container: PIXI.Container;
			mouseX: number;
			mouseY: number;
			onSelectCallback?: () => void;
			onDragComplete?: (position: {
				x: number;
				y: number;
				rotation?: number;
			}) => void;
			groupItems?: Array<{
				id: string;
				container: PIXI.Container;
				startX: number;
				startY: number;
			}>;
			onGroupDragComplete?: (positions: Array<{ id: string; x: number; y: number }>) => void;
			liftEffect?: {
				footprintW: number;
				footprintH: number;
				offsetX?: number;
				offsetY?: number;
			};
		}) => {
			startDrag(
				dragParams.id,
				dragParams.type,
				dragParams.container,
				dragParams.mouseX,
				dragParams.mouseY,
				dragParams.onSelectCallback,
				dragParams.onDragComplete,
				dragParams.groupItems,
				dragParams.onGroupDragComplete,
				dragParams.liftEffect,
			);
		};

		setDragHandler(wrappedStartDrag, isDragInProgress);

		return () => {
			clearDragHandler();

			// Fix #4: Clean up active window listeners if unmounting during drag
			if (dragStateRef.current) {
				window.removeEventListener("mousemove", handleDragMove);
				window.removeEventListener("mouseup", handleDragEnd);
				dragStateRef.current = null;
				setActiveDragIds(null);
			}
		};
	}, [startDrag, isDragInProgress, handleDragMove, handleDragEnd]);
}
