/**
 * useFoundationVertexEditing Hook
 *
 * Orchestrates vertex editing interactions for foundation (walls) in admin mode:
 * - Double-click wall edge to enter foundation edit mode
 * - Double-click edge in edit mode to insert vertex (split edge)
 * - Click vertex to select, Shift+click for multi-select
 * - Pen tool: click edge to split, click vertex-to-vertex to connect
 * - Drag vertex to move (60fps via module-level state)
 * - Vertex merge: drag near another vertex → merge on drop
 */

import { distance } from "@app/map-core";
import { useCallback, useEffect, useRef } from "react";
import {
	hitTestFoundationEdges,
	hitTestFoundationVertices,
} from "../components/canvas/foundation-hit-testing";
import { getFloorMetrics } from "../components/canvas/pixi/floor-metrics";
import { resolveWallPenTarget } from "../components/canvas/wall-pen-target";
import { snapMovedVertex } from "../lib/draw-snap";
import { useAdminCanvasStore } from "../store/admin-canvas-store";
import { useEditorUIStore } from "../store/editor-ui-store";
import { useFoundationEditStore } from "../store/foundation-edit-store";
import { checkpointDraft, getDraft, useMapDraftStore } from "../store/map-draft-store";

interface UseFoundationVertexEditingParams {
	isEditMode: boolean;
	getWorldPosition: (clientX: number, clientY: number) => { x: number; y: number } | null;
	getScale: () => number;
	requestRender: () => void;
}

// Module-level drag state for 60fps performance (no React re-renders during drag)
let foundationVertexDrag: {
	vertexId: string;
	startX: number;
	startY: number;
} | null = null;

/** Edge snap target during drag — if set, drop will split the edge and merge */
let edgeSnapTarget: {
	edgeId: string;
	closest: { x: number; y: number };
} | null = null;

/** Merge threshold in screen pixels */
const MERGE_THRESHOLD = 12;

