/**
 * Map draft store: the one local copy of a floor while it is being built.
 *
 * `doc` is the draft every builder action changes; `base` is the floor as it
 * was loaded or last saved. Nothing here talks to the API. The draft is
 * dirty when `doc !== base`, and undo history is a stack of earlier `doc`
 * objects, which share every slice an edit did not touch.
 */

import type { FloorMap, Space, SpaceType } from "@/lib/api";
import { DEFAULT_DOOR_COLOR } from "@app/map-core";
import { create } from "zustand";
import { type MapDraft, floorMapToDraft } from "../lib/map-draft";

const MAX_HISTORY = 100;

const MAP_OWNED_SPACE_FIELDS = [
	"label",
	"label_lines",
	"capacity",
	"space_type_id",
	"template_id",
	"slots",
	"is_reservable",
	"is_active",
] as const;

export const EMPTY_DRAFT: MapDraft = {
	foundation: null,
	floorPolygon: null,
	floorTextureKey: null,
	floorVisible: true,
	orientation: 0,
	pictureTransform: null,
	pictureVisible: true,
	doors: new Map(),
	doorColor: DEFAULT_DOOR_COLOR,
	windows: new Map(),
	sections: new Map(),
	stairs: [],
	rects: [],
	wallThickness: undefined,
	bounds: null,
	spaces: [],
	objects: [],
	icons: [],
	labels: [],
	positions: {},
};

type DraftUpdate = Partial<MapDraft> | ((draft: MapDraft) => MapDraft);

interface MapDraftState {
	/** The floor the draft belongs to; null when no draft is loaded */
	floorId: string | null;
	/** False for a floor nothing has been drawn on yet */
	hasStoredTrace: boolean;
	base: MapDraft;
	doc: MapDraft;
	past: MapDraft[];
	future: MapDraft[];
}

interface MapDraftActions {
	/** Start a draft from the stored floor. */
	load: (floor: FloorMap, spaceTypes: SpaceType[]) => void;
	/** After a save: the saved floor becomes both the snapshot and the draft; history is dropped. */
	markSaved: (floor: FloorMap, spaceTypes: SpaceType[]) => void;
	/**
	 * Take the fields the map does not own (group, amenities, assignments,
	 * image) from freshly stored spaces. Not an edit: no undo step, and the
	 * draft stays clean if it was.
	 */
	syncStoredSpaces: (stored: Space[]) => void;
	/** The floor now has a stored trace (a picture upload creates one). */
	noteStoredTrace: () => void;
	/** Drop the draft and its history. */
	clear: () => void;
	/**
	 * Mark the start of an undo step. The step is recorded when the draft
	 * next changes, so a checkpoint followed by no change leaves no step.
	 */
	checkpoint: () => void;
	/** Change the draft inside the current step (no checkpoint). */
	patch: (update: DraftUpdate) => void;
	/**
	 * One undoable change: checkpoint, then patch. Edits that share a
	 * `mergeKey` and follow each other closely (a slider being dragged, a
	 * name being typed) land in one step.
	 */
	edit: (update: DraftUpdate, mergeKey?: string) => void;
	/** Run several operations as one undo step. */
	gesture: <T>(run: () => T) => T;
	/** Run operations as part of the step the current gesture already recorded. */
	extendStep: <T>(run: () => T) => T;
	undo: () => void;
	redo: () => void;
}

export type MapDraftStore = MapDraftState & MapDraftActions;

// The draft a pending checkpoint was taken at, and whether the running
// gesture has already recorded its step.
let checkpointAt: MapDraft | null = null;
let gestureDepth = 0;
let gestureRecorded = false;
let lastMerge: { key: string; at: number; doc: MapDraft } | null = null;

const MERGE_WINDOW_MS = 1000;

const emptyState: MapDraftState = {
	floorId: null,
	hasStoredTrace: false,
	base: EMPTY_DRAFT,
	doc: EMPTY_DRAFT,
	past: [],
	future: [],
};

