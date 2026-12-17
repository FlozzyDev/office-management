import { beforeEach, describe, expect, it } from "vitest";
import {
	clearAllPositionOverrides,
	getAllPositionOverrides,
	setPositionOverride,
} from "../../components/canvas/pixi/renderers/spaces";
import { useAdminCanvasStore } from "../../store/admin-canvas-store";
import { useDoorEditStore } from "../../store/door-edit-store";
import { useEditorUIStore } from "../../store/editor-ui-store";
import { useFoundationEditStore } from "../../store/foundation-edit-store";
import { editDraft, getDraft, useMapDraftStore } from "../../store/map-draft-store";
import { useSectionEditStore } from "../../store/section-edit-store";
import { useSelectionStore } from "../../store/selection-store";
import { useWindowEditStore } from "../../store/window-edit-store";
import { endBuilderSession, hasBuilderSession } from "../builder-session";
import { commitOverrides } from "../draft-overrides";
import { DESK_1, makeFloor, spaceTypes } from "./floor-fixture";

function openBuilder() {
	useMapDraftStore.getState().load(makeFloor(), spaceTypes);
	useEditorUIStore.getState().enterEditMode();
}

describe("builder session", () => {
	beforeEach(() => {
		endBuilderSession();
		clearAllPositionOverrides();
	});

	it("there is no session until the builder opens", () => {
		expect(hasBuilderSession()).toBe(false);
		openBuilder();
		expect(hasBuilderSession()).toBe(true);
	});

	it("ending the session drops the draft, tool state, selection and edit mode", () => {
		openBuilder();
		editDraft({ floorTextureKey: "x" });
		useFoundationEditStore.getState().enterFoundationEditMode();
		useFoundationEditStore.getState().selectVertex("a");
		useDoorEditStore.getState().enterDoorEditMode();
		useWindowEditStore.getState().enterWindowEditMode();
		useSectionEditStore.getState().startDrawingSection([0, 0]);
		useAdminCanvasStore.getState().setBoundingBox({ x: 0, y: 0, width: 10, height: 10 });
		useSelectionStore.getState().select({ type: "entities", itemType: "space", ids: [DESK_1] });
		setPositionOverride(DESK_1, { x: 999, y: 999 });

		endBuilderSession();

		expect(hasBuilderSession()).toBe(false);
		expect(useMapDraftStore.getState().floorId).toBeNull();
		expect(useMapDraftStore.getState().past).toHaveLength(0);
		expect(getDraft().spaces).toHaveLength(0);
		expect(useEditorUIStore.getState().isEditMode).toBe(false);
		expect(useFoundationEditStore.getState().isFoundationEditMode).toBe(false);
		expect(useFoundationEditStore.getState().vertexSelection.selectedIds.size).toBe(0);
		expect(useDoorEditStore.getState().isDoorEditMode).toBe(false);
		expect(useWindowEditStore.getState().isWindowEditMode).toBe(false);
		expect(useSectionEditStore.getState().isDrawingSection).toBe(false);
		expect(useAdminCanvasStore.getState().boundingBox).toBeNull();
		expect(useSelectionStore.getState().selection.type).toBe("none");
		expect(getAllPositionOverrides().has(DESK_1)).toBe(false);
	});

	it("a drag in progress lands in the draft as one step when committed", () => {
		openBuilder();
		setPositionOverride(DESK_1, { x: 70, y: 210 });
		expect(getDraft().positions[DESK_1]).toMatchObject({ x: 50, y: 200 });

		commitOverrides();

		expect(getDraft().positions[DESK_1]).toMatchObject({ x: 70, y: 210, rotation: 0 });
		expect(getAllPositionOverrides().has(DESK_1)).toBe(false);
		expect(useMapDraftStore.getState().past).toHaveLength(1);
	});

	it("opening a second floor after ending shows none of the first", () => {
		openBuilder();
		editDraft({ floorTextureKey: "x" });
		endBuilderSession();
		const other = { ...makeFloor(), floor_id: "f".repeat(24), spaces: [], trace: null };
		useMapDraftStore.getState().load(other, spaceTypes);
		expect(getDraft().spaces).toHaveLength(0);
		expect(getDraft().floorTextureKey).toBe("porcelain.cream");
		expect(useMapDraftStore.getState().doc).toBe(useMapDraftStore.getState().base);
	});
});
