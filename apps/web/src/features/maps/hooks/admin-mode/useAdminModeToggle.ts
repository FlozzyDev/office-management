/**
 * useAdminModeToggle - the builder session: load the floor into the map
 * draft, save it with one request, or discard it.
 *
 * Saving and leaving go through one dialog (`dialog` below, rendered by
 * `SaveMapDialog`). A failed save keeps the builder open and the draft intact.
 */

import { type FloorDeletionImpact, mapsApi } from "@/lib/api";
import type { QueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useRef, useState } from "react";
import { endBuilderSession } from "../../lib/builder-session";
import { commitOverrides, discardOverrides } from "../../lib/draft-overrides";
import {
	type DraftChangeSummary,
	type SaveErrorText,
	describeSaveError,
	draftToPayload,
	summarizeDraftChanges,
} from "../../lib/draft-payload";
import { useAdminCanvasStore } from "../../store/admin-canvas-store";
import { useEditorUIStore } from "../../store/editor-ui-store";
import { useFoundationEditStore } from "../../store/foundation-edit-store";
import { selectIsDraftDirty, useMapDraftStore } from "../../store/map-draft-store";
import type { UseAdminModeParams } from "./types";

export interface SaveMapDialogState {
	/** "save": the admin pressed Save Map. "leave": they are leaving with unsaved changes. */
	mode: "save" | "leave";
	summary: DraftChangeSummary;
	/** Reservations the save would cancel; null while loading or when no stored space is deleted */
	impact: FloorDeletionImpact | null;
	impactLoading: boolean;
	saving: boolean;
	error: SaveErrorText | null;
}

interface UseAdminModeToggleDeps {
	params: Pick<UseAdminModeParams, "placeId" | "spaceTypes" | "bumpPreviewVersion">;
	queryClient: QueryClient;
}

/** What a save would change right now, with any gesture in flight folded in. */
function currentSummary(): DraftChangeSummary {
	commitOverrides();
	useFoundationEditStore.getState().pruneOrphanVertices();
	const { base, doc } = useMapDraftStore.getState();
	return summarizeDraftChanges(base, doc);
}

export function useAdminModeToggle({ params, queryClient }: UseAdminModeToggleDeps) {
	const { placeId, spaceTypes, bumpPreviewVersion } = params;

	const isEditMode = useEditorUIStore((s) => s.isEditMode);
	const isDirty = useMapDraftStore(selectIsDraftDirty);
	const [isLoading, setIsLoading] = useState(false);
	const [dialog, setDialog] = useState<SaveMapDialogState | null>(null);
	const [newMapPrompt, setNewMapPrompt] = useState(false);
	const afterLeaveRef = useRef<(() => void) | null>(null);

	/** Load the floor into the draft and open the builder. */
	const enterAdminMode = useCallback(async (): Promise<boolean> => {
		if (!placeId) return false;
		setIsLoading(true);
		try {
			const floor = await mapsApi.get(placeId);
			discardOverrides();
			useMapDraftStore.getState().load(floor, spaceTypes);

			const adminStore = useAdminCanvasStore.getState();
			adminStore.resetLayerVisibility();
			const hasContent =
				(floor.trace?.foundation?.vertices?.length ?? 0) > 0 ||
				(floor.trace?.sections?.length ?? 0) > 0 ||
				floor.spaces.length > 0 ||
				floor.trace?.background_image_url != null;
			adminStore.setBoundingBox(hasContent ? (floor.trace?.bounds ?? null) : null);

			useEditorUIStore.getState().enterEditMode();
			setNewMapPrompt(!floor.trace);
			return true;
		} catch (error) {
			console.error("Failed to load the map for editing:", error);
			return false;
		} finally {
			setIsLoading(false);
		}
	}, [placeId, spaceTypes]);

	const leave = useCallback(() => {
		endBuilderSession();
		setDialog(null);
		setNewMapPrompt(false);
		bumpPreviewVersion();
		const after = afterLeaveRef.current;
		afterLeaveRef.current = null;
		after?.();
	}, [bumpPreviewVersion]);

	const openDialog = useCallback(
		(mode: "save" | "leave", summary: DraftChangeSummary) => {
			const needsImpact = summary.deletedSpaceIds.length > 0 && !!placeId;
			setDialog({
				mode,
				summary,
				impact: null,
				impactLoading: needsImpact,
				saving: false,
				error: null,
			});
			if (!needsImpact || !placeId) return;
			mapsApi
				.deletionImpact(placeId, summary.deletedSpaceIds)
				.then((impact) => setDialog((d) => (d ? { ...d, impact, impactLoading: false } : d)))
				.catch((error) => {
					console.error("Failed to load the deletion impact:", error);
					setDialog((d) => (d ? { ...d, impactLoading: false } : d));
				});
		},
		[placeId],
	);

	/** Save Map: nothing to save closes the builder; otherwise the dialog opens. */
	const requestSave = useCallback(() => {
		const summary = currentSummary();
		if (summary.total === 0) leave();
		else openDialog("save", summary);
	}, [leave, openDialog]);

	/** Leave the builder, asking first when there are unsaved changes. `after` runs once it has closed. */
	const requestLeave = useCallback(
		(after?: () => void) => {
			afterLeaveRef.current = after ?? null;
			const summary = currentSummary();
			if (summary.total === 0) leave();
			else openDialog("leave", summary);
		},
		[leave, openDialog],
	);

	const confirmSave = useCallback(async () => {
		const { floorId, doc, hasStoredTrace } = useMapDraftStore.getState();
		if (!floorId || !dialog) return;
		const bounds = useAdminCanvasStore.getState().boundingBox ?? doc.bounds;
		const payload = draftToPayload(doc, {
			omitTrace: !hasStoredTrace && !dialog.summary.traceChanged && !bounds,
			bounds,
		});

		setDialog((d) => (d ? { ...d, saving: true, error: null } : d));
		try {
			const saved = await mapsApi.save(floorId, payload);
			useMapDraftStore.getState().markSaved(saved.floor, spaceTypes);
			await Promise.all(
				[
					"trace",
					"layout",
					"spaces",
					"floorIcons",
					"floorObjects",
					"floorLabels",
					"reservations",
				].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
			);
			leave();
		} catch (error) {
			console.error("Failed to save the map:", error);
			setDialog((d) => (d ? { ...d, saving: false, error: describeSaveError(error) } : d));
		}
	}, [dialog, spaceTypes, queryClient, leave]);

	const discard = useCallback(() => leave(), [leave]);

	const dismissNewMapPrompt = useCallback(() => setNewMapPrompt(false), []);

	const keepEditing = useCallback(() => {
		afterLeaveRef.current = null;
		setDialog(null);
	}, []);

	useEffect(() => {
		if (!isEditMode || !isDirty) return;
		const handleBeforeUnload = (e: BeforeUnloadEvent) => {
			e.preventDefault();
			e.returnValue = "";
		};
		window.addEventListener("beforeunload", handleBeforeUnload);
		return () => window.removeEventListener("beforeunload", handleBeforeUnload);
	}, [isEditMode, isDirty]);

	return {
		isEditMode,
		isLoading,
		isDirty: isEditMode && isDirty,
		enterAdminMode,
		requestSave,
		requestLeave,
		confirmSave,
		discard,
		keepEditing,
		dialog,
		/** True from entering the builder on a floor with no stored map until the admin picks a start. */
		newMapPrompt: newMapPrompt && isEditMode,
		dismissNewMapPrompt,
	};
}
