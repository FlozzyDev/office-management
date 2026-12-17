/**
 * Wall tool state (edit mode, vertex selection, merge target) and the wall
 * operations on the map draft. The wall graph and the floor polygon live in
 * the draft (`doc.foundation`, `doc.floorPolygon`).
 */

import { DEFAULT_MAP_METRICS, DEFAULT_WALL_COLOR } from "@app/map-core";
import type {
	DoorInstance,
	FoundationEdge,
	FoundationNode,
	FoundationVertex,
	WindowInstance,
} from "@app/map-core";
import { create } from "zustand";
import { getFloorMetrics } from "../components/canvas/pixi/floor-metrics";
import { generateId } from "../lib/geometry";
import { healFoundation, pruneOrphanVertices } from "../lib/map-draft";
import { validateExteriorClosure } from "../lib/path-tracing";
import { useAdminCanvasStore } from "./admin-canvas-store";
import { useDoorEditStore } from "./door-edit-store";
import { checkpointDraft, editDraft, getDraft, patchDraft } from "./map-draft-store";
import { removeWallEdges } from "../lib/draft-structure";
import { useWindowEditStore } from "./window-edit-store";

interface FoundationVertexSelection {
	selectedIds: Set<string>;
	activeId: string | null;
}

interface FoundationEditState {
	isFoundationEditMode: boolean;
	vertexSelection: FoundationVertexSelection;
	selectedEdgeIds: Set<string>;
	/** Vertex highlighted as the merge target during a drag */
	mergeTargetVertexId: string | null;
}

type AlignDirection = "left" | "right" | "top" | "bottom" | "centerH" | "centerV";

interface FoundationEditActions {
	reset: () => void;

	/** Compute the floor polygon from the walls and put it in the draft. */
	generateFloorPolygon: () => { success: boolean; reason?: string };

	enterFoundationEditMode: () => void;
	exitFoundationEditMode: () => void;

	addVertex: (x: number, y: number, connectToActive?: boolean) => string;
	/** Move a vertex. No checkpoint: a drag marks its own undo step first. */
	updateVertex: (id: string, x: number, y: number) => void;
	setVertexCornerRadius: (vertexId: string, radius: number) => void;
	deleteSelectedVertices: () => void;

	addEdge: (fromId: string, toId: string, edgeType?: "exterior" | "interior") => void;
	deleteEdge: (edgeId: string) => void;
	/** Select one wall segment (null clears). Selecting a segment drops the corner selection. */
	selectEdge: (edgeId: string | null) => void;
	/** Delete the selected wall segments, with the doors and windows on them, in one step. */
	deleteSelectedEdges: () => void;

	mergeVertices: (sourceId: string, targetId: string) => void;
	setMergeTarget: (vertexId: string | null) => void;

	/**
	 * Remove every vertex no edge references: the stray left by "click once,
	 * then stop" (Esc, tool switch, tab switch). Returns how many were removed.
	 */
	pruneOrphanVertices: () => number;

	selectVertex: (id: string, addToSelection?: boolean) => void;
	selectVertices: (ids: string[]) => void;
	/** Deselect everything. This is "stop drawing", so it also prunes orphan vertices. */
	clearVertexSelection: () => void;
	setActiveVertex: (id: string | null) => void;
	selectAllVertices: () => void;

	alignSelectedVertices: (direction: AlignDirection) => void;

	setStrokeColor: (color: string) => void;
	setEdgeType: (edgeId: string, edgeType: "exterior" | "interior") => void;

	/** Start an undo step (called right before a drag's first move). */
	pushHistory: () => void;
}

export type FoundationEditStore = FoundationEditState & FoundationEditActions;

const noSelection = (): FoundationVertexSelection => ({ selectedIds: new Set(), activeId: null });

const defaultState: FoundationEditState = {
	isFoundationEditMode: false,
	vertexSelection: noSelection(),
	selectedEdgeIds: new Set(),
	mergeTargetVertexId: null,
};

// A floor's first wall also fixes its wall thickness, so it is saved with it.
const setFoundation = (foundation: FoundationNode) =>
	patchDraft((draft) => ({
		...draft,
		foundation,
		wallThickness: draft.wallThickness ?? DEFAULT_MAP_METRICS.wallThickness,
	}));

function removeOrphanedWallItems(): void {
	const { foundation } = getDraft();
	if (!foundation) return;
	useDoorEditStore.getState().removeOrphanedDoors(foundation);
	useWindowEditStore.getState().removeOrphanedWindows(foundation);
}

