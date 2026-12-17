/**
 * Editing Context Utility
 *
 * Determines the current editing context, which keyboard shortcuts route on.
 * There are 6 mutually exclusive editing contexts:
 * 1. foundation — foundation (walls) vertex editing is active
 * 2. section-vertex — a section is being vertex-edited
 * 3. section-selected — a section is selected but NOT in vertex edit mode
 * 4. door — the door tool is active or a door is selected in door edit mode
 * 5. window — the window tool is active or a window is selected in window edit mode
 * 6. general — none of the above (selecting/moving spaces, icons, objects)
 */

import { useAdminCanvasStore } from "../store/admin-canvas-store";
import { useDoorEditStore } from "../store/door-edit-store";
import { useFoundationEditStore } from "../store/foundation-edit-store";
import { useSectionEditStore } from "../store/section-edit-store";
import { useSelectionStore } from "../store/selection-store";
import { useWindowEditStore } from "../store/window-edit-store";

export type EditingContext =
	| "foundation"
	| "section-vertex"
	| "section-selected"
	| "door"
	| "window"
	| "drawn"
	| "general";

/**
 * Determine the current editing context based on store state.
 */
export function getEditingContext(): EditingContext {
	const foundationState = useFoundationEditStore.getState();
	if (foundationState.isFoundationEditMode) {
		return "foundation";
	}

	const sectionState = useSectionEditStore.getState();
	if (sectionState.editingSectionId !== null) {
		return "section-vertex";
	}

	const selectionState = useSelectionStore.getState();
	if (selectionState.selection.type === "section") {
		return "section-selected";
	}

	if (selectionState.selection.type === "drawn") {
		return "drawn";
	}

	// Door context: active door tool OR a door is selected in door edit mode
	const canvasState = useAdminCanvasStore.getState();
	if (canvasState.activeTool === "door") {
		return "door";
	}
	if (selectionState.selection.type === "door" && useDoorEditStore.getState().isDoorEditMode) {
		return "door";
	}

	// Window context: active window tool OR a window is selected in window edit mode
	if (canvasState.activeTool === "window") {
		return "window";
	}
	if (
		selectionState.selection.type === "window" &&
		useWindowEditStore.getState().isWindowEditMode
	) {
		return "window";
	}

	return "general";
}
