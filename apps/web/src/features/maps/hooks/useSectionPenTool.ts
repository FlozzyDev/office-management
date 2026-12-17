/**
 * useSectionPenTool - Pen tool for drawing new section polygons
 *
 * Pen tool for drawing section polygons. Only handles section
 * drawing mode (click to place vertices, click first vertex to close).
 */

import { distance } from "@app/map-core";
import type { SectionType } from "@app/map-core";
import { useCallback } from "react";
import { snapSectionPenPoint } from "../lib/draw-snap";
import { useEditorUIStore } from "../store/editor-ui-store";
import { useSectionEditStore } from "../store/section-edit-store";

/**
 * Pick the SectionType the pen tool should create based on the active L1/L2
 * tabs. Walls → Filler creates wall-filler polygons; every other context
 * (Areas tabs, etc.) creates a regular space-area polygon that gets linked to
 * a Space immediately after creation.
 */
function resolvePenSectionType(): SectionType {
	const ui = useEditorUIStore.getState();
	if (ui.activeL1 === "walls" && ui.activeL2 === "filler") return "wall-filler";
	return "space-area";
}

interface UseSectionPenToolParams {
	isEditMode: boolean;
	getWorldPosition: (clientX: number, clientY: number) => { x: number; y: number } | null;
	getScale: () => number;
	onSectionCreated?: (sectionId: string) => void;
}

interface UseSectionPenToolReturn {
	handlePenClick: (clientX: number, clientY: number, shiftKey: boolean) => void;
	handlePenKeyDown: (e: KeyboardEvent) => void;
}

export function useSectionPenTool({
	isEditMode,
	getWorldPosition,
	getScale,
	onSectionCreated,
}: UseSectionPenToolParams): UseSectionPenToolReturn {
	const handlePenClick = useCallback(
		(clientX: number, clientY: number, shiftKey: boolean) => {
			if (!isEditMode) return;

			const worldPos = getWorldPosition(clientX, clientY);
			if (!worldPos) return;

			const store = useSectionEditStore.getState();
			const { isDrawingSection, drawingPoints } = store;

			const scale = getScale();
			const pos = snapSectionPenPoint(
				worldPos,
				isDrawingSection ? drawingPoints : [],
				scale,
				shiftKey,
			);

			if (!isDrawingSection) {
				// Start new drawing
				store.startDrawingSection([pos.x, pos.y]);
				return;
			}

			// Check if clicking near the first vertex to close the polygon
			if (drawingPoints.length >= 3) {
				const firstPoint = drawingPoints[0];
				const closeThreshold = 10 / scale;
				const dist = distance(worldPos, {
					x: firstPoint[0],
					y: firstPoint[1],
				});

				if (dist <= closeThreshold) {
					const newSectionId = store.finishDrawingSection(resolvePenSectionType());
					if (newSectionId) onSectionCreated?.(newSectionId);
					return;
				}
			}

			// Add point to drawing
			store.addDrawingPoint([pos.x, pos.y]);
		},
		[isEditMode, getWorldPosition, getScale, onSectionCreated],
	);

	const handlePenKeyDown = useCallback(
		(e: KeyboardEvent) => {
			if (!isEditMode) return;

			const store = useSectionEditStore.getState();
			if (!store.isDrawingSection) return;

			if (e.key === "Enter") {
				e.preventDefault();
				if (store.drawingPoints.length >= 3) {
					const newSectionId = store.finishDrawingSection(resolvePenSectionType());
					if (newSectionId) onSectionCreated?.(newSectionId);
				} else {
					store.cancelDrawingSection();
				}
			} else if (e.key === "Escape") {
				e.preventDefault();
				store.cancelDrawingSection();
			}
		},
		[isEditMode, onSectionCreated],
	);

	return { handlePenClick, handlePenKeyDown };
}
