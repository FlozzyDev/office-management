import type { Space } from "@/lib/api";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	DESK_1,
	DESK_2,
	DESK_TEMPLATE,
	FLOOR_ID,
	ICON_1,
	makeFloor,
	spaceTypes,
} from "../../lib/__tests__/floor-fixture";
import { redoDraft, undoDraft } from "../../lib/draft-history";
import { summarizeDraftChanges } from "../../lib/draft-payload";
import {
	addSpace,
	patchPositions,
	removeRecords,
	updateIcon,
	updateSpace,
} from "../../lib/map-draft";
import { useDoorEditStore } from "../door-edit-store";
import { useFoundationEditStore } from "../foundation-edit-store";
import {
	EMPTY_DRAFT,
	checkpointDraft,
	editDraft,
	getDraft,
	patchDraft,
	selectCanRedo,
	selectCanUndo,
	selectIsDraftDirty,
	useMapDraftStore,
} from "../map-draft-store";
import { useSelectionStore } from "../selection-store";
import { useWindowEditStore } from "../window-edit-store";

const store = useMapDraftStore;
const state = () => store.getState();
const dirty = () => selectIsDraftDirty(state());
const labels = () => getDraft().spaces.map((s) => s.label);

const addDesk = (id: string) =>
	editDraft((draft) =>
		addSpace(draft, {
			id,
			floorId: FLOOR_ID,
			spaceType: spaceTypes[0],
			templateId: DESK_TEMPLATE,
			position: { x: 0, y: 0 },
		}),
	);

beforeEach(() => {
	state().clear();
	useSelectionStore.getState().clearSelection();
	useFoundationEditStore.getState().reset();
	state().load(makeFloor(), spaceTypes);
});

afterEach(() => {
	vi.useRealTimers();
});

describe("loading", () => {
	it("starts clean with no history", () => {
		expect(state().floorId).toBe(FLOOR_ID);
		expect(state().hasStoredTrace).toBe(true);
		expect(state().doc).toBe(state().base);
		expect(dirty()).toBe(false);
		expect(selectCanUndo(state())).toBe(false);
		expect(selectCanRedo(state())).toBe(false);
	});

	it("knows a floor with nothing stored", () => {
		state().load({ ...makeFloor(), trace: null }, spaceTypes);
		expect(state().hasStoredTrace).toBe(false);
		state().noteStoredTrace();
		expect(state().hasStoredTrace).toBe(true);
	});

	it("clear drops the draft and its history", () => {
		addDesk("a".repeat(24));
		state().clear();
		expect(state().floorId).toBeNull();
		expect(state().doc).toBe(EMPTY_DRAFT);
		expect(state().past).toHaveLength(0);
		expect(dirty()).toBe(false);
	});
});

