/**
 * useSectionVertexEditing Hook
 *
 * Orchestrates vertex editing interactions for sections in admin mode:
 * - Double-click section to enter edit mode
 * - Click vertex to select, Shift+click for multi-select
 * - Drag vertex to move (60fps via module-level state)
 * - Vertex merge: drag near another vertex → merge on drop
 * - Double-click edge to insert vertex
 *
 * Keyboard shortcuts have been moved to useAdminKeyboard.
 */

import { distance, pointInPolygon } from "@app/map-core";
import { useCallback, useRef } from "react";
import {
	hitTestEditingSection,
	hitTestSectionVertices,
} from "../components/canvas/section-hit-testing";
import { snapMovedVertex } from "../lib/draw-snap";
import { useSectionEditStore } from "../store/section-edit-store";
import { getDraft } from "../store/map-draft-store";

interface UseSectionVertexEditingParams {
	isEditMode: boolean;
	getWorldPosition: (clientX: number, clientY: number) => { x: number; y: number } | null;
	getScale: () => number;
	requestRender: () => void;
}

// Module-level drag state for 60fps performance (no React re-renders during drag)
let vertexDrag: {
	sectionId: string;
	vertexId: string;
	startX: number;
	startY: number;
} | null = null;

/** Module-level merge target for 60fps rendering (read by sections renderer) */
let currentMergeTargetVertexId: string | null = null;

/** Merge threshold in screen pixels (same threshold as foundation vertex editing) */
const MERGE_THRESHOLD = 12;

/** Get current merge target vertex ID — called by sections renderer */
export function getMergeTargetVertexId(): string | null {
	return currentMergeTargetVertexId;
}

/**
 * Find the closest vertex within merge distance during drag.
 * Vertex merge logic for section editing.
 */
function findMergeTarget(
	pos: { x: number; y: number },
	vertices: Array<{ id: string; x: number; y: number }>,
	excludeIds: Set<string>,
	scale: number,
): string | null {
	const mergeDistance = MERGE_THRESHOLD / scale;
	for (const vertex of vertices) {
		if (excludeIds.has(vertex.id)) continue;
		const dist = distance(pos, vertex);
		if (dist < mergeDistance) {
			return vertex.id;
		}
	}
	return null;
}

