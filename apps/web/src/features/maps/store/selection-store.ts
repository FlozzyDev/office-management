/**
 * Selection Store
 * Unified selection state for Map Viewer.
 * Replaces fragmented selection across useSpaceSelection, section-edit-store, and door-edit-store.
 *
 * Selection is a discriminated union — setting any selection atomically replaces the previous one.
 * This prevents the bug where clicking a section doesn't clear the space selection (and vice versa).
 *
 * Mutual exclusion with admin-canvas-store.pendingTemplate: selecting anything on
 * the map clears any picker-queued template, so the two selections can never coexist.
 * The reverse is enforced in admin-canvas-store.setPendingTemplate.
 */

import { create } from "zustand";
import { useAdminCanvasStore } from "./admin-canvas-store";

/** Helper: clear any picker-queued template when a real selection is made */
function clearPickerTemplate(): void {
	const canvasStore = useAdminCanvasStore.getState();
	if (canvasStore.pendingTemplate) {
		canvasStore.setPendingTemplate(null);
	}
}

// ── Types ──────────────────────────────────────────────────────────────

export type Selection =
	| { type: "none" }
	| { type: "entities"; ids: string[]; itemType: "space" | "icon" | "object" | "filler" | "label" }
	| { type: "section"; sectionId: string }
	| { type: "door"; doorId: string }
	| { type: "window"; windowId: string }
	/** A counter, cabinet, panel or stair (elements drawn from plain shapes). */
	| { type: "drawn"; kind: "rect" | "stair"; id: string }
	/**
	 * Drilled-in selection on an entity's label (admin only). The parent
	 * entity's selection visuals stay shown; the label panel replaces the
	 * entity panel. ESC demotes back to a regular entity selection.
	 * parentKind identifies the owning entity type (space desk labels, icon
	 * name labels) — freestanding labels are regular `entities`/"label".
	 */
	| { type: "entityLabel"; parentKind: "space" | "icon"; id: string };

interface SelectionState {
	selection: Selection;
	/** Coexists with entities — tracks which visual (icon/object) has its detail panel open */
	selectedVisualId: string | null;
	hoveredVisualId: string | null;
	/**
	 * Section ID whose label is currently armed for drag, or null. Independent of
	 * `selection` (which always points at the linked Space, never the section)
	 * so the label's first-click → second-click-drag pattern works without
	 * sections ever appearing as the user-facing selection.
	 */
	labelSelectedSectionId: string | null;
}

interface SelectionActions {
	/** Replace the entire selection atomically */
	select: (selection: Selection) => void;
	/** Set the visual detail panel target (coexists with entity selection) */
	selectVisual: (visualId: string | null) => void;
	setHoveredVisualId: (id: string | null) => void;
	/** Arm a section's label for drag (null clears). Survives entity selection changes. */
	setLabelSelectedSection: (sectionId: string | null) => void;
	/** Drill into an entity's label (parent entity must already be selected). */
	selectEntityLabel: (parentKind: "space" | "icon", id: string) => void;
	/** Demote an entity-label selection back to a regular entity selection.
	 * No-op when current selection isn't an entity label. */
	demoteEntityLabelToParent: () => void;
	/** Clear all selection to "none" */
	clearSelection: () => void;
	/** Add an entity to the current entity selection (or start a new one) */
	addToEntitySelection: (
		id: string,
		itemType: "space" | "icon" | "object" | "filler" | "label",
	) => void;
	/** Remove an entity from the current entity selection */
	removeFromEntitySelection: (id: string) => void;
}

export type SelectionStore = SelectionState & SelectionActions;

// ── Store ──────────────────────────────────────────────────────────────

export const useSelectionStore = create<SelectionStore>((set, get) => ({
	selection: { type: "none" },
	selectedVisualId: null,
	hoveredVisualId: null,
	labelSelectedSectionId: null,

	select: (selection) => {
		set({ selection, selectedVisualId: null, labelSelectedSectionId: null });
		// Mutual exclusion: a real map selection clears any picker template
		if (selection.type !== "none") clearPickerTemplate();
	},

	selectVisual: (visualId) => {
		set({ selectedVisualId: visualId });
	},

	setHoveredVisualId: (id) => {
		set({ hoveredVisualId: id });
	},

	setLabelSelectedSection: (sectionId) => {
		set({ labelSelectedSectionId: sectionId });
	},

	selectEntityLabel: (parentKind, id) => {
		set({
			selection: { type: "entityLabel", parentKind, id },
			// Icon detail panels key off selectedVisualId — keep it pointing at
			// the parent icon so IconEditPanel stays open while drilled in.
			selectedVisualId: parentKind === "icon" ? id : null,
			labelSelectedSectionId: null,
		});
		clearPickerTemplate();
	},

	demoteEntityLabelToParent: () => {
		const { selection } = get();
		if (selection.type !== "entityLabel") return;
		set({
			selection: { type: "entities", ids: [selection.id], itemType: selection.parentKind },
			selectedVisualId: selection.parentKind === "icon" ? selection.id : null,
		});
	},

	clearSelection: () => {
		set({
			selection: { type: "none" },
			selectedVisualId: null,
			labelSelectedSectionId: null,
		});
	},

	addToEntitySelection: (id, itemType) => {
		const { selection } = get();
		if (selection.type === "entities" && selection.itemType === itemType) {
			// Same type — toggle the id
			if (selection.ids.includes(id)) {
				const next = selection.ids.filter((x) => x !== id);
				if (next.length === 0) {
					set({ selection: { type: "none" }, selectedVisualId: null });
				} else {
					set({ selection: { type: "entities", ids: next, itemType } });
				}
			} else {
				set({
					selection: {
						type: "entities",
						ids: [...selection.ids, id],
						itemType,
					},
				});
			}
		} else {
			// Different type or not entities — start fresh
			set({
				selection: { type: "entities", ids: [id], itemType },
				selectedVisualId: null,
			});
		}
		// Mutual exclusion: a real map selection clears any picker template
		if (get().selection.type !== "none") clearPickerTemplate();
	},

	removeFromEntitySelection: (id) => {
		const { selection } = get();
		if (selection.type !== "entities") return;
		const next = selection.ids.filter((x) => x !== id);
		if (next.length === 0) {
			set({ selection: { type: "none" }, selectedVisualId: null });
		} else {
			set({
				selection: {
					type: "entities",
					ids: next,
					itemType: selection.itemType,
				},
			});
		}
	},
}));
