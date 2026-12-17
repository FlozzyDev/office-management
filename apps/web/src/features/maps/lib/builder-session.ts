/**
 * The builder session lives in module-level stores and in the renderers'
 * override maps, none of which die with the page. `endBuilderSession` drops
 * all of it: the draft, tool state, selection and edit mode. MapPage calls
 * it on mount, on every floor change and on unmount, so a map never opens
 * already in edit mode and one floor's draft can never show on another.
 */

import { useAdminCanvasStore } from "../store/admin-canvas-store";
import { useDoorEditStore } from "../store/door-edit-store";
import { useDrawnEditStore } from "../store/drawn-edit-store";
import { useEditorUIStore } from "../store/editor-ui-store";
import { useFillerUIStore } from "../store/filler-ui-store";
import { useFoundationEditStore } from "../store/foundation-edit-store";
import { useMapDraftStore } from "../store/map-draft-store";
import { useSectionEditStore } from "../store/section-edit-store";
import { useSelectionStore } from "../store/selection-store";
import { useWindowEditStore } from "../store/window-edit-store";
import { discardOverrides } from "./draft-overrides";

/** True while the builder is open or a draft is loaded. */
export function hasBuilderSession(): boolean {
	return useEditorUIStore.getState().isEditMode || useMapDraftStore.getState().floorId !== null;
}

export function endBuilderSession(): void {
	discardOverrides();
	useSectionEditStore.getState().reset();
	useFoundationEditStore.getState().reset();
	useDoorEditStore.getState().reset();
	useWindowEditStore.getState().reset();
	useDrawnEditStore.getState().reset();
	useFillerUIStore.getState().clearPendingDelete();
	useAdminCanvasStore.getState().reset();
	useSelectionStore.getState().clearSelection();
	useMapDraftStore.getState().clear();
	useEditorUIStore.getState().reset();
}
