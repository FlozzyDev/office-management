/**
 * Window tool state and the window operations on the map draft.
 * The windows themselves live in the draft (`doc.windows`).
 */

import { reconcileWallItems, windowAnchor } from "@app/map-core";
import type { FoundationNode, WindowInstance } from "@app/map-core";
import { create } from "zustand";
import { checkpointDraft, getDraft, patchDraft } from "./map-draft-store";

interface WindowEditState {
	isWindowEditMode: boolean;
}

interface WindowEditActions {
	reset: () => void;
	enterWindowEditMode: () => void;
	exitWindowEditMode: () => void;

	/** Both ends must already be snapped onto the wall. Returns the new id. */
	addWindow: (
		x1: number,
		y1: number,
		x2: number,
		y2: number,
		wallType: "exterior" | "interior",
	) => string;
	removeWindow: (id: string) => void;
	/** Move or resize. No checkpoint: a drag marks its own undo step before the first move. */
	updateWindow: (
		id: string,
		x1: number,
		y1: number,
		x2: number,
		y2: number,
		wallType: "exterior" | "interior",
	) => void;
	/** Drop windows whose midpoint is on no wall any more; restamp the wall type of the rest. */
	removeOrphanedWindows: (foundation: FoundationNode) => void;
	/** Start an undo step (called right before a drag's first move). */
	pushHistory: () => void;
}

export type WindowEditStore = WindowEditState & WindowEditActions;

export const useWindowEditStore = create<WindowEditStore>((set) => ({
	isWindowEditMode: false,

	reset: () => set({ isWindowEditMode: false }),
	enterWindowEditMode: () => set({ isWindowEditMode: true }),
	exitWindowEditMode: () => set({ isWindowEditMode: false }),

	addWindow: (x1, y1, x2, y2, wallType) => {
		const id = `window_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
		const added: WindowInstance = { id, x1, y1, x2, y2, wallType };
		checkpointDraft();
		patchDraft({ windows: new Map(getDraft().windows).set(id, added) });
		return id;
	},

	removeWindow: (id) => {
		const { windows } = getDraft();
		if (!windows.has(id)) return;
		const next = new Map(windows);
		next.delete(id);
		checkpointDraft();
		patchDraft({ windows: next });
	},

	updateWindow: (id, x1, y1, x2, y2, wallType) => {
		const { windows } = getDraft();
		const existing = windows.get(id);
		if (!existing) return;
		patchDraft({ windows: new Map(windows).set(id, { ...existing, x1, y1, x2, y2, wallType }) });
	},

	removeOrphanedWindows: (foundation) => {
		const { windows } = getDraft();
		const next = reconcileWallItems(windows, foundation, windowAnchor);
		if (next !== windows) patchDraft({ windows: next });
	},

	pushHistory: () => checkpointDraft(),
}));
