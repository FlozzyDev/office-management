import { useEffect, useRef } from "react";
import { useAdminCanvasStore } from "../store/admin-canvas-store";
import { useDoorEditStore } from "../store/door-edit-store";
import { useDrawnEditStore } from "../store/drawn-edit-store";
import { type L1Tab, type L2Tab, useEditorUIStore } from "../store/editor-ui-store";
import { useFoundationEditStore } from "../store/foundation-edit-store";
import { useSectionEditStore } from "../store/section-edit-store";
import { useSelectionStore } from "../store/selection-store";
import { useWindowEditStore } from "../store/window-edit-store";

/**
 * Bridge hook that maps L1+L2 tab changes in the editor-ui-store
 * to commands on existing stores (admin-canvas, foundation-edit, door-edit).
 *
 * Only exits modes when switching AWAY from them to avoid cleanup side effects.
 */
export function useEditorTabEffects() {
	const activeL1 = useEditorUIStore((s) => s.activeL1);
	const activeL2 = useEditorUIStore((s) => s.activeL2);
	const isEditMode = useEditorUIStore((s) => s.isEditMode);

	const prevL1L2Ref = useRef<string | null>(null);

	useEffect(() => {
		if (!isEditMode) {
			prevL1L2Ref.current = null;
			return;
		}

		const key = `${activeL1}:${activeL2}`;
		if (prevL1L2Ref.current === key) return;

		prevL1L2Ref.current = key;
		applyTabContext(activeL1, activeL2);
	}, [isEditMode, activeL1, activeL2]);
}

/**
 * Apply the correct store state for a given L1+L2 combination.
 * Only exits modes when switching AWAY from them — avoids cleanup side effects.
 *
 * Exported for the double-ESC "nuclear exit" in useAdminKeyboard, which tears
 * every edit mode down and then re-applies the ACTIVE tab's baseline context —
 * without that, the user lands on e.g. the Interior tab with no foundation
 * edit mode and no way back short of switching tabs and returning.
 */
export function applyTabContext(l1: L1Tab, l2: L2Tab) {
	const adminCanvas = useAdminCanvasStore.getState();
	const foundation = useFoundationEditStore.getState();
	const door = useDoorEditStore.getState();
	const windowStore = useWindowEditStore.getState();

	// Restore per-layer locks when the tab context moves away from the layer
	// a double-click focus locked. `enterEditMode("walls"|"doors")` (wall/door
	// double-click) locks EVERY other layer — left armed across tab switches
	// it silently ate pen/fill clicks on later tabs (the "Areas Draw Tool
	// can't place a vertex" bug: pen clicks no-op behind layerLocked.areas).
	const tabLayer = l1 === "walls" ? (l2 === "doors" ? "doors" : "walls") : null;
	if (adminCanvas.activeEditLayer && adminCanvas.activeEditLayer !== tabLayer) {
		adminCanvas.exitEditMode();
	}

	// Clear pending template placement on tab switch
	adminCanvas.setPendingTemplate(null);

	// Cancel any in-progress section drawing
	const sectionState = useSectionEditStore.getState();
	if (sectionState.isDrawingSection) {
		sectionState.cancelDrawingSection();
	}

	// ── Smart exit: only exit modes we're leaving ──

	if (l1 !== "walls" && foundation.isFoundationEditMode) {
		foundation.exitFoundationEditMode();
	}

	if (!(l1 === "walls" && l2 === "doors") && door.isDoorEditMode) {
		door.exitDoorEditMode();
	}

	if (!(l1 === "walls" && l2 === "windows") && windowStore.isWindowEditMode) {
		windowStore.exitWindowEditMode();
	}

	const drawnMode =
		l1 === "design" && l2 === "counters"
			? "rect"
			: l1 === "design" && l2 === "stairs"
				? "stair"
				: null;
	if (useDrawnEditStore.getState().mode !== drawnMode) {
		useDrawnEditStore.getState().setMode(drawnMode);
	}

	// ── Apply new context ──

	switch (l1) {
		case "floorplan": {
			// Floorplan is non-interactive — never enter edit mode for it.
			// The Upload sub-tab is purely a side-panel UI. Just default to
			// the select tool.
			adminCanvas.setActiveTool("select");
			break;
		}
		case "walls": {
			if (l2 === "exterior" || l2 === "interior") {
				if (!foundation.isFoundationEditMode) {
					foundation.enterFoundationEditMode();
				}
				adminCanvas.setWallDrawingMode(l2 === "exterior" ? "exterior" : "interior");
				adminCanvas.setActiveTool("pen");
				// Each walls L2 sub-tab is its own drawing context — clear the
				// active vertex so a click on Interior doesn't extend the chain
				// from the last Exterior endpoint (and vice versa). The user
				// can still click an existing vertex to resume that chain.
				foundation.clearVertexSelection();
			} else if (l2 === "doors") {
				if (foundation.isFoundationEditMode) {
					foundation.exitFoundationEditMode();
				}
				if (!door.isDoorEditMode) {
					door.enterDoorEditMode();
				}
				// Keep the select tool when this tab change was driven by a
				// door selection (e.g. double-click) so the user can drag the
				// selected door instead of being thrown into placement mode.
				const sel = useSelectionStore.getState().selection;
				adminCanvas.setActiveTool(sel.type === "door" ? "select" : "door");
			} else if (l2 === "windows") {
				if (foundation.isFoundationEditMode) {
					foundation.exitFoundationEditMode();
				}
				if (door.isDoorEditMode) {
					door.exitDoorEditMode();
				}
				if (!windowStore.isWindowEditMode) {
					windowStore.enterWindowEditMode();
				}
				// Same rule as doors — selection-driven tab change keeps the
				// select tool so the user can drag the selected window.
				const sel = useSelectionStore.getState().selection;
				adminCanvas.setActiveTool(sel.type === "window" ? "select" : "window");
			} else if (l2 === "filler") {
				// Filler uses the section pen tool with sectionType="wall-filler"
				// (resolved inside useSectionPenTool from the active L1/L2).
				if (foundation.isFoundationEditMode) {
					foundation.exitFoundationEditMode();
				}
				// Selection-driven tab change keeps the select tool so the user
				// can drag the selected filler instead of starting a new draw.
				const sel = useSelectionStore.getState().selection;
				const isFillerSelected = sel.type === "entities" && sel.itemType === "filler";
				adminCanvas.setActiveTool(isFillerSelected ? "select" : "pen");
			}
			break;
		}
		case "design": {
			// Labels sub-tab arms the label-placement tool by default (mirrors
			// the Doors tab). Selection-driven tab change keeps the select tool
			// so the user can drag/edit the label they just clicked.
			if (l2 === "labels") {
				const sel = useSelectionStore.getState().selection;
				const isLabelSelected = sel.type === "entities" && sel.itemType === "label";
				adminCanvas.setActiveTool(isLabelSelected ? "select" : "label");
			} else if (l2 === "counters" || l2 === "stairs") {
				// A selection-driven tab change keeps the select tool so the
				// selected counter or stair can be dragged.
				const sel = useSelectionStore.getState().selection;
				adminCanvas.setActiveTool(sel.type === "drawn" ? "select" : "shape");
			} else {
				adminCanvas.setActiveTool("select");
			}
			break;
		}
		case "floor":
		case "areas":
		case "spaces": {
			adminCanvas.setActiveTool("select");
			break;
		}
	}
}
