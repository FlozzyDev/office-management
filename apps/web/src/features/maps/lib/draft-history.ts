/**
 * Undo and redo for the Map Builder: one history over the map draft.
 * After a step, selection that points at something the step removed is dropped.
 */

import { useFoundationEditStore } from "../store/foundation-edit-store";
import { getDraft, useMapDraftStore } from "../store/map-draft-store";
import { useSectionEditStore } from "../store/section-edit-store";
import { useSelectionStore } from "../store/selection-store";

function dropStaleSelection(): void {
	const draft = getDraft();
	const store = useSelectionStore.getState();
	const { selection, selectedVisualId, labelSelectedSectionId } = store;

	const exists = (kind: "space" | "icon" | "object" | "filler" | "label", id: string) => {
		if (kind === "space") return draft.spaces.some((s) => s._id === id);
		if (kind === "icon") return draft.icons.some((i) => i._id === id);
		if (kind === "object") return draft.objects.some((o) => o._id === id);
		if (kind === "label") return draft.labels.some((l) => l._id === id);
		return draft.sections.has(id);
	};

	if (selection.type === "entities") {
		const ids = selection.ids.filter((id) => exists(selection.itemType, id));
		if (ids.length === 0) store.clearSelection();
		else if (ids.length !== selection.ids.length) store.select({ ...selection, ids });
	} else if (
		(selection.type === "section" && !draft.sections.has(selection.sectionId)) ||
		(selection.type === "door" && !draft.doors.has(selection.doorId)) ||
		(selection.type === "window" && !draft.windows.has(selection.windowId)) ||
		(selection.type === "drawn" &&
			!(selection.kind === "rect"
				? draft.rects.some((r) => r.id === selection.id)
				: draft.stairs.some((s) => s.stair_id === selection.id))) ||
		(selection.type === "entityLabel" && !exists(selection.parentKind, selection.id))
	) {
		store.clearSelection();
	}

	if (
		selectedVisualId &&
		!exists("icon", selectedVisualId) &&
		!exists("object", selectedVisualId)
	) {
		store.selectVisual(null);
	}
	if (labelSelectedSectionId && !draft.sections.has(labelSelectedSectionId)) {
		store.setLabelSelectedSection(null);
	}

	const walls = useFoundationEditStore.getState();
	const vertexIds = new Set(draft.foundation?.vertices.map((v) => v.id));
	const { selectedIds, activeId } = walls.vertexSelection;
	if ([...selectedIds].some((id) => !vertexIds.has(id)) || (activeId && !vertexIds.has(activeId))) {
		useFoundationEditStore.setState({
			vertexSelection: {
				selectedIds: new Set([...selectedIds].filter((id) => vertexIds.has(id))),
				activeId: activeId && vertexIds.has(activeId) ? activeId : null,
			},
			mergeTargetVertexId: null,
		});
	}

	const edgeIds = new Set(draft.foundation?.edges.map((e) => e.id));
	if ([...walls.selectedEdgeIds].some((id) => !edgeIds.has(id))) {
		useFoundationEditStore.setState({ selectedEdgeIds: new Set() });
	}

	const areas = useSectionEditStore.getState();
	if (areas.editingSectionId && !draft.sections.has(areas.editingSectionId)) {
		areas.exitSectionEditMode();
	}
}

export function undoDraft(): void {
	useMapDraftStore.getState().undo();
	dropStaleSelection();
}

export function redoDraft(): void {
	useMapDraftStore.getState().redo();
	dropStaleSelection();
}
