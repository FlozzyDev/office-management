import type { SpaceType } from "@/lib/api";
import { useCallback } from "react";
import { createAreaSpace, newRecordId } from "../lib/map-draft";
import { useAdminCanvasStore } from "../store/admin-canvas-store";
import { patchDraft } from "../store/map-draft-store";
import { useSectionEditStore } from "../store/section-edit-store";

interface UseSpaceAreaCreationParams {
	placeId: string | undefined;
	spaceTypes: SpaceType[];
}

/**
 * Turns a freshly drawn polygon into a room, office or area of interest:
 * when an area type is pending, the new section gets its space in the draft.
 * It joins the undo step the drawing made, so one undo removes both.
 */
export function useSpaceAreaCreation({ placeId, spaceTypes }: UseSpaceAreaCreationParams) {
	const handleSectionCreated = useCallback(
		(sectionId: string) => {
			const canvasStore = useAdminCanvasStore.getState();
			const { pendingSpaceArea } = canvasStore;
			if (!pendingSpaceArea || !placeId) return;

			canvasStore.clearPendingSpaceArea();
			canvasStore.setActiveTool("select");

			const spaceType = spaceTypes.find((st) => st._id === pendingSpaceArea.spaceTypeId);
			if (!spaceType) {
				useSectionEditStore.getState().deleteSection(sectionId);
				return;
			}
			patchDraft((draft) =>
				createAreaSpace(draft, sectionId, { id: newRecordId(), floorId: placeId, spaceType }),
			);
		},
		[placeId, spaceTypes],
	);

	return { handleSectionCreated };
}
