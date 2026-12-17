/**
 * Door tool state and the door operations on the map draft.
 * The doors themselves live in the draft (`doc.doors`, `doc.doorColor`).
 */

import { doorAnchor, reconcileWallItems } from "@app/map-core";
import type { DoorInstance, FoundationNode } from "@app/map-core";
import { create } from "zustand";
import { type DoorUpdates, addDoor, removeDoor, updateDoor } from "../lib/draft-structure";
import { checkpointDraft, editDraft, getDraft, patchDraft } from "./map-draft-store";

export type DoorPlaceKind = "door" | "opening";

interface DoorEditState {
	isDoorEditMode: boolean;
	/** What the door tool places: a door, or an opening with no leaf. */
	placeKind: DoorPlaceKind;
}

interface DoorEditActions {
	reset: () => void;
	enterDoorEditMode: () => void;
	exitDoorEditMode: () => void;
	setPlaceKind: (kind: DoorPlaceKind) => void;

	// `wallType` comes from the wall the door snapped to, so the door is
	// always drawn at that wall's thickness.
	addDoor: (x: number, y: number, wallType: "exterior" | "interior") => string;
	removeDoor: (id: string) => void;
	/** Move a door. No checkpoint: a drag marks its own undo step before the first move. */
	updateDoorPosition: (id: string, x: number, y: number, wallType: "exterior" | "interior") => void;
	/** Change a door's length, leaves or kind as one undo step. */
	updateDoor: (id: string, updates: DoorUpdates, mergeKey?: string) => void;
	setDoorColor: (color: string) => void;
	/** Drop doors no wall is under any more; restamp the wall type of the rest. */
	removeOrphanedDoors: (foundation: FoundationNode) => void;
	/** Start an undo step (called right before a drag's first move). */
	pushHistory: () => void;
}

export type DoorEditStore = DoorEditState & DoorEditActions;

export const useDoorEditStore = create<DoorEditStore>((set, get) => ({
	isDoorEditMode: false,
	placeKind: "door",

	reset: () => set({ isDoorEditMode: false, placeKind: "door" }),
	enterDoorEditMode: () => set({ isDoorEditMode: true }),
	exitDoorEditMode: () => set({ isDoorEditMode: false }),
	setPlaceKind: (placeKind) => set({ placeKind }),

	addDoor: (x, y, wallType) => {
		const id = `door_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
		const door: DoorInstance = { id, x, y, wallType };
		if (get().placeKind === "opening") door.kind = "opening";
		editDraft((draft) => addDoor(draft, door));
		return id;
	},

	removeDoor: (id) => editDraft((draft) => removeDoor(draft, id)),

	updateDoorPosition: (id, x, y, wallType) => {
		patchDraft((draft) => updateDoor(draft, id, { x, y, wallType }));
	},

	updateDoor: (id, updates, mergeKey) => {
		editDraft((draft) => updateDoor(draft, id, updates), mergeKey);
	},

	setDoorColor: (color) => {
		checkpointDraft();
		patchDraft({ doorColor: color });
	},

	removeOrphanedDoors: (foundation) => {
		const { doors } = getDraft();
		const next = reconcileWallItems(doors, foundation, doorAnchor);
		if (next !== doors) patchDraft({ doors: next });
	},

	pushHistory: () => checkpointDraft(),
}));