export const useMapDraftStore = create<MapDraftStore>((set, get) => ({
	...emptyState,

	load: (floor, spaceTypes) => {
		const draft = floorMapToDraft(floor, spaceTypes);
		checkpointAt = null;
		lastMerge = null;
		set({
			floorId: floor.floor_id,
			hasStoredTrace: floor.trace !== null,
			base: draft,
			doc: draft,
			past: [],
			future: [],
		});
	},

	markSaved: (floor, spaceTypes) => get().load(floor, spaceTypes),

	syncStoredSpaces: (stored) => {
		const { base, doc, floorId } = get();
		if (floorId === null) return;
		const byId = new Map(stored.map((space) => [space._id, space]));
		const refresh = (spaces: Space[]): Space[] => {
			let changed = false;
			const next = spaces.map((space) => {
				const fresh = byId.get(space._id);
				if (!fresh || fresh.updated_at === space.updated_at) return space;
				changed = true;
				const owned: Partial<Space> = {};
				for (const field of MAP_OWNED_SPACE_FIELDS) {
					(owned as Record<string, unknown>)[field] = space[field];
				}
				return { ...fresh, ...owned };
			});
			return changed ? next : spaces;
		};
		const baseSpaces = refresh(base.spaces);
		const docSpaces = doc.spaces === base.spaces ? baseSpaces : refresh(doc.spaces);
		if (baseSpaces === base.spaces && docSpaces === doc.spaces) return;
		const nextBase = baseSpaces === base.spaces ? base : { ...base, spaces: baseSpaces };
		const nextDoc =
			doc === base ? nextBase : docSpaces === doc.spaces ? doc : { ...doc, spaces: docSpaces };
		if (checkpointAt === doc) checkpointAt = nextDoc;
		set({ base: nextBase, doc: nextDoc });
	},

	noteStoredTrace: () => {
		if (get().floorId !== null && !get().hasStoredTrace) set({ hasStoredTrace: true });
	},

	clear: () => {
		checkpointAt = null;
		set({ ...emptyState });
	},

	checkpoint: () => {
		if (gestureDepth > 0 && gestureRecorded) return;
		checkpointAt = get().doc;
	},

	patch: (update) => {
		const { doc, past } = get();
		const next = typeof update === "function" ? update(doc) : { ...doc, ...update };
		if (next === doc) return;

		if (checkpointAt) {
			const grown = past.length >= MAX_HISTORY ? past.slice(1) : past.slice();
			grown.push(checkpointAt);
			if (gestureDepth > 0) gestureRecorded = true;
			checkpointAt = null;
			set({ doc: next, past: grown, future: [] });
			return;
		}
		set({ doc: next });
	},

	edit: (update, mergeKey) => {
		const now = Date.now();
		const continues =
			mergeKey !== undefined &&
			lastMerge?.key === mergeKey &&
			lastMerge.doc === get().doc &&
			now - lastMerge.at < MERGE_WINDOW_MS;
		if (!continues) get().checkpoint();
		get().patch(update);
		lastMerge = mergeKey === undefined ? null : { key: mergeKey, at: now, doc: get().doc };
	},

	gesture: (run) => {
		if (gestureDepth === 0) {
			gestureRecorded = false;
			checkpointAt = get().doc;
		}
		gestureDepth++;
		try {
			return run();
		} finally {
			gestureDepth--;
		}
	},

	extendStep: (run) => {
		if (gestureDepth > 0) return run();
		gestureRecorded = true;
		gestureDepth++;
		try {
			return run();
		} finally {
			gestureDepth--;
			gestureRecorded = false;
			checkpointAt = null;
		}
	},

	undo: () => {
		const { doc, past, future } = get();
		const previous = past[past.length - 1];
		if (!previous) return;
		checkpointAt = null;
		set({ doc: previous, past: past.slice(0, -1), future: [...future, doc] });
	},

	redo: () => {
		const { doc, past, future } = get();
		const next = future[future.length - 1];
		if (!next) return;
		checkpointAt = null;
		set({ doc: next, past: [...past, doc], future: future.slice(0, -1) });
	},
}));

export const selectIsDraftDirty = (state: MapDraftStore): boolean => state.doc !== state.base;
export const selectCanUndo = (state: MapDraftStore): boolean => state.past.length > 0;
export const selectCanRedo = (state: MapDraftStore): boolean => state.future.length > 0;

/** The draft right now, for code outside React. */
export const getDraft = (): MapDraft => useMapDraftStore.getState().doc;
export const patchDraft = (update: DraftUpdate): void => useMapDraftStore.getState().patch(update);
export const editDraft = (update: DraftUpdate, mergeKey?: string): void =>
	useMapDraftStore.getState().edit(update, mergeKey);
export const checkpointDraft = (): void => useMapDraftStore.getState().checkpoint();