/** The closed exterior outline of a wall graph, or null when it does not close. */
function traceBoundary(foundation: FoundationNode, edges: FoundationEdge[]) {
	const result = validateExteriorClosure({
		nodes: foundation.vertices.map((v) => ({
			id: v.id,
			position: { x: v.x, y: v.y },
			cornerRadius: v.cornerRadius,
		})),
		edges: edges.map((e) => ({ id: e.id, from: e.from, to: e.to })),
		strokeColor: foundation.strokeColor,
		strokeWidth: getFloorMetrics().wallThickness.exterior,
	});
	if (!result.valid || !result.boundary) return null;
	return result.boundary.map((node) => [node.position.x, node.position.y] as [number, number]);
}

/** Where a point sitting on the old segment lands once the segment has moved. */
function reproject(
	point: { x: number; y: number },
	oldFrom: { x: number; y: number },
	oldTo: { x: number; y: number },
	newFrom: { x: number; y: number },
	newTo: { x: number; y: number },
): { x: number; y: number } {
	const dx = oldTo.x - oldFrom.x;
	const dy = oldTo.y - oldFrom.y;
	const raw = ((point.x - oldFrom.x) * dx + (point.y - oldFrom.y) * dy) / (dx * dx + dy * dy);
	const t = Math.max(0, Math.min(1, raw));
	return { x: newFrom.x + t * (newTo.x - newFrom.x), y: newFrom.y + t * (newTo.y - newFrom.y) };
}

/** True when the point lies on the segment (within 10 px, a little past the ends allowed). */
function isOnSegment(
	point: { x: number; y: number },
	from: { x: number; y: number },
	to: { x: number; y: number },
): boolean {
	const dx = to.x - from.x;
	const dy = to.y - from.y;
	const lengthSq = dx * dx + dy * dy;
	if (lengthSq === 0) return false;
	const t = ((point.x - from.x) * dx + (point.y - from.y) * dy) / lengthSq;
	if (t < -0.05 || t > 1.05) return false;
	return Math.hypot(point.x - (from.x + t * dx), point.y - (from.y + t * dy)) <= 10;
}