/**
 * Find the closest vertex within merge distance during drag.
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

export function useFoundationVertexEditing({
	isEditMode,
	getWorldPosition,
	getScale,
	requestRender,
}: UseFoundationVertexEditingParams) {
	const store = useFoundationEditStore;
	const isFoundationEditMode = store((s) => s.isFoundationEditMode);
	const isEditingRef = useRef(isFoundationEditMode);
	isEditingRef.current = isFoundationEditMode;

	// Putting the pen down is "stop drawing": drop the active vertex so the
	// next pen click starts a fresh chain, and prune any vertex no wall uses
	// (the stray from "click once, then switch tools"). Esc, tab switches,
	// exit and Save prune the same way via the store.
	const activeTool = useAdminCanvasStore((s) => s.activeTool);
	// biome-ignore lint/correctness/useExhaustiveDependencies: store.getState is stable (Zustand)
	useEffect(() => {
		if (!isFoundationEditMode || activeTool === "pen") return;
		const state = store.getState();
		if (state.vertexSelection.activeId !== null || state.pruneOrphanVertices() > 0) {
			state.clearVertexSelection();
			requestRender();
		}
	}, [activeTool, isFoundationEditMode, requestRender]);

	// ── Double-click handler (enter edit mode or insert vertex) ──────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: store.getState is stable (Zustand)
	const handleDoubleClick = useCallback(
		(clientX: number, clientY: number): boolean => {
			if (!isEditMode) return false;

			const worldPos = getWorldPosition(clientX, clientY);
			if (!worldPos) return false;

			const state = store.getState();
			const scale = getScale();

			// If already editing: behavior depends on the active tool.
			// Select tool — double-click is a navigation gesture: re-sync the
			// L1/L2 to whichever wall (exterior/interior) the user landed on,
			// no destructive ops. Pen tool — keep the original behavior of
			// inserting a vertex (edge split), preserving the original edge
			// type so the split halves don't get rewritten by wallDrawingMode.
			if (state.isFoundationEditMode) {
				const foundation = getDraft().foundation;
				if (!foundation) return false;

				const edgeHit = hitTestFoundationEdges(worldPos, foundation, scale, getFloorMetrics());
				if (!edgeHit) return false;

				const edge = foundation.edges.find((e) => e.id === edgeHit.edgeId);
				if (!edge) return false;

				const activeTool = useAdminCanvasStore.getState().activeTool;
				if (activeTool !== "pen") {
					// Select (or any non-pen) tool: just sync the tab.
					useEditorUIStore.getState().setActive("walls", edge.type);
					requestRender();
					return true;
				}

				const insertPos = {
					x: Math.round(edgeHit.closest.x),
					y: Math.round(edgeHit.closest.y),
				};

				// Split the wall: a new vertex on it, and two walls of the
				// original type in place of the one.
				useMapDraftStore.getState().gesture(() => {
					const newVertexId = state.addVertex(insertPos.x, insertPos.y, false);
					state.deleteEdge(edgeHit.edgeId);
					state.addEdge(edge.from, newVertexId, edge.type);
					state.addEdge(newVertexId, edge.to, edge.type);
				});

				requestRender();
				return true;
			}

			// Not editing: hit-test wall edges → enter foundation edit mode
			// Also surface the matching L1/L2 (Walls + Exterior or Interior)
			// so the EditDrawer reflects what the user just dove into.
			const foundation = getDraft().foundation;
			if (!foundation) return false;

			const edgeHit = hitTestFoundationEdges(worldPos, foundation, scale, getFloorMetrics());
			if (edgeHit) {
				const hitEdge = foundation.edges.find((e) => e.id === edgeHit.edgeId);
				const l2 = hitEdge?.type === "interior" ? "interior" : "exterior";
				useEditorUIStore.getState().setActive("walls", l2);
				state.enterFoundationEditMode();
				requestRender();
				return true;
			}

			return false;
		},
		[isEditMode, getWorldPosition, getScale, requestRender],
	);

	// ── Pointer down handler (vertex selection + start drag) ─────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: store.getState is stable (Zustand)
	const handlePointerDown = useCallback(
		(clientX: number, clientY: number, shiftKey: boolean): boolean => {
			if (!isEditMode || !isEditingRef.current) return false;

			const worldPos = getWorldPosition(clientX, clientY);
			if (!worldPos) return false;

			const state = store.getState();
			const foundation = getDraft().foundation;
			if (!foundation) return false;

			const scale = getScale();
			const hit = hitTestFoundationVertices(worldPos, foundation, scale);

			if (hit) {
				// Select vertex
				state.selectVertex(hit, shiftKey);

				checkpointDraft();
				foundationVertexDrag = {
					vertexId: hit,
					startX: worldPos.x,
					startY: worldPos.y,
				};

				// Clear merge/snap targets at drag start
				state.setMergeTarget(null);
				edgeSnapTarget = null;

				requestRender();
				return true; // consumed the event
			}

			// A click on a wall segment selects it (Delete removes it).
			if (useAdminCanvasStore.getState().activeTool === "select") {
				const edgeHit = hitTestFoundationEdges(worldPos, foundation, scale, getFloorMetrics());
				state.selectEdge(edgeHit?.edgeId ?? null);
				if (edgeHit) {
					requestRender();
					return true;
				}
			}

			return false;
		},
		[isEditMode, getWorldPosition, getScale, requestRender],
	);

	// ── Pointer move handler (drag vertex at 60fps + merge detection) ────

	// biome-ignore lint/correctness/useExhaustiveDependencies: store.getState is stable (Zustand)
	const handlePointerMove = useCallback(
		(clientX: number, clientY: number): boolean => {
			if (!foundationVertexDrag) return false;

			const worldPos = getWorldPosition(clientX, clientY);
			if (!worldPos) return false;

			const state = store.getState();

			// Line up with the vertices that are not being moved
			const movingIds = state.vertexSelection.selectedIds;
			const dragId = foundationVertexDrag.vertexId;
			const others = (getDraft().foundation?.vertices ?? []).filter(
				(v) => v.id !== dragId && !movingIds.has(v.id),
			);
			const snappedPos = snapMovedVertex(worldPos, others, getScale());

			// Update vertex position directly in store
			state.updateVertex(foundationVertexDrag.vertexId, snappedPos.x, snappedPos.y);

			// Merge detection: find nearby vertex to merge into
			const foundation = getDraft().foundation;
			if (foundation) {
				const scale = getScale();
				const selectedIds = state.vertexSelection.selectedIds;
				const mergeTarget = findMergeTarget(snappedPos, foundation.vertices, selectedIds, scale);
				state.setMergeTarget(mergeTarget);

				// Edge snap detection: if no vertex merge target, check for nearby edges
				if (mergeTarget) {
					edgeSnapTarget = null;
				} else {
					const edgeHit = hitTestFoundationEdges(snappedPos, foundation, scale, getFloorMetrics());
					// Only snap to edges the dragged vertex is NOT already connected to
					if (edgeHit) {
						const edge = foundation.edges.find((e) => e.id === edgeHit.edgeId);
						if (edge && edge.from !== dragId && edge.to !== dragId) {
							const closest = {
								x: Math.round(edgeHit.closest.x),
								y: Math.round(edgeHit.closest.y),
							};
							edgeSnapTarget = { edgeId: edgeHit.edgeId, closest };
							// Snap vertex to the edge for visual feedback
							state.updateVertex(dragId, closest.x, closest.y);
						} else {
							edgeSnapTarget = null;
						}
					} else {
						edgeSnapTarget = null;
					}
				}
			}

			requestRender();
			return true;
		},
		[getWorldPosition, getScale, requestRender],
	);

	// ── Pointer up handler (complete drag, execute merge if target) ──────

	// biome-ignore lint/correctness/useExhaustiveDependencies: store.getState is stable (Zustand)
	const handlePointerUp = useCallback((): boolean => {
		if (!foundationVertexDrag) return false;

		const state = store.getState();

		// Execute merge if there's a vertex merge target
		// A drop on a vertex or a wall belongs to the drag's own undo step.
		const draftStore = useMapDraftStore.getState();
		const mergeTargetId = state.mergeTargetVertexId;
		const draggedId = foundationVertexDrag.vertexId;
		if (mergeTargetId) {
			draftStore.extendStep(() => state.mergeVertices(draggedId, mergeTargetId));
		} else if (edgeSnapTarget) {
			// Edge snap: split the target edge, then merge dragged vertex into the split point
			const foundation = getDraft().foundation;
			const snapEdgeId = edgeSnapTarget.edgeId;
			const edge = foundation?.edges.find((e) => e.id === snapEdgeId);
			const snapPoint = edgeSnapTarget.closest;
			if (edge && foundation) {
				draftStore.extendStep(() => {
					const newVertexId = state.addVertex(snapPoint.x, snapPoint.y, false);
					state.deleteEdge(snapEdgeId);
					state.addEdge(edge.from, newVertexId, edge.type);
					state.addEdge(newVertexId, edge.to, edge.type);
					state.mergeVertices(draggedId, newVertexId);
				});
			}
		}

		edgeSnapTarget = null;
		foundationVertexDrag = null;
		state.setMergeTarget(null);
		requestRender();
		return true;
	}, [requestRender]);

	// ── Pen tool click handler (add vertex / select vertex / split edge / connect vertices) ──

	// biome-ignore lint/correctness/useExhaustiveDependencies: store.getState is stable (Zustand)
	const handlePenClick = useCallback(
		(clientX: number, clientY: number, shiftKey: boolean): void => {
			if (!isEditMode || !isEditingRef.current) return;

			const worldPos = getWorldPosition(clientX, clientY);
			if (!worldPos) return;

			const state = store.getState();
			const foundation = getDraft().foundation;
			const scale = getScale();

			// The click commits the point the preview line showed.
			const target = resolveWallPenTarget(
				worldPos,
				foundation,
				state.vertexSelection.activeId,
				scale,
				shiftKey,
				getFloorMetrics(),
			);

			// An existing vertex: connect to it (edge chaining, closing a loop)
			if (target.vertexId) {
				const activeId = state.vertexSelection.activeId;
				if (activeId && activeId !== target.vertexId) {
					state.addEdge(activeId, target.vertexId);
				}
				state.setActiveVertex(target.vertexId);
				state.selectVertex(target.vertexId);
				requestRender();
				return;
			}

			// An existing wall: split it where the previewed line meets it
			const edge = target.edgeId
				? foundation?.edges.find((e) => e.id === target.edgeId)
				: undefined;
			if (edge) {
				// Split the wall at the point, keeping its type, and connect the
				// active vertex to the new one.
				const originalType = edge.type ?? "exterior";
				const activeId = state.vertexSelection.activeId;
				const newVertexId = useMapDraftStore.getState().gesture(() => {
					const id = state.addVertex(target.x, target.y, false);
					state.deleteEdge(edge.id);
					state.addEdge(edge.from, id, originalType);
					state.addEdge(id, edge.to, originalType);
					if (activeId && activeId !== id) state.addEdge(activeId, id);
					return id;
				});

				state.setActiveVertex(newVertexId);
				state.selectVertex(newVertexId);
				requestRender();
				return;
			}

			// No vertex or edge hit → add new vertex where the preview showed it
			state.addVertex(target.x, target.y, true);
			requestRender();
		},
		[isEditMode, getWorldPosition, getScale, requestRender],
	);

	return {
		handleDoubleClick,
		handlePenClick,
		handlePointerDown,
		handlePointerMove,
		handlePointerUp,
	};
}