export function useSectionVertexEditing({
	isEditMode,
	getWorldPosition,
	getScale,
	requestRender,
}: UseSectionVertexEditingParams) {
	const store = useSectionEditStore;
	const editingSectionId = store((s) => s.editingSectionId);
	const isEditingRef = useRef(editingSectionId);
	isEditingRef.current = editingSectionId;

	// ── Double-click handler (enter edit mode or insert vertex) ──────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: getState() is a stable Zustand reference
	const handleDoubleClick = useCallback(
		(clientX: number, clientY: number): string | null => {
			if (!isEditMode) return null;

			const worldPos = getWorldPosition(clientX, clientY);
			if (!worldPos) return null;

			const state = store.getState();
			const scale = getScale();

			// If already editing a section, check for edge hit → insert vertex
			if (state.editingSectionId) {
				const section = getDraft().sections.get(state.editingSectionId);
				if (!section) return null;

				const hit = hitTestEditingSection(worldPos, section, scale);
				if (hit?.type === "edge") {
					const insertPos = { x: Math.round(hit.closest.x), y: Math.round(hit.closest.y) };
					state.insertSectionVertex(hit.startVertexId, insertPos.x, insertPos.y, hit.ringIndex);
					requestRender();
					return null;
				}
			}

			// Not editing: hit-test all sections at click point → enter edit mode
			if (!state.editingSectionId) {
				for (const [sectionId, section] of getDraft().sections) {
					// Use outer ring (ring 0) for point-in-polygon test
					const outerRing = section.rings[0];
					if (!outerRing || outerRing.length < 3) continue;

					if (pointInPolygon(worldPos, outerRing)) {
						state.enterSectionEditMode(sectionId);
						requestRender();
						return sectionId;
					}
				}
			}

			return null;
		},
		[isEditMode, getWorldPosition, getScale, requestRender],
	);

	// ── Pointer down handler (vertex selection + start drag) ─────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: getState() is a stable Zustand reference
	const handlePointerDown = useCallback(
		(clientX: number, clientY: number, shiftKey: boolean) => {
			if (!isEditMode || !isEditingRef.current) return false;

			const worldPos = getWorldPosition(clientX, clientY);
			if (!worldPos) return false;

			const state = store.getState();
			const section = getDraft().sections.get(state.editingSectionId ?? "");
			if (!section) return false;

			const scale = getScale();
			const hit = hitTestSectionVertices(worldPos, section, scale);

			if (hit) {
				// Select vertex
				if (shiftKey) {
					// Toggle selection
					const newSelection = new Set(state.vertexSelection.selectedIds);
					if (newSelection.has(hit.vertexId)) {
						newSelection.delete(hit.vertexId);
					} else {
						newSelection.add(hit.vertexId);
					}
					// We need to update the store directly — use the raw set approach
					useSectionEditStore.setState({
						vertexSelection: {
							...state.vertexSelection,
							selectedIds: newSelection,
							activeId: hit.vertexId,
							activeRingIndex: hit.ringIndex,
						},
					});
				} else {
					useSectionEditStore.setState({
						vertexSelection: {
							selectedIds: new Set([hit.vertexId]),
							activeId: hit.vertexId,
							activeRingIndex: hit.ringIndex,
						},
					});
				}

				// Start drag
				vertexDrag = {
					sectionId: section.id,
					vertexId: hit.vertexId,
					startX: worldPos.x,
					startY: worldPos.y,
				};

				// Clear merge target at drag start
				currentMergeTargetVertexId = null;

				requestRender();
				return true; // consumed the event
			}

			return false;
		},
		[isEditMode, getWorldPosition, getScale, requestRender],
	);

	// ── Pointer move handler (drag vertex at 60fps + merge detection) ────

	// biome-ignore lint/correctness/useExhaustiveDependencies: getState() is a stable Zustand reference
	const handlePointerMove = useCallback(
		(clientX: number, clientY: number) => {
			if (!vertexDrag) return false;

			const worldPos = getWorldPosition(clientX, clientY);
			if (!worldPos) return false;

			const state = store.getState();

			// Line up with the section's vertices that are not being moved
			const movingIds = state.vertexSelection.selectedIds;
			const dragId = vertexDrag.vertexId;
			const others = (getDraft().sections.get(vertexDrag.sectionId)?.rings.flat() ?? []).filter(
				(v) => v.id !== dragId && !movingIds.has(v.id),
			);
			const snappedPos = snapMovedVertex(worldPos, others, getScale());

			// Update vertex position directly in store (triggers re-render)
			state.updateSectionVertex(vertexDrag.vertexId, snappedPos.x, snappedPos.y);

			// Merge detection: find nearby vertex to merge into
			const section = getDraft().sections.get(vertexDrag.sectionId);
			if (section) {
				const scale = getScale();
				const selectedIds = state.vertexSelection.selectedIds;
				// Collect all vertices from all rings
				const allVertices = section.rings.flat();
				currentMergeTargetVertexId = findMergeTarget(snappedPos, allVertices, selectedIds, scale);
			}

			requestRender();
			return true;
		},
		[getWorldPosition, getScale, requestRender],
	);

	// ── Pointer up handler (complete drag, execute merge if target) ──────

	// biome-ignore lint/correctness/useExhaustiveDependencies: getState() is a stable Zustand reference
	const handlePointerUp = useCallback(() => {
		if (!vertexDrag) return false;

		// Execute merge if there's a merge target
		if (currentMergeTargetVertexId) {
			store.getState().mergeSectionVertices(vertexDrag.vertexId, currentMergeTargetVertexId);
		}

		vertexDrag = null;
		currentMergeTargetVertexId = null;
		requestRender();
		return true;
	}, [requestRender]);

	return {
		handleDoubleClick,
		handlePointerDown,
		handlePointerMove,
		handlePointerUp,
		editingSectionId,
	};
}