describe("editing", () => {
	it("an edit makes the draft dirty and is one undo step", () => {
		addDesk("a".repeat(24));
		expect(dirty()).toBe(true);
		expect(state().past).toHaveLength(1);
		expect(labels()).toContain("D-008");
		expect(state().base.spaces).toHaveLength(3);
	});

	it("an edit that changes nothing leaves no step", () => {
		editDraft((draft) => updateSpace(draft, "unknown", { label: "x" }));
		expect(dirty()).toBe(false);
		expect(state().past).toHaveLength(0);
	});

	it("untouched slices are shared between steps", () => {
		addDesk("a".repeat(24));
		const before = state().past[0];
		expect(getDraft().foundation).toBe(before.foundation);
		expect(getDraft().sections).toBe(before.sections);
		expect(getDraft().objects).toBe(before.objects);
		expect(getDraft().spaces).not.toBe(before.spaces);
	});

	it("a patch without a checkpoint joins the current step", () => {
		patchDraft({ floorTextureKey: "a" });
		expect(dirty()).toBe(true);
		expect(state().past).toHaveLength(0);
	});

	it("a drag is one step: checkpoint, then any number of patches", () => {
		checkpointDraft();
		for (let x = 1; x <= 20; x++) patchDraft((draft) => patchPositions(draft, { [DESK_1]: { x } }));
		expect(state().past).toHaveLength(1);
		expect(getDraft().positions[DESK_1].x).toBe(20);
		state().undo();
		expect(getDraft().positions[DESK_1].x).toBe(50);
	});

	it("a checkpoint with no change after it leaves no step", () => {
		checkpointDraft();
		checkpointDraft();
		expect(state().past).toHaveLength(0);
		addDesk("a".repeat(24));
		expect(state().past).toHaveLength(1);
	});

	it("a gesture groups several operations into one step", () => {
		state().gesture(() => {
			editDraft((draft) => removeRecords(draft, "space", [DESK_1]));
			editDraft((draft) => removeRecords(draft, "icon", [ICON_1]));
			useDoorEditStore.getState().addDoor(100, 0, "exterior");
		});
		expect(state().past).toHaveLength(1);
		state().undo();
		expect(state().doc).toBe(state().base);
	});

	it("extendStep adds to the step a drag already recorded", () => {
		checkpointDraft();
		patchDraft((draft) => patchPositions(draft, { [DESK_1]: { x: 60 } }));
		state().extendStep(() => {
			editDraft((draft) => removeRecords(draft, "icon", [ICON_1]));
			useDoorEditStore.getState().removeDoor("door1");
		});
		expect(state().past).toHaveLength(1);
		addDesk("a".repeat(24));
		expect(state().past).toHaveLength(2);
		state().undo();
		state().undo();
		expect(state().doc).toBe(state().base);
	});

	it("edits with the same merge key close together are one step", () => {
		vi.useFakeTimers();
		for (const label of ["F", "Fr", "Fro", "Front"]) {
			editDraft((draft) => updateSpace(draft, DESK_1, { label }), "label");
			vi.advanceTimersByTime(100);
		}
		expect(state().past).toHaveLength(1);
		vi.advanceTimersByTime(2000);
		editDraft((draft) => updateSpace(draft, DESK_1, { label: "Front desk" }), "label");
		expect(state().past).toHaveLength(2);
		editDraft((draft) => updateSpace(draft, DESK_2, { label: "Other" }), "other");
		expect(state().past).toHaveLength(3);
	});

	it("a merge does not swallow an unrelated edit made in between", () => {
		editDraft((draft) => updateSpace(draft, DESK_1, { label: "A" }), "label");
		addDesk("a".repeat(24));
		editDraft((draft) => updateSpace(draft, DESK_1, { label: "AB" }), "label");
		expect(state().past).toHaveLength(3);
	});

	it("keeps at most 100 steps", () => {
		for (let i = 0; i < 130; i++) editDraft({ floorTextureKey: `t${i}` });
		expect(state().past).toHaveLength(100);
	});
});