export const useFoundationEditStore = create<FoundationEditStore>((set, get) => ({
	...defaultState,

	reset: () => set({ ...defaultState, vertexSelection: noSelection(), selectedEdgeIds: new Set() }),

	generateFloorPolygon: () => {
		const { foundation } = getDraft();
		if (!foundation || foundation.vertices.length === 0) {
			return { success: false, reason: "Trace some exterior walls before generating the floor." };
		}
		const healed = healFoundation(foundation);
		const exteriorEdges = healed.edges.filter((e) => e.type === "exterior");
		const polygon =
			(exteriorEdges.length >= 3 ? traceBoundary(healed, exteriorEdges) : null) ??
			traceBoundary(healed, healed.edges);
		if (!polygon) {
			return {
				success: false,
				reason: "Close the shape of your exterior walls before generating the floor.",
			};
		}
		checkpointDraft();
		patchDraft({ floorPolygon: polygon });
		return { success: true };
	},

	enterFoundationEditMode: () => {
		set({
			isFoundationEditMode: true,
			vertexSelection: noSelection(),
			selectedEdgeIds: new Set(),
			mergeTargetVertexId: null,
		});
	},

	exitFoundationEditMode: () => {
		get().pruneOrphanVertices();
		set({
			isFoundationEditMode: false,
			vertexSelection: noSelection(),
			selectedEdgeIds: new Set(),
			mergeTargetVertexId: null,
		});
	},

	addVertex: (x, y, connectToActive = true) => {
		const { vertexSelection } = get();
		const foundation: FoundationNode = getDraft().foundation ?? {
			type: "foundation",
			id: "foundation",
			vertices: [],
			edges: [],
			strokeColor: DEFAULT_WALL_COLOR,
		};

		const newVertex: FoundationVertex = { id: generateId(), x, y };
		const edges = [...foundation.edges];
		if (connectToActive && vertexSelection.activeId) {
			edges.push({
				id: generateId(),
				from: vertexSelection.activeId,
				to: newVertex.id,
				type: useAdminCanvasStore.getState().wallDrawingMode ?? "exterior",
			});
		}

		checkpointDraft();
		setFoundation({ ...foundation, vertices: [...foundation.vertices, newVertex], edges });
		set({ vertexSelection: { ...vertexSelection, activeId: newVertex.id } });
		return newVertex.id;
	},

	updateVertex: (id, x, y) => {
		const draft = getDraft();
		const { foundation } = draft;
		if (!foundation) return;

		// Doors and windows on the walls that meet at this vertex ride along.
		const byId = new Map(foundation.vertices.map((v) => [v.id, v]));
		let doors: Map<string, DoorInstance> | null = null;
		let windows: Map<string, WindowInstance> | null = null;
		for (const edge of foundation.edges) {
			if (edge.from !== id && edge.to !== id) continue;
			const oldFrom = byId.get(edge.from);
			const oldTo = byId.get(edge.to);
			if (!oldFrom || !oldTo) continue;
			const newFrom = edge.from === id ? { x, y } : oldFrom;
			const newTo = edge.to === id ? { x, y } : oldTo;

			for (const door of draft.doors.values()) {
				if (!isOnSegment(door, oldFrom, oldTo)) continue;
				doors ??= new Map(draft.doors);
				doors.set(door.id, { ...door, ...reproject(door, oldFrom, oldTo, newFrom, newTo) });
			}
			for (const w of draft.windows.values()) {
				const mid = { x: (w.x1 + w.x2) / 2, y: (w.y1 + w.y2) / 2 };
				if (!isOnSegment(mid, oldFrom, oldTo)) continue;
				const a = reproject({ x: w.x1, y: w.y1 }, oldFrom, oldTo, newFrom, newTo);
				const b = reproject({ x: w.x2, y: w.y2 }, oldFrom, oldTo, newFrom, newTo);
				windows ??= new Map(draft.windows);
				windows.set(w.id, { ...w, x1: a.x, y1: a.y, x2: b.x, y2: b.y });
			}
		}

		patchDraft({
			foundation: {
				...foundation,
				vertices: foundation.vertices.map((v) => (v.id === id ? { ...v, x, y } : v)),
			},
			...(doors ? { doors } : {}),
			...(windows ? { windows } : {}),
		});
	},

	setVertexCornerRadius: (vertexId, radius) => {
		const { foundation } = getDraft();
		if (!foundation) return;
		checkpointDraft();
		setFoundation({
			...foundation,
			vertices: foundation.vertices.map((v) =>
				v.id === vertexId ? { ...v, cornerRadius: radius > 0 ? radius : undefined } : v,
			),
		});
	},

	deleteSelectedVertices: () => {
		const { foundation } = getDraft();
		const { selectedIds } = get().vertexSelection;
		if (!foundation || selectedIds.size === 0) return;

		checkpointDraft();
		setFoundation({
			...foundation,
			vertices: foundation.vertices.filter((v) => !selectedIds.has(v.id)),
			edges: foundation.edges.filter((e) => !selectedIds.has(e.from) && !selectedIds.has(e.to)),
		});
		set({ vertexSelection: noSelection() });
		removeOrphanedWallItems();
	},

	addEdge: (fromId, toId, edgeType) => {
		const { foundation } = getDraft();
		if (!foundation || fromId === toId) return;
		const exists = foundation.edges.some(
			(e) => (e.from === fromId && e.to === toId) || (e.from === toId && e.to === fromId),
		);
		if (exists) return;

		// An explicit type wins (an edge split keeps the original wall's type).
		const type = edgeType ?? useAdminCanvasStore.getState().wallDrawingMode ?? "exterior";
		checkpointDraft();
		setFoundation({
			...foundation,
			edges: [...foundation.edges, { id: generateId(), from: fromId, to: toId, type }],
		});
	},

	deleteEdge: (edgeId) => {
		const { foundation } = getDraft();
		if (!foundation) return;
		checkpointDraft();
		setFoundation({ ...foundation, edges: foundation.edges.filter((e) => e.id !== edgeId) });
		removeOrphanedWallItems();
	},

	mergeVertices: (sourceId, targetId) => {
		const { foundation } = getDraft();
		const { vertexSelection } = get();
		if (sourceId === targetId || !foundation) return;

		const seen = new Set<string>();
		const edges = foundation.edges
			.map((edge) => {
				const from = edge.from === sourceId ? targetId : edge.from;
				const to = edge.to === sourceId ? targetId : edge.to;
				return from === to ? null : { ...edge, from, to };
			})
			.filter((edge): edge is FoundationEdge => {
				if (!edge) return false;
				if (seen.has(`${edge.from}-${edge.to}`) || seen.has(`${edge.to}-${edge.from}`))
					return false;
				seen.add(`${edge.from}-${edge.to}`);
				return true;
			});

		const selectedIds = new Set(vertexSelection.selectedIds);
		selectedIds.delete(sourceId);

		checkpointDraft();
		setFoundation({
			...foundation,
			vertices: foundation.vertices.filter((v) => v.id !== sourceId),
			edges,
		});
		set({
			vertexSelection: {
				selectedIds,
				activeId: vertexSelection.activeId === sourceId ? targetId : vertexSelection.activeId,
			},
			mergeTargetVertexId: null,
		});
		removeOrphanedWallItems();
	},

	setMergeTarget: (vertexId) => set({ mergeTargetVertexId: vertexId }),

	selectEdge: (edgeId) => {
		if (!edgeId) {
			if (get().selectedEdgeIds.size > 0) set({ selectedEdgeIds: new Set() });
			return;
		}
		set({ selectedEdgeIds: new Set([edgeId]), vertexSelection: noSelection() });
	},

	deleteSelectedEdges: () => {
		const { selectedEdgeIds } = get();
		if (selectedEdgeIds.size === 0) return;
		editDraft((draft) => removeWallEdges(draft, selectedEdgeIds));
		set({ selectedEdgeIds: new Set() });
	},

	selectVertex: (id, addToSelection = false) => {
		if (get().selectedEdgeIds.size > 0) set({ selectedEdgeIds: new Set() });
		if (!addToSelection) {
			set({ vertexSelection: { selectedIds: new Set([id]), activeId: id } });
			return;
		}
		const selectedIds = new Set(get().vertexSelection.selectedIds);
		if (selectedIds.has(id)) selectedIds.delete(id);
		else selectedIds.add(id);
		set({ vertexSelection: { selectedIds, activeId: id } });
	},

	selectVertices: (ids) => {
		set({
			vertexSelection: {
				selectedIds: new Set(ids),
				activeId: ids.length > 0 ? ids[ids.length - 1] : null,
			},
		});
	},

	clearVertexSelection: () => {
		set({ vertexSelection: noSelection() });
		get().pruneOrphanVertices();
	},

	pruneOrphanVertices: () => {
		const { foundation } = getDraft();
		if (!foundation) return 0;
		const pruned = pruneOrphanVertices(foundation);
		const removed = foundation.vertices.length - pruned.vertices.length;
		if (removed === 0) return 0;

		const kept = new Set(pruned.vertices.map((v) => v.id));
		const { vertexSelection } = get();
		setFoundation(pruned);
		set({
			vertexSelection: {
				selectedIds: new Set([...vertexSelection.selectedIds].filter((id) => kept.has(id))),
				activeId:
					vertexSelection.activeId && kept.has(vertexSelection.activeId)
						? vertexSelection.activeId
						: null,
			},
		});
		return removed;
	},

	setActiveVertex: (id) => set({ vertexSelection: { ...get().vertexSelection, activeId: id } }),

	selectAllVertices: () => {
		const { foundation } = getDraft();
		if (!foundation) return;
		get().selectVertices(foundation.vertices.map((v) => v.id));
	},

	alignSelectedVertices: (direction) => {
		const { foundation } = getDraft();
		const { selectedIds } = get().vertexSelection;
		if (!foundation || selectedIds.size < 2) return;
		const selected = foundation.vertices.filter((v) => selectedIds.has(v.id));
		if (selected.length < 2) return;

		const xs = selected.map((v) => v.x);
		const ys = selected.map((v) => v.y);
		const mean = (values: number[]) => values.reduce((sum, n) => sum + n, 0) / values.length;
		const horizontal = direction === "left" || direction === "right" || direction === "centerH";
		const target = {
			left: Math.min(...xs),
			right: Math.max(...xs),
			centerH: mean(xs),
			top: Math.min(...ys),
			bottom: Math.max(...ys),
			centerV: mean(ys),
		}[direction];

		checkpointDraft();
		setFoundation({
			...foundation,
			vertices: foundation.vertices.map((v) => {
				if (!selectedIds.has(v.id)) return v;
				return horizontal ? { ...v, x: target } : { ...v, y: target };
			}),
		});
	},

	setStrokeColor: (color) => {
		const { foundation } = getDraft();
		if (!foundation) return;
		checkpointDraft();
		setFoundation({ ...foundation, strokeColor: color });
	},

	setEdgeType: (edgeId, edgeType) => {
		const { foundation } = getDraft();
		if (!foundation) return;
		checkpointDraft();
		setFoundation({
			...foundation,
			edges: foundation.edges.map((e) => (e.id === edgeId ? { ...e, type: edgeType } : e)),
		});
	},

	pushHistory: () => checkpointDraft(),
}));
