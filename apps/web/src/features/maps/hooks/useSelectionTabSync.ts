/**
 * useSelectionTabSync — when the user selects something on the canvas in
 * admin mode, automatically switch the editor's L1/L2 tabs to match.
 *
 * Routing:
 *   space (workspace)         → spaces / workspaces
 *   space (parking)           → spaces / parking
 *   space (room/meeting room) → areas  / meeting-rooms
 *   space (office)            → areas  / offices
 *   space (zone/aoi)          → areas  / area-of-interest
 *   icon                      → design / icons
 *   object                    → design / objects
 *   section (space-area)      → areas  / (matching subtype, by category)
 *   door                      → walls  / doors
 *   filler                    → walls  / filler
 *
 * Selection clearing does NOT auto-revert tabs — leaving the user where
 * they were once they deselect.
 */

import type { Space, SpaceType } from "@/lib/api";
import { useEffect } from "react";
import { type L1Tab, type L2Tab, useEditorUIStore } from "../store/editor-ui-store";
import { type Selection, useSelectionStore } from "../store/selection-store";
import { getDraft } from "../store/map-draft-store";

interface UseSelectionTabSyncParams {
	spaces: Space[];
	spaceTypes: SpaceType[];
	isEditMode: boolean;
}

export function useSelectionTabSync({ spaces, spaceTypes, isEditMode }: UseSelectionTabSyncParams) {
	const selection = useSelectionStore((s) => s.selection);

	useEffect(() => {
		if (!isEditMode) return;
		if (selection.type === "none") return;

		const target = resolveTabFromSelection(selection, spaces, spaceTypes);
		if (!target) return;

		const ui = useEditorUIStore.getState();
		if (ui.activeL1 === target.l1 && ui.activeL2 === target.l2) return;
		ui.setActive(target.l1, target.l2);
	}, [selection, spaces, spaceTypes, isEditMode]);
}

// ── Resolution ─────────────────────────────────────────────────────────────

function resolveTabFromSelection(
	selection: Selection,
	spaces: Space[],
	spaceTypes: SpaceType[],
): { l1: L1Tab; l2: L2Tab } | null {
	if (selection.type === "entities") {
		if (selection.itemType === "icon") {
			return { l1: "design", l2: "icons" };
		}
		if (selection.itemType === "object") {
			return { l1: "design", l2: "objects" };
		}
		if (selection.itemType === "label") {
			return { l1: "design", l2: "labels" };
		}
		if (selection.itemType === "filler") {
			return { l1: "walls", l2: "filler" };
		}
		if (selection.itemType === "space" && selection.ids.length > 0) {
			const space = spaces.find((s) => s._id === selection.ids[0]);
			if (!space) return null;
			const spaceType = spaceTypes.find((t) => t._id === space.space_type_id);
			return spaceTypeToTab(spaceType);
		}
		return null;
	}

	if (selection.type === "section") {
		// Sections are no longer the user-facing selection — defensive fallback
		// only. Route by the linked space's type category if the store has it.
		const section = getDraft().sections.get(selection.sectionId);
		if (!section) return null;
		switch (section.spaceTypeCategory) {
			case "room":
				return { l1: "areas", l2: "meeting-rooms" };
			case "office":
				return { l1: "areas", l2: "offices" };
			case "aoi":
				return { l1: "areas", l2: "area-of-interest" };
			default:
				return null;
		}
	}

	if (selection.type === "drawn") {
		return { l1: "design", l2: selection.kind === "rect" ? "counters" : "stairs" };
	}
	if (selection.type === "door") {
		return { l1: "walls", l2: "doors" };
	}

	if (selection.type === "window") {
		return { l1: "walls", l2: "windows" };
	}

	return null;
}

function spaceTypeToTab(spaceType: SpaceType | undefined): { l1: L1Tab; l2: L2Tab } | null {
	if (!spaceType) return null;
	switch (spaceType.category) {
		case "workspace":
		case "spot":
			return { l1: "spaces", l2: "workspaces" };
		case "parking":
			return { l1: "spaces", l2: "parking" };
		case "room":
			return { l1: "areas", l2: "meeting-rooms" };
		case "office":
			return { l1: "areas", l2: "offices" };
		case "aoi":
			return { l1: "areas", l2: "area-of-interest" };
		default:
			return null;
	}
}