describe("undo and redo", () => {
	it("walks back and forward across kinds in order", () => {
		addDesk("a".repeat(24));
		useDoorEditStore.getState().addDoor(100, 0, "exterior");
		useFoundationEditStore.getState().setStrokeColor("#123456");
		editDraft((draft) => updateIcon(draft, ICON_1, { name: "Way out" }));
		useWindowEditStore.getState().removeWindow("win1");
		editDraft({ floorTextureKey: "porcelain.cream" });
		const end = state().doc;
		expect(state().past).toHaveLength(6);

		state().undo();
		expect(getDraft().floorTextureKey).toBe("planks.oak");
		expect(getDraft().windows.size).toBe(0);
		state().undo();
		expect(getDraft().windows.size).toBe(1);
		expect(getDraft().icons[0].name).toBe("Way out");
		state().undo();
		expect(getDraft().icons[0].name).toBe("Exit");
		expect(getDraft().foundation?.strokeColor).toBe("#123456");
		state().undo();
		expect(getDraft().foundation?.strokeColor).toBe("#cfc2ab");
		expect(getDraft().doors.size).toBe(2);
		state().undo();
		expect(getDraft().doors.size).toBe(1);
		expect(getDraft().spaces).toHaveLength(4);
		state().undo();
		expect(state().doc).toBe(state().base);
		expect(dirty()).toBe(false);
		expect(selectCanUndo(state())).toBe(false);

		state().undo();
		expect(state().future).toHaveLength(6);

		for (let i = 0; i < 6; i++) state().redo();
		expect(state().doc).toBe(end);
		expect(selectCanRedo(state())).toBe(false);
		state().redo();
		expect(state().doc).toBe(end);
	});

	it("a new edit after undo drops the redo steps", () => {
		addDesk("a".repeat(24));
		addDesk("b".repeat(24));
		state().undo();
		expect(selectCanRedo(state())).toBe(true);
		editDraft({ floorTextureKey: "x" });
		expect(selectCanRedo(state())).toBe(false);
		expect(labels()).not.toContain("D-009");
	});

	it("a desk added after an undo reuses the freed number", () => {
		addDesk("a".repeat(24));
		state().undo();
		addDesk("b".repeat(24));
		expect(labels().at(-1)).toBe("D-008");
	});

	it("undo drops selection of a record it removed", () => {
		const id = "a".repeat(24);
		addDesk(id);
		useSelectionStore.getState().select({ type: "entities", itemType: "space", ids: [DESK_1, id] });
		undoDraft();
		expect(useSelectionStore.getState().selection).toMatchObject({
			type: "entities",
			ids: [DESK_1],
		});
		redoDraft();
		expect(getDraft().spaces.some((s) => s._id === id)).toBe(true);
	});

	it("undo drops the active wall vertex it removed", () => {
		const walls = useFoundationEditStore.getState();
		walls.enterFoundationEditMode();
		const id = walls.addVertex(900, 900, false);
		expect(useFoundationEditStore.getState().vertexSelection.activeId).toBe(id);
		undoDraft();
		expect(useFoundationEditStore.getState().vertexSelection.activeId).toBeNull();
		expect(getDraft().foundation?.vertices).toHaveLength(4);
	});
});

describe("after a save", () => {
	it("the saved floor becomes the snapshot and history is gone", () => {
		const id = "a".repeat(24);
		addDesk(id);
		const saved = makeFloor();
		saved.spaces = [...saved.spaces, { ...getDraft().spaces.at(-1) } as Space];
		saved.positions = { ...saved.positions, [id]: { x: 0, y: 0 } };

		state().markSaved(saved, spaceTypes);

		expect(dirty()).toBe(false);
		expect(state().past).toHaveLength(0);
		expect(state().future).toHaveLength(0);
		expect(state().base.spaces).toHaveLength(4);
		expect(summarizeDraftChanges(state().base, state().doc).total).toBe(0);
		addDesk("b".repeat(24));
		expect(labels().at(-1)).toBe("D-009");
	});
});

describe("syncStoredSpaces", () => {
	const fresh = (patch: Partial<Space>): Space[] =>
		makeFloor().spaces.map((space) =>
			space._id === DESK_1 ? { ...space, updated_at: "2026-02-02T00:00:00.000Z", ...patch } : space,
		);

	it("takes group and amenities from the stored space without making the draft dirty", () => {
		state().syncStoredSpaces(fresh({ groupId: "g1", amenity_ids: ["wifi"] }));
		expect(getDraft().spaces[0]).toMatchObject({ groupId: "g1", amenity_ids: ["wifi"] });
		expect(dirty()).toBe(false);
		expect(state().past).toHaveLength(0);
	});

	it("keeps the draft's own edits to map fields", () => {
		editDraft((draft) => updateSpace(draft, DESK_1, { label: "Front" }));
		state().syncStoredSpaces(fresh({ groupId: "g1", label: "Stored name" }));
		expect(getDraft().spaces[0]).toMatchObject({ groupId: "g1", label: "Front" });
		expect(state().base.spaces[0]).toMatchObject({ groupId: "g1", label: "D-001" });
		expect(summarizeDraftChanges(state().base, state().doc).kinds.spaces.changed).toBe(1);
	});

	it("does nothing when nothing stored is newer", () => {
		const before = state().doc;
		state().syncStoredSpaces(makeFloor().spaces);
		expect(state().doc).toBe(before);
	});
});
