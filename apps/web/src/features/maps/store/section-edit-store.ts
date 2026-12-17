/**
 * Area and filler tool state (vertex edit mode, drawing points) and the
 * section operations on the map draft. The sections themselves live in the
 * draft (`doc.sections`).
 */

import type { EditableSection, SectionLabel, SectionType, SectionVertex } from "@app/map-core";
import {
	calculateCentroidFromVertices,
	calculatePolygonAreaFromVertices,
	calculateSectionArea,
	generateId,
	getSectionFillColor,
} from "@app/map-core";
import { create } from "zustand";
import { removeSection } from "../lib/map-draft";
import { checkpointDraft, getDraft, patchDraft } from "./map-draft-store";

// ── Types ──────────────────────────────────────────────────────────────

interface VertexSelection {
	selectedIds: Set<string>;
	activeId: string | null;
	activeRingIndex: number;
}

export type SectionTool = "select" | "pan" | "pen" | "fill" | "door" | "window" | "label" | "shape";

interface SectionEditState {
	editingSectionId: string | null;
	vertexSelection: VertexSelection;

	// Drawing
	isDrawingSection: boolean;
	drawingPoints: [number, number][];
}

interface SectionEditActions {
	reset: () => void;

	addSection: (section: EditableSection) => void;
	/** Remove an area or filler. An area's space goes with it. */
	deleteSection: (id: string) => void;

	// Properties
	setSectionType: (id: string, sectionType: SectionType) => void;
	setSectionName: (id: string, name: string | undefined) => void;
	setSectionDescription: (id: string, description: string | undefined) => void;
	updateSectionLabel: (sectionId: string, updates: Partial<SectionLabel>) => void;
	// Vertex operations
	enterSectionEditMode: (sectionId: string) => void;
	exitSectionEditMode: () => void;
	/** Move all vertices of a section by the given offset */
	translateSection: (sectionId: string, dx: number, dy: number) => void;
	updateSectionVertex: (vertexId: string, x: number, y: number) => void;
	insertSectionVertex: (afterVertexId: string, x: number, y: number, ringIndex?: number) => void;
	deleteSectionVertex: (vertexId: string) => void;
	mergeSectionVertices: (sourceId: string, targetId: string) => void;
	alignSelectedSectionVertices: (
		direction: "left" | "right" | "top" | "bottom" | "centerH" | "centerV",
	) => void;

	// Holes
	addHoleToSection: (sectionId: string, holeVertices: Array<{ x: number; y: number }>) => void;
	removeHoleFromSection: (sectionId: string, holeIndex: number) => void;
	setActiveRingIndex: (ringIndex: number) => void;

	// Drawing
	startDrawingSection: (point: [number, number]) => void;
	addDrawingPoint: (point: [number, number]) => void;
	/** Finish drawing and create the section. Returns the new section ID, or null if < 3 points. */
	finishDrawingSection: (sectionType: SectionType) => string | null;
	cancelDrawingSection: () => void;

	/** Start an undo step (called right before a drag's first move). */
	pushHistory: () => void;
}

export type SectionEditStore = SectionEditState & SectionEditActions;

// ── Helper: find vertex in rings ──────────────────────────────────────

function findVertexRing(
	rings: SectionVertex[][],
	vertexId: string,
): { ringIndex: number; vertexIndex: number } | null {
	for (let ringIndex = 0; ringIndex < rings.length; ringIndex++) {
		const vertexIndex = rings[ringIndex].findIndex((v) => v.id === vertexId);
		if (vertexIndex !== -1) return { ringIndex, vertexIndex };
	}
	return null;
}

// ── Default state ─────────────────────────────────────────────────────

const defaultState: SectionEditState = {
	editingSectionId: null,
	vertexSelection: {
		selectedIds: new Set(),
		activeId: null,
		activeRingIndex: 0,
	},
	isDrawingSection: false,
	drawingPoints: [],
};

const setSections = (sections: Map<string, EditableSection>) => patchDraft({ sections });

// ── Store ─────────────────────────────────────────────────────────────

