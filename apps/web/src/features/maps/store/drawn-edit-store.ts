/**
 * Tool state for the drawn elements (counters, cabinets, panels and stairs)
 * and their operations on the map draft. The elements themselves live in the
 * draft (`doc.rects`, `doc.stairs`); the selected one is in the selection
 * store as `{ type: "drawn" }`.
 */

import type { TraceRect, TraceStair } from "@/lib/api/places";
import {
	type Point,
	type RectKind,
	type StairKind,
	changeStairKind,
	createStair,
	moveStair,
} from "@app/map-core";
import { create } from "zustand";
import {
	addRect,
	addStair,
	duplicateRect,
	removeRect,
	removeStair,
	replaceStair,
	updateRect,
} from "../lib/draft-structure";
import { newRecordId } from "../lib/map-draft";
import { editDraft, getDraft } from "./map-draft-store";
import { useSelectionStore } from "./selection-store";

export type DrawnKind = "rect" | "stair";

interface DrawnEditState {
	/** Which kind the canvas is editing (the active Design tab), or null. */
	mode: DrawnKind | null;
	/** What the shape tool draws next. */
	rectKind: RectKind;
	stairKind: StairKind;
	/** The rectangle being dragged out, before it is added to the draft. */
	preview: TraceRect | null;
}

interface DrawnEditActions {
	reset: () => void;
	setMode: (mode: DrawnKind | null) => void;
	setRectKind: (kind: RectKind) => void;
	setStairKind: (kind: StairKind) => void;
	setPreview: (rect: TraceRect | null) => void;

	addRect: (rect: Omit<TraceRect, "id">) => string;
	updateRect: (id: string, updates: Partial<Omit<TraceRect, "id">>, mergeKey?: string) => void;
	duplicateRect: (id: string, offset?: Point) => string | null;
	placeStair: (at: Point) => string;
	updateStair: (stair: TraceStair, mergeKey?: string) => void;
	setStairKindOf: (id: string, kind: StairKind) => void;
	remove: (kind: DrawnKind, id: string) => void;
	/** Move the selected element by a step (arrow keys). */
	nudge: (kind: DrawnKind, id: string, dx: number, dy: number) => void;
}

export type DrawnEditStore = DrawnEditState & DrawnEditActions;

const initialState: DrawnEditState = {
	mode: null,
	rectKind: "counter",
	stairKind: "switchback",
	preview: null,
};

const select = (kind: DrawnKind, id: string) =>
	useSelectionStore.getState().select({ type: "drawn", kind, id });

export const useDrawnEditStore = create<DrawnEditStore>((set, get) => ({
	...initialState,

	reset: () => set({ ...initialState }),
	setMode: (mode) => set({ mode, preview: null }),
	setRectKind: (rectKind) => set({ rectKind }),
	setStairKind: (stairKind) => set({ stairKind }),
	setPreview: (preview) => set({ preview }),

	addRect: (rect) => {
		const id = newRecordId();
		editDraft((draft) => addRect(draft, { ...rect, id }));
		select("rect", id);
		return id;
	},

	updateRect: (id, updates, mergeKey) => {
		editDraft((draft) => updateRect(draft, id, updates), mergeKey);
	},

	duplicateRect: (id, offset = { x: 16, y: 16 }) => {
		if (!getDraft().rects.some((rect) => rect.id === id)) return null;
		const copyId = newRecordId();
		editDraft((draft) => duplicateRect(draft, id, copyId, offset));
		select("rect", copyId);
		return copyId;
	},

	placeStair: (at) => {
		const id = newRecordId();
		editDraft((draft) => addStair(draft, createStair(id, get().stairKind, at)));
		select("stair", id);
		return id;
	},

	updateStair: (stair, mergeKey) => {
		editDraft((draft) => replaceStair(draft, stair), mergeKey);
	},

	setStairKindOf: (id, kind) => {
		const stair = getDraft().stairs.find((s) => s.stair_id === id);
		if (stair) editDraft((draft) => replaceStair(draft, changeStairKind(stair, kind)));
	},

	remove: (kind, id) => {
		editDraft((draft) => (kind === "rect" ? removeRect(draft, id) : removeStair(draft, id)));
		const { selection, clearSelection } = useSelectionStore.getState();
		if (selection.type === "drawn" && selection.id === id) clearSelection();
	},

	nudge: (kind, id, dx, dy) => {
		const key = `nudge-drawn-${id}`;
		if (kind === "rect") {
			const rect = getDraft().rects.find((r) => r.id === id);
			if (rect) get().updateRect(id, { x: rect.x + dx, y: rect.y + dy }, key);
			return;
		}
		const stair = getDraft().stairs.find((s) => s.stair_id === id);
		if (stair) get().updateStair(moveStair(stair, dx, dy), key);
	},
}));