export const useSectionEditStore = create<SectionEditStore>((set, get) => ({
	...defaultState,

	reset: () => {
		set({ ...defaultState });
	},

	addSection: (section) => {
		checkpointDraft();
		const { sections } = getDraft();
		const newSections = new Map(sections);
		newSections.set(section.id, section);
		setSections(newSections);
	},

	deleteSection: (id) => {
		checkpointDraft();
		patchDraft((draft) => removeSection(draft, id));
		if (get().editingSectionId === id) set({ editingSectionId: null });
	},

	// ── Properties ────────────────────────────────────────────────────

	setSectionType: (id, sectionType) => {
		const { sections } = getDraft();
		const section = sections.get(id);
		if (!section) return;

		checkpointDraft();

		const newSections = new Map(sections);
		newSections.set(id, {
			...section,
			sectionType,
			fill: getSectionFillColor(sectionType, section.spaceTypeCategory),
		});
		setSections(newSections);
	},

	setSectionName: (id, name) => {
		const { sections } = getDraft();
		const section = sections.get(id);
		if (!section) return;

		checkpointDraft();
		const newSections = new Map(sections);
		newSections.set(id, { ...section, name });
		setSections(newSections);
	},

	setSectionDescription: (id, description) => {
		const { sections } = getDraft();
		const section = sections.get(id);
		if (!section) return;

		checkpointDraft();
		const newSections = new Map(sections);
		newSections.set(id, { ...section, description });
		setSections(newSections);
	},

	updateSectionLabel: (sectionId, updates) => {
		const { sections } = getDraft();
		const section = sections.get(sectionId);
		if (!section) {
			console.warn("[STORE updateSectionLabel] Section not found:", sectionId);
			return;
		}

		// Create label if it doesn't exist yet (e.g. section without linked space)
		const existingLabel = section.label ?? {
			x: section.centroid?.[0] ?? 0,
			y: section.centroid?.[1] ?? 0,
			fontSize: 16,
		};

		const mergedLabel = { ...existingLabel, ...updates };

		const newSections = new Map(sections);
		newSections.set(sectionId, {
			...section,
			label: mergedLabel,
		});
		setSections(newSections);
	},

	// ── Vertex operations ─────────────────────────────────────────────

	enterSectionEditMode: (sectionId) => {
		const { isDrawingSection } = get();
		if (isDrawingSection) get().cancelDrawingSection();
		set({
			editingSectionId: sectionId,
			vertexSelection: {
				selectedIds: new Set(),
				activeId: null,
				activeRingIndex: 0,
			},
		});
	},

	exitSectionEditMode: () => {
		set({
			editingSectionId: null,
			vertexSelection: {
				selectedIds: new Set(),
				activeId: null,
				activeRingIndex: 0,
			},
		});
	},

	translateSection: (sectionId, dx, dy) => {
		const { sections } = getDraft();
		const section = sections.get(sectionId);
		if (!section) return;

		checkpointDraft();

		const newRings = section.rings.map((ring) =>
			ring.map((v) => ({ ...v, x: v.x + dx, y: v.y + dy })),
		);

		const newLabel = section.label
			? { ...section.label, x: section.label.x + dx, y: section.label.y + dy }
			: undefined;

		const newCentroid = section.centroid
			? ([section.centroid[0] + dx, section.centroid[1] + dy] as [number, number])
			: undefined;

		const newSections = new Map(sections);
		newSections.set(sectionId, {
			...section,
			rings: newRings,
			label: newLabel,
			centroid: newCentroid,
		});

		setSections(newSections);
	},

	updateSectionVertex: (vertexId, x, y) => {
		const { sections } = getDraft();
		const { editingSectionId } = get();
		if (!editingSectionId) return;

		const section = sections.get(editingSectionId);
		if (!section) return;

		const location = findVertexRing(section.rings, vertexId);
		if (!location) return;

		const newRings = section.rings.map((ring, ringIndex) => {
			if (ringIndex !== location.ringIndex) return ring;
			return ring.map((v) => (v.id === vertexId ? { ...v, x, y } : v));
		});

		const newSections = new Map(sections);
		newSections.set(editingSectionId, {
			...section,
			rings: newRings,
			centroid: calculateCentroidFromVertices(newRings[0] ?? []),
		});
		setSections(newSections);
	},

	insertSectionVertex: (afterVertexId, x, y, ringIndex) => {
		const { sections } = getDraft();
		const { editingSectionId, vertexSelection } = get();
		if (!editingSectionId) return;

		const section = sections.get(editingSectionId);
		if (!section) return;

		let targetRingIndex = ringIndex ?? vertexSelection.activeRingIndex;

		if (afterVertexId) {
			const location = findVertexRing(section.rings, afterVertexId);
			if (location) targetRingIndex = location.ringIndex;
		}

		if (targetRingIndex < 0 || targetRingIndex >= section.rings.length) {
			targetRingIndex = 0;
		}

		checkpointDraft();

		const newRings = section.rings.map((ring, rIdx) => {
			if (rIdx !== targetRingIndex) return ring;
			const afterIdx = ring.findIndex((v) => v.id === afterVertexId);
			const insertIdx = afterIdx === -1 ? ring.length : afterIdx + 1;
			const newVertex: SectionVertex = { id: generateId(), x, y };
			const newRing = [...ring];
			newRing.splice(insertIdx, 0, newVertex);
			return newRing;
		});

		const newSections = new Map(sections);
		newSections.set(editingSectionId, {
			...section,
			rings: newRings,
			centroid: calculateCentroidFromVertices(newRings[0] ?? []),
		});
		setSections(newSections);
	},

	deleteSectionVertex: (vertexId) => {
		const { sections } = getDraft();
		const { editingSectionId, vertexSelection } = get();
		if (!editingSectionId) return;

		const section = sections.get(editingSectionId);
		if (!section) return;

		const location = findVertexRing(section.rings, vertexId);
		if (!location) return;

		const ring = section.rings[location.ringIndex];
		const isOuterRing = location.ringIndex === 0;
		const minVertices = 3;

		if (ring.length <= minVertices) {
			if (!isOuterRing) {
				// Remove entire hole if too few vertices
				checkpointDraft();
				const newRings = section.rings.filter((_, idx) => idx !== location.ringIndex);
				const newSelectedIds = new Set(vertexSelection.selectedIds);
				newSelectedIds.delete(vertexId);

				const newSections = new Map(sections);
				newSections.set(editingSectionId, {
					...section,
					rings: newRings,
					centroid: calculateCentroidFromVertices(newRings[0] ?? []),
					area: calculateSectionArea(newRings),
				});
				setSections(newSections);
				set({
					vertexSelection: {
						...vertexSelection,
						selectedIds: newSelectedIds,
						activeRingIndex: 0,
					},
				});
			}
			return;
		}

		checkpointDraft();

		const newRings = section.rings.map((r, idx) =>
			idx === location.ringIndex ? r.filter((v) => v.id !== vertexId) : r,
		);

		const newSelectedIds = new Set(vertexSelection.selectedIds);
		newSelectedIds.delete(vertexId);

		const newSections = new Map(sections);
		newSections.set(editingSectionId, {
			...section,
			rings: newRings,
			centroid: calculateCentroidFromVertices(newRings[0] ?? []),
			area: calculateSectionArea(newRings),
		});
		setSections(newSections);
		set({
			vertexSelection: { ...vertexSelection, selectedIds: newSelectedIds },
		});
	},

	mergeSectionVertices: (sourceId, targetId) => {
		const { sections } = getDraft();
		const { editingSectionId, vertexSelection } = get();
		if (sourceId === targetId || !editingSectionId) return;

		const section = sections.get(editingSectionId);
		if (!section) return;

		const sourceLocation = findVertexRing(section.rings, sourceId);
		const targetLocation = findVertexRing(section.rings, targetId);
		if (!sourceLocation || !targetLocation) return;
		if (sourceLocation.ringIndex !== targetLocation.ringIndex) return;

		const ring = section.rings[sourceLocation.ringIndex];
		if (ring.length <= 3) return;

		checkpointDraft();

		const newRings = section.rings.map((r, idx) =>
			idx === sourceLocation.ringIndex ? r.filter((v) => v.id !== sourceId) : r,
		);

		const newSelectedIds = new Set(vertexSelection.selectedIds);
		newSelectedIds.delete(sourceId);

		const newSections = new Map(sections);
		newSections.set(editingSectionId, {
			...section,
			rings: newRings,
			centroid: calculateCentroidFromVertices(newRings[0] ?? []),
			area: calculateSectionArea(newRings),
		});
		setSections(newSections);
		set({
			vertexSelection: { ...vertexSelection, selectedIds: newSelectedIds },
		});
	},

	alignSelectedSectionVertices: (direction) => {
		const { sections } = getDraft();
		const { editingSectionId, vertexSelection } = get();
		if (!editingSectionId || vertexSelection.selectedIds.size < 2) return;

		const section = sections.get(editingSectionId);
		if (!section) return;

		checkpointDraft();

		// Collect selected vertex positions
		const selectedVertices: SectionVertex[] = [];
		for (const ring of section.rings) {
			for (const v of ring) {
				if (vertexSelection.selectedIds.has(v.id)) {
					selectedVertices.push(v);
				}
			}
		}

		if (selectedVertices.length < 2) return;

		// Calculate alignment target
		let targetValue: number;
		switch (direction) {
			case "left":
				targetValue = Math.min(...selectedVertices.map((v) => v.x));
				break;
			case "right":
				targetValue = Math.max(...selectedVertices.map((v) => v.x));
				break;
			case "top":
				targetValue = Math.min(...selectedVertices.map((v) => v.y));
				break;
			case "bottom":
				targetValue = Math.max(...selectedVertices.map((v) => v.y));
				break;
			case "centerH": {
				const avgX = selectedVertices.reduce((sum, v) => sum + v.x, 0) / selectedVertices.length;
				targetValue = avgX;
				break;
			}
			case "centerV": {
				const avgY = selectedVertices.reduce((sum, v) => sum + v.y, 0) / selectedVertices.length;
				targetValue = avgY;
				break;
			}
		}

		const newRings = section.rings.map((ring) =>
			ring.map((v) => {
				if (!vertexSelection.selectedIds.has(v.id)) return v;
				switch (direction) {
					case "left":
					case "right":
					case "centerH":
						return { ...v, x: targetValue };
					case "top":
					case "bottom":
					case "centerV":
						return { ...v, y: targetValue };
				}
			}),
		);

		const newSections = new Map(sections);
		newSections.set(editingSectionId, {
			...section,
			rings: newRings,
			centroid: calculateCentroidFromVertices(newRings[0] ?? []),
			area: calculateSectionArea(newRings),
		});
		setSections(newSections);
	},

	// ── Holes ─────────────────────────────────────────────────────────

	addHoleToSection: (sectionId, holeVertices) => {
		const { sections } = getDraft();
		const section = sections.get(sectionId);
		if (!section || holeVertices.length < 3) return;

		checkpointDraft();

		const hole: SectionVertex[] = holeVertices.map(({ x, y }) => ({
			id: generateId(),
			x,
			y,
		}));

		const newRings = [...section.rings, hole];
		const newSections = new Map(sections);
		newSections.set(sectionId, {
			...section,
			rings: newRings,
			area: calculateSectionArea(newRings),
		});
		setSections(newSections);
	},

	removeHoleFromSection: (sectionId, holeIndex) => {
		const { sections } = getDraft();
		const { vertexSelection } = get();
		const section = sections.get(sectionId);
		if (!section) return;

		const ringIndex = holeIndex;
		if (ringIndex <= 0 || ringIndex >= section.rings.length) return;

		checkpointDraft();

		const newRings = section.rings.filter((_, idx) => idx !== ringIndex);

		const deletedHole = section.rings[ringIndex];
		const deletedVertexIds = new Set(deletedHole.map((v) => v.id));
		const newSelectedIds = new Set(
			[...vertexSelection.selectedIds].filter((id) => !deletedVertexIds.has(id)),
		);

		const newSections = new Map(sections);
		newSections.set(sectionId, {
			...section,
			rings: newRings,
			area: calculateSectionArea(newRings),
		});
		setSections(newSections);
		set({
			vertexSelection: {
				...vertexSelection,
				selectedIds: newSelectedIds,
				activeRingIndex: 0,
			},
		});
	},

	setActiveRingIndex: (ringIndex) => {
		const { vertexSelection } = get();
		set({
			vertexSelection: { ...vertexSelection, activeRingIndex: ringIndex },
		});
	},

	// ── Drawing ───────────────────────────────────────────────────────

	startDrawingSection: (point) => {
		set({ isDrawingSection: true, drawingPoints: [point] });
	},

	addDrawingPoint: (point) => {
		const { drawingPoints } = get();
		set({ drawingPoints: [...drawingPoints, point] });
	},

	finishDrawingSection: (sectionType) => {
		const { sections } = getDraft();
		const { drawingPoints } = get();
		if (drawingPoints.length < 3) {
			set({ isDrawingSection: false, drawingPoints: [] });
			return null;
		}

		checkpointDraft();

		const outerRing: SectionVertex[] = drawingPoints.map(([x, y]) => ({
			id: generateId(),
			x,
			y,
		}));

		const newSection: EditableSection = {
			id: `section_${generateId()}`,
			rings: [outerRing],
			fill: getSectionFillColor(sectionType),
			sectionType,
			source: "drawn",
			centroid: calculateCentroidFromVertices(outerRing),
			area: calculatePolygonAreaFromVertices(outerRing),
		};

		const newSections = new Map(sections);
		newSections.set(newSection.id, newSection);
		setSections(newSections);
		set({
			isDrawingSection: false,
			drawingPoints: [],
		});
		return newSection.id;
	},

	cancelDrawingSection: () => {
		set({
			isDrawingSection: false,
			drawingPoints: [],
		});
	},

	pushHistory: () => checkpointDraft(),
}));
