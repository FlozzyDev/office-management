import type { RefObject } from "react";
import { useCallback, useEffect, useRef } from "react";
import type { useFoundationVertexEditing } from "../../../../hooks/useFoundationVertexEditing";
import type { useSectionFillTool } from "../../../../hooks/useSectionFillTool";
import type { useSectionPenTool } from "../../../../hooks/useSectionPenTool";
import type { useSectionVertexEditing } from "../../../../hooks/useSectionVertexEditing";
import { isTextInputTarget } from "../../../../lib/dom";
import { useAdminCanvasStore } from "../../../../store/admin-canvas-store";
import { useDoorEditStore } from "../../../../store/door-edit-store";
import { useEditorUIStore } from "../../../../store/editor-ui-store";
import { useFoundationEditStore } from "../../../../store/foundation-edit-store";
import { type SectionTool, useSectionEditStore } from "../../../../store/section-edit-store";
import { useSelectionStore } from "../../../../store/selection-store";
import { useWindowEditStore } from "../../../../store/window-edit-store";
import {
	type IconInstance,
	type LabelInstance,
	type ObjectInstance,
	type SpaceVisualInstance,
	isOverlayObjectTemplate,
} from "../../../../types";
import { clearPlacementGuides, snapPlacement } from "../canvas-interaction";
import type { RenderCallbacks } from "../canvas-rendering";
import { entitySize } from "../entity-size";
import { getFloorMetrics } from "../floor-metrics";
import { renderDoorPreview, setDoorPreviewState } from "../renderers/door-preview";
import { renderDrawingPreview, setDrawingPreviewState } from "../renderers/drawing-preview";
import { renderLabelPreview, setLabelPreviewState } from "../renderers/label-preview";
import { renderPendingPath, setPendingPathState } from "../renderers/pending-path";
import { renderPlacementPreview, setPlacementPreviewState } from "../renderers/placement-preview";
import { renderWindowPreview, setWindowPreviewState } from "../renderers/window-preview";
import type { PixiLayers } from "../setup";
import { setLatestCursorWorldPos } from "../cursor-tracker";
import { isDragInProgress } from "../drag-manager";
import { hitTestDoors } from "@app/map-core";
import { hitTestEdge } from "../utils/edge-hit-testing";
import { hitTestWindows } from "@app/map-core";
import type { UseDoorInteractionReturn } from "./useDoorInteraction";
import type { UseDrawnInteractionReturn } from "./useDrawnInteraction";
import type { UseWindowInteractionReturn } from "./useWindowInteraction";
import { getDraft } from "../../../../store/map-draft-store";

export interface UseCanvasInteractionParams {
	containerRef: RefObject<HTMLDivElement | null>;
	appRef: RefObject<import("pixi.js").Application | null>;
	layersRef: RefObject<PixiLayers | null>;
	isEditMode: boolean;
	activeSectionTool: SectionTool | import("../../../../store/admin-canvas-store").CanvasTool;
	editingSectionId: string | null | undefined;
	isDrawingSection: boolean;
	drawingPoints: [number, number][];
	foundationEditMode: boolean;
	foundationActiveVertexId: string | null | undefined;
	callbacksRef: RefObject<RenderCallbacks>;
	getWorldPosition: (clientX: number, clientY: number) => { x: number; y: number } | null;
	vertexEditing: ReturnType<typeof useSectionVertexEditing>;
	foundationVertexEditing: ReturnType<typeof useFoundationVertexEditing>;
	penTool: ReturnType<typeof useSectionPenTool>;
	fillTool: ReturnType<typeof useSectionFillTool>;
	startMarquee: (e: PointerEvent) => void;
	doorInteraction?: UseDoorInteractionReturn;
	windowInteraction?: UseWindowInteractionReturn;
	drawnInteraction?: UseDrawnInteractionReturn;
	onEdgeRightClick?: (edgeId: string, clientX: number, clientY: number) => void;
	/** Spaces / icons / objects fed in for double-click hit-testing — lets a
	 * dbl-click jump to that entity's L1/L2 tab regardless of what edit mode
	 * is currently active. AABB hit-test only (rotation ignored). */
	spaceVisuals?: SpaceVisualInstance[];
	icons?: IconInstance[];
	objects?: ObjectInstance[];
	/** Object templates — resolves overlay families (Sink) for dbl-click priority. */
	objectTemplates?: Map<string, import("@/lib/api").ObjectTemplate>;
	spaceTemplates?: Map<string, import("@/lib/api").SpaceVisualObject>;
	iconTemplates?: Map<string, import("@/lib/api").IconTemplate>;
	/** Standalone labels — for double-click-to-edit hit testing. */
	labels?: LabelInstance[];
	/** Open the inline label editor. `existing` is set when re-editing a label;
	 *  omitted when placing a new one via the Labels tool. */
	onRequestLabelEditor?: (
		worldPos: { x: number; y: number },
		existing?: { id: string; text: string },
	) => void;
	/** Open the inline editor for a SPACE label (double-click on a desk label).
	 *  Commits via spacesApi rather than the standalone-label path. */
	onRequestSpaceLabelEditor?: (
		worldPos: { x: number; y: number },
		target: { spaceId: string; text: string },
	) => void;
	/** Open the inline editor for an ICON's name label (double-click).
	 *  Edits the map draft. */
	onRequestIconLabelEditor?: (
		worldPos: { x: number; y: number },
		target: { iconId: string; text: string },
	) => void;
}

/**
 * Wires all DOM event handlers for canvas interaction in admin mode:
 * double-click, pointer down/move, keyboard (pen tool, shift tracking).
 */
export function useCanvasInteraction({
	containerRef,
	appRef,
	layersRef,
	isEditMode,
	activeSectionTool,
	editingSectionId,
	isDrawingSection,
	drawingPoints,
	foundationEditMode,
	foundationActiveVertexId,
	callbacksRef,
	getWorldPosition,
	vertexEditing,
	foundationVertexEditing,
	penTool,
	fillTool,
	startMarquee,
	doorInteraction,
	windowInteraction,
	drawnInteraction,
	onEdgeRightClick,
	spaceVisuals,
	icons,
	objects,
	objectTemplates,
	spaceTemplates,
	iconTemplates,
	labels,
	onRequestLabelEditor,
	onRequestSpaceLabelEditor,
	onRequestIconLabelEditor,
}: UseCanvasInteractionParams): void {
	// Track cursor position for drawing preview (ref + RAF, no React re-renders)
	const cursorPosRef = useRef<{ x: number; y: number } | null>(null);
	const drawingRafRef = useRef<number>(0);
	const pendingPathRafRef = useRef<number>(0);
	const placementPreviewRafRef = useRef<number>(0);
	const doorPreviewRafRef = useRef<number>(0);
	const labelPreviewRafRef = useRef<number>(0);
	const windowPreviewRafRef = useRef<number>(0);
	const shiftPressedRef = useRef(false);
	const spacePressedRef = useRef(false);

	// Latest entity arrays for dbl-click hit-testing — kept in refs so the
	// interaction effect doesn't rebuild every time these arrays change.
	const spaceVisualsRef = useRef<SpaceVisualInstance[]>(spaceVisuals ?? []);
	const iconsRef = useRef<IconInstance[]>(icons ?? []);
	const objectsRef = useRef<ObjectInstance[]>(objects ?? []);
	const objectTemplatesRef = useRef(objectTemplates);
	const spaceTemplatesRef = useRef(spaceTemplates);
	const iconTemplatesRef = useRef(iconTemplates);
	const labelsRef = useRef<LabelInstance[]>(labels ?? []);
	spaceVisualsRef.current = spaceVisuals ?? [];
	iconsRef.current = icons ?? [];
	objectsRef.current = objects ?? [];
	objectTemplatesRef.current = objectTemplates;
	spaceTemplatesRef.current = spaceTemplates;
	iconTemplatesRef.current = iconTemplates;
	labelsRef.current = labels ?? [];

	// In-flight window gestures (vertex/door/window drags). Hook-
	// scoped so the main interaction effect's re-runs can't tear down a live
	// drag — see the teardown effect below for the full story.
	const activeGesturesRef = useRef<
		Array<{ move: (e: PointerEvent) => void; up: (e: PointerEvent) => void }>
	>([]);
	const pruneGesture = useCallback((up: (e: PointerEvent) => void) => {
		const gestures = activeGesturesRef.current;
		const idx = gestures.findIndex((g) => g.up === up);
		if (idx !== -1) gestures.splice(idx, 1);
	}, []);

	// Unhook any still-live gesture ONLY on real teardowns — admin-mode
	// change or unmount. The main effect must not do this in its own cleanup:
	// it re-runs on renderer-data dep changes triggered by the very
	// pointerdown that starts a drag, which killed the drag's window
	// listeners one frame in (regression: vertex selected but never moved).
	// biome-ignore lint/correctness/useExhaustiveDependencies: isEditMode is deliberately a cleanup trigger, not read in the body
	useEffect(() => {
		return () => {
			for (const gesture of activeGesturesRef.current) {
				window.removeEventListener("pointermove", gesture.move);
				window.removeEventListener("pointerup", gesture.up);
			}
			activeGesturesRef.current.length = 0;
		};
	}, [isEditMode]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: refs (containerRef, layersRef, callbacksRef) are stable, .current accessed at runtime
	useEffect(() => {
		const el = containerRef.current;
		if (!el || !isEditMode) return;

		// Ad-hoc window gestures (vertex/door/window drags) remove
		// their own listeners on pointerup — the ref registry exists only so a
		// REAL teardown (admin-mode exit, floor switch, unmount) can unhook a
		// gesture that's still mid-drag. CRITICAL: gestures are tracked in a
		// hook-scoped ref and unhooked ONLY in this effect's cleanup when
		// admin mode is actually ending — NOT on every effect re-run. The
		// pointerdown that starts a drag also updates selection state, which
		// re-renders and re-runs this effect (deps include renderer data) —
		// unhooking here unconditionally killed every drag one frame after it
		// started (vertex drags broke: select worked, move never fired).
		const activeGestures = activeGesturesRef.current;

		const onDblClick = (e: MouseEvent) => {
			// Double-click only relevant in select mode
			if (activeSectionTool === "select") {
				const { layerLocked } = useAdminCanvasStore.getState();

				// Entity-label double-click → inline label editor, right on the
				// canvas. Checked first: the label renders on top of its entity, so
				// a PIXI hit test resolving to a labelContainer means the user is
				// aiming at the label. Space desk labels and icon name labels share
				// this walk — the owning entity is identified by the ancestor's
				// `space_`/`icon_` container label. Multi-line space labels
				// (label_lines > 1) fall through — the side panel handles those.
				if ((onRequestSpaceLabelEditor || onRequestIconLabelEditor) && !layerLocked.spaces) {
					const app = appRef.current;
					if (app) {
						const canvas = app.canvas as HTMLCanvasElement;
						const rect = canvas.getBoundingClientRect();
						let node: import("pixi.js").Container | null = app.renderer.events.rootBoundary.hitTest(
							e.clientX - rect.left,
							e.clientY - rect.top,
						) as import("pixi.js").Container | null;
						let sawLabelContainer = false;
						while (node) {
							if (node.label === "labelContainer") sawLabelContainer = true;
							if (sawLabelContainer && typeof node.label === "string") {
								if (node.label.startsWith("space_") && onRequestSpaceLabelEditor) {
									const spaceId = node.label.slice("space_".length);
									const visual = spaceVisualsRef.current.find((v) => v.spaceId === spaceId);
									const isMultiLine = (visual?.labelLines?.length ?? 0) > 1;
									const worldPos = getWorldPosition(e.clientX, e.clientY);
									if (visual && worldPos && !isMultiLine) {
										const currentText = visual.label ?? "";
										onRequestSpaceLabelEditor(worldPos, { spaceId, text: currentText });
										return;
									}
									break;
								}
								if (
									node.label.startsWith("icon_") &&
									onRequestIconLabelEditor &&
									!useAdminCanvasStore.getState().layerLocked.icons
								) {
									const iconId = node.label.slice("icon_".length);
									const icon = iconsRef.current.find((i) => i.id === iconId);
									const worldPos = getWorldPosition(e.clientX, e.clientY);
									if (icon && worldPos) {
										onRequestIconLabelEditor(worldPos, { iconId, text: icon.name });
										return;
									}
									break;
								}
							}
							node = node.parent as import("pixi.js").Container | null;
						}
					}
				}

				// Try door double-click first — doors sit on top of walls,
				// so they get priority. Double-clicking a door selects it +
				// switches L1/L2 to Walls/Doors. The select tool stays active
				// (useEditorTabEffects keeps "select" when a door is selected)
				// so the user can immediately drag the door.
				if (!layerLocked.doors) {
					const worldPos = getWorldPosition(e.clientX, e.clientY);
					if (worldPos) {
						const { doors } = getDraft();
						const { isDoorEditMode } = useDoorEditStore.getState();
						const foundationForDoors = getDraft().foundation;
						const hitDoorId = hitTestDoors(
							worldPos,
							doors.values(),
							foundationForDoors,
							getFloorMetrics(),
						);
						if (hitDoorId) {
							if (!isDoorEditMode) {
								useAdminCanvasStore.getState().enterEditMode("doors");
								useDoorEditStore.getState().enterDoorEditMode();
							}
							useSelectionStore.getState().select({ type: "door", doorId: hitDoorId });
							useEditorUIStore.getState().setActive("walls", "doors");
							callbacksRef.current.onSelectSpace(null);
							callbacksRef.current.onSelectVisual(null);
							return;
						}
					}
				}

				// Then try window double-click — same behavior as doors but
				// jumps to Walls/Windows with the window selected (select tool
				// stays active so the user can drag it).
				{
					const worldPos = getWorldPosition(e.clientX, e.clientY);
					if (worldPos) {
						const { windows } = getDraft();
						const { isWindowEditMode } = useWindowEditStore.getState();
						const hitWindowId = hitTestWindows(worldPos, windows.values(), getFloorMetrics());
						if (hitWindowId) {
							if (!isWindowEditMode) {
								useWindowEditStore.getState().enterWindowEditMode();
							}
							useSelectionStore.getState().select({ type: "window", windowId: hitWindowId });
							useEditorUIStore.getState().setActive("walls", "windows");
							callbacksRef.current.onSelectSpace(null);
							callbacksRef.current.onSelectVisual(null);
							return;
						}
					}
				}

				// Try foundation double-click (enter edit mode or insert vertex)
				if (!layerLocked.walls) {
					const wasAlreadyEditing = useFoundationEditStore.getState().isFoundationEditMode;
					const foundationConsumed = foundationVertexEditing.handleDoubleClick(
						e.clientX,
						e.clientY,
					);
					if (foundationConsumed) {
						// Sync the layer system if we just entered foundation edit mode
						if (!wasAlreadyEditing && useFoundationEditStore.getState().isFoundationEditMode) {
							useAdminCanvasStore.getState().enterEditMode("walls");
						}
						callbacksRef.current.onSelectSpace(null);
						callbacksRef.current.onSelectVisual(null);
						return;
					}
				}

				// Then try entity double-click — icons (top), spaces, objects.
				// On hit, the selection callback flows through useSelectionTabSync
				// which swaps L1/L2 to the matching tab (Spaces/Desks for a desk,
				// Design/Icons for an icon, etc); useEditorTabEffects then exits
				// whatever wall/door/section edit context the user was in.
				// AABB hit-test ignores rotation — close enough for navigation.
				{
					const worldPos = getWorldPosition(e.clientX, e.clientY);
					if (worldPos) {
						const hitsAabb = (cx: number, cy: number, w: number, h: number) =>
							worldPos.x >= cx - w / 2 &&
							worldPos.x <= cx + w / 2 &&
							worldPos.y >= cy - h / 2 &&
							worldPos.y <= cy + h / 2;

						// Labels (rendered above icons) — double-click re-opens the
						// inline editor seeded with the current text.
						if (onRequestLabelEditor) {
							for (const lbl of labelsRef.current) {
								const fontSize = lbl.fontSize ?? 16;
								const w = Math.max(20, lbl.text.length * fontSize * 0.6);
								const h = fontSize * 1.4;
								if (hitsAabb(lbl.x, lbl.y, w, h)) {
									onRequestLabelEditor({ x: lbl.x, y: lbl.y }, { id: lbl.id, text: lbl.text });
									return;
								}
							}
						}

						// Icons (rendered above spaces/objects)
						for (const icon of iconsRef.current) {
							const { width: w, height: h } = entitySize(
								icon.id,
								icon,
								iconTemplatesRef.current?.get(icon.templateId),
							);
							if (hitsAabb(icon.x, icon.y, w, h)) {
								callbacksRef.current.onSelectVisual(icon.id);
								callbacksRef.current.onSelectSpace(null);
								return;
							}
						}

						// Spaces (workspaces / parking)
						for (const sv of spaceVisualsRef.current) {
							const { width: w, height: h } = entitySize(
								sv.spaceId,
								sv,
								spaceTemplatesRef.current?.get(sv.templateId),
							);
							if (hitsAabb(sv.x, sv.y, w, h)) {
								callbacksRef.current.onSelectSpace(sv.spaceId);
								callbacksRef.current.onSelectVisual(null);
								return;
							}
						}

						// Objects (rendered below spaces). Overlay families (Sink)
						// paint ON TOP of sibling objects, so they get first crack
						// at the hit — array order would otherwise let the counter
						// underneath swallow the double-click.
						const overlayObjs: ObjectInstance[] = [];
						const baseObjs: ObjectInstance[] = [];
						for (const obj of objectsRef.current) {
							const tpl = objectTemplatesRef.current?.get(obj.templateId);
							(isOverlayObjectTemplate(tpl) ? overlayObjs : baseObjs).push(obj);
						}
						for (const obj of [...overlayObjs, ...baseObjs]) {
							const { width: w, height: h } = entitySize(
								obj.id,
								obj,
								objectTemplatesRef.current?.get(obj.templateId),
							);
							if (hitsAabb(obj.x, obj.y, w, h)) {
								callbacksRef.current.onSelectVisual(obj.id);
								callbacksRef.current.onSelectSpace(null);
								return;
							}
						}
					}
				}

				// A counter or stair under everything else: select it, which
				// switches to its Design tab.
				{
					const worldPos = getWorldPosition(e.clientX, e.clientY);
					const hit = worldPos ? drawnInteraction?.hitTestDrawn(worldPos) : null;
					if (hit) {
						callbacksRef.current.onSelectSpace(null);
						callbacksRef.current.onSelectVisual(null);
						useSelectionStore.getState().select({ type: "drawn", ...hit });
						return;
					}
				}

				// Double-click on an area: enter shape-edit mode (vertex handles
				// become visible) AND select the linked Space so its detail panel
				// opens. vertexEditing.handleDoubleClick already calls
				// enterSectionEditMode internally — we surface the linked-space
				// selection for area-backed sections, or a filler entity
				// selection for wall-filler sections (no linked space).
				if (!layerLocked.areas) {
					const enteredSectionId = vertexEditing.handleDoubleClick(e.clientX, e.clientY);
					if (enteredSectionId) {
						const section = getDraft().sections.get(enteredSectionId);
						if (section?.sectionType === "wall-filler") {
							useSelectionStore.getState().select({
								type: "entities",
								ids: [enteredSectionId],
								itemType: "filler",
							});
							callbacksRef.current.onSelectSpace(null);
							callbacksRef.current.onSelectVisual(null);
						} else if (section?.spaceId) {
							callbacksRef.current.onSelectSpace(section.spaceId);
							callbacksRef.current.onSelectVisual(null);
						}
					}
				}
			}
		};

		const onPointerDown = (e: PointerEvent) => {
			// Only left click (button 0) triggers admin interactions.
			// Middle mouse (1) and right click (2) are reserved for pan/context menu.
			if (e.button !== 0) return;

			// When spacebar is held, don't consume the event — let pan/zoom handle it
			if (spacePressedRef.current) return;

			// Pan tool armed (toolbar toggle — spacebar-pan also routes the
			// tool to "pan"): the canvas is in navigation mode, so selection /
			// marquee / draw handling must not consume the pointerdown.
			if (useAdminCanvasStore.getState().activeTool === "pan") return;

			// ── Click-to-place: if a template is pending, place it on canvas click ──
			{
				const pending = useAdminCanvasStore.getState().pendingTemplate;
				if (pending && callbacksRef.current?.onCreateFromTemplate) {
					const worldPos = getWorldPosition(e.clientX, e.clientY);
					if (worldPos) {
						const place = snapPlacement(
							worldPos,
							pending.width,
							pending.height,
							layersRef.current?.placementPreview.parent?.scale.x ?? 1,
						);
						clearPlacementGuides();
						callbacksRef.current.onCreateFromTemplate(pending.templateId, pending.type, place);
						e.stopPropagation();
						return;
					}
				}
			}

			// ── Label tool: click the map to drop a new text label ──
			// Active only when the Label tool is toggled on (toggleable like the
			// Door tool). Clicking an EXISTING label is left to PIXI (select/drag);
			// clicking anywhere else — empty floor, background, a section — opens
			// the inline create editor. (We must only defer for label hits: the
			// floor/background/sections are all hit-testable, so a generic
			// "did we hit anything?" check would block creation everywhere.)
			if (activeSectionTool === "label" && onRequestLabelEditor) {
				const app = appRef.current;
				const labelsLayer = layersRef.current?.labels ?? null;
				let hitExistingLabel = false;
				if (app && labelsLayer) {
					const canvas = app.canvas as HTMLCanvasElement;
					const rect = canvas.getBoundingClientRect();
					let node: import("pixi.js").Container | null = app.renderer.events.rootBoundary.hitTest(
						e.clientX - rect.left,
						e.clientY - rect.top,
					) as import("pixi.js").Container | null;
					// Climb the parent chain — a hit on a label container (or its
					// children) lives under the labels layer.
					while (node) {
						if (node === labelsLayer) {
							hitExistingLabel = true;
							break;
						}
						node = node.parent as import("pixi.js").Container | null;
					}
				}
				if (!hitExistingLabel) {
					const worldPos = getWorldPosition(e.clientX, e.clientY);
					if (worldPos) {
						onRequestLabelEditor(worldPos);
						e.stopPropagation();
						return;
					}
				}
			}

			// Counters and stairs (their own Design tabs): picked by maths
			if (drawnInteraction?.handleDrawnPointerDown(e)) {
				e.stopPropagation();
				const onMove = (me: PointerEvent) => {
					drawnInteraction.handleDrawnPointerMove(me);
				};
				const onUp = () => {
					drawnInteraction.handleDrawnPointerUp();
					window.removeEventListener("pointermove", onMove);
					window.removeEventListener("pointerup", onUp);
					pruneGesture(onUp);
				};
				window.addEventListener("pointermove", onMove);
				window.addEventListener("pointerup", onUp);
				activeGestures.push({ move: onMove, up: onUp });
				return;
			}

			// Vertex editing takes priority in select mode
			if (activeSectionTool === "select") {
				const { layerLocked } = useAdminCanvasStore.getState();
				const sectionEditState = useSectionEditStore.getState();

				// Section vertex editing takes priority when actively editing a section
				// (e.g., fill section vertices that sit under walls)
				if (sectionEditState.editingSectionId) {
					const consumed = vertexEditing.handlePointerDown(e.clientX, e.clientY, e.shiftKey);
					if (consumed) {
						e.stopPropagation();

						const onMove = (me: PointerEvent) => {
							vertexEditing.handlePointerMove(me.clientX, me.clientY);
						};
						const onUp = () => {
							vertexEditing.handlePointerUp();
							window.removeEventListener("pointermove", onMove);
							window.removeEventListener("pointerup", onUp);
							pruneGesture(onUp);
						};

						window.addEventListener("pointermove", onMove);
						window.addEventListener("pointerup", onUp);
						activeGestures.push({ move: onMove, up: onUp });
						return;
					}

					// In section vertex edit mode, start marquee if no vertex was hit
					if (!spacePressedRef.current) {
						startMarquee(e);
						return;
					}
				}

				// Foundation vertex editing takes priority when in foundation edit mode
				if (!layerLocked.walls) {
					const foundationConsumed = foundationVertexEditing.handlePointerDown(
						e.clientX,
						e.clientY,
						e.shiftKey,
					);
					if (foundationConsumed) {
						e.stopPropagation();

						const onMove = (me: PointerEvent) => {
							foundationVertexEditing.handlePointerMove(me.clientX, me.clientY);
						};
						const onUp = () => {
							foundationVertexEditing.handlePointerUp();
							window.removeEventListener("pointermove", onMove);
							window.removeEventListener("pointerup", onUp);
							pruneGesture(onUp);
						};

						window.addEventListener("pointermove", onMove);
						window.addEventListener("pointerup", onUp);
						activeGestures.push({ move: onMove, up: onUp });
						return;
					}

					// In foundation edit mode, start marquee if no vertex was hit
					// (skip if space is held — that's pan mode)
					if (foundationEditMode && !spacePressedRef.current) {
						startMarquee(e);
						return;
					}
				}

				// Then try section vertex editing (for non-active-edit cases like selection)
				if (!layerLocked.areas) {
					const consumed = vertexEditing.handlePointerDown(e.clientX, e.clientY, e.shiftKey);
					if (consumed) {
						e.stopPropagation();

						// Wire window-level move/up for smooth vertex drag
						const onMove = (me: PointerEvent) => {
							vertexEditing.handlePointerMove(me.clientX, me.clientY);
						};
						const onUp = () => {
							vertexEditing.handlePointerUp();
							window.removeEventListener("pointermove", onMove);
							window.removeEventListener("pointerup", onUp);
							pruneGesture(onUp);
						};

						window.addEventListener("pointermove", onMove);
						window.addEventListener("pointerup", onUp);
						activeGestures.push({ move: onMove, up: onUp });
						return;
					}

					// Start marquee if in vertex edit mode and no vertex was hit
					// (skip if space is held — that's pan mode)
					if (editingSectionId && !spacePressedRef.current) {
						startMarquee(e);
						return;
					}
				}

				// Door selection in select mode
				if (doorInteraction) {
					const doorConsumed = doorInteraction.handleDoorPointerDown(e);
					if (doorConsumed) {
						e.stopPropagation();

						// Wire window-level move/up for door drag
						const onMove = (me: PointerEvent) => {
							doorInteraction.handleDoorPointerMove(me);
						};
						const onUp = () => {
							doorInteraction.handleDoorPointerUp();
							window.removeEventListener("pointermove", onMove);
							window.removeEventListener("pointerup", onUp);
							pruneGesture(onUp);
						};

						window.addEventListener("pointermove", onMove);
						window.addEventListener("pointerup", onUp);
						activeGestures.push({ move: onMove, up: onUp });
						return;
					}
				}

				// Window selection in select mode (mirrors door select-drag)
				if (windowInteraction) {
					const windowConsumed = windowInteraction.handleWindowPointerDown(e);
					if (windowConsumed) {
						e.stopPropagation();

						const onMove = (me: PointerEvent) => {
							windowInteraction.handleWindowPointerMove(me);
						};
						const onUp = () => {
							windowInteraction.handleWindowPointerUp();
							window.removeEventListener("pointermove", onMove);
							window.removeEventListener("pointerup", onUp);
							pruneGesture(onUp);
						};

						window.addEventListener("pointermove", onMove);
						window.addEventListener("pointerup", onUp);
						activeGestures.push({ move: onMove, up: onUp });
						return;
					}
				}

				// General admin mode: marquee on empty space (Figma-style).
				// Use PixiJS hit test to decide synchronously: if the click
				// lands on an interactive entity, let PixiJS handle drag/select.
				// If it lands on empty space, start marquee immediately.
				// Skip if space is held — that's pan mode.
				if (!editingSectionId && !foundationEditMode && !spacePressedRef.current) {
					const app = appRef.current;
					if (app) {
						const canvas = app.canvas as HTMLCanvasElement;
						const rect = canvas.getBoundingClientRect();
						const localX = e.clientX - rect.left;
						const localY = e.clientY - rect.top;
						const hit = app.renderer.events.rootBoundary.hitTest(localX, localY);

						// Stage itself counts as empty space (it has eventMode="static"
						// for background deselect, but isn't a real entity)
						if (hit && hit !== app.stage) {
							// Entity was clicked — let PixiJS handle it (drag/select)
							return;
						}
					}

					// Empty space — start marquee
					startMarquee(e);
					return;
				}
			}

			// Door tool click
			if (activeSectionTool === "door" && doorInteraction) {
				const consumed = doorInteraction.handleDoorPointerDown(e);
				if (consumed) {
					e.stopPropagation();
					return;
				}
			}

			// Window tool press-drag-release
			if (activeSectionTool === "window" && windowInteraction) {
				const consumed = windowInteraction.handleWindowPointerDown(e);
				if (consumed) {
					e.stopPropagation();
					const onMove = (me: PointerEvent) => {
						windowInteraction.handleWindowPointerMove(me);
					};
					const onUp = () => {
						windowInteraction.handleWindowPointerUp();
						window.removeEventListener("pointermove", onMove);
						window.removeEventListener("pointerup", onUp);
						pruneGesture(onUp);
					};
					window.addEventListener("pointermove", onMove);
					window.addEventListener("pointerup", onUp);
					activeGestures.push({ move: onMove, up: onUp });
					return;
				}
			}

			// Pen tool click
			if (activeSectionTool === "pen") {
				const { layerLocked } = useAdminCanvasStore.getState();
				if (foundationEditMode) {
					if (!layerLocked.walls) {
						foundationVertexEditing.handlePenClick(e.clientX, e.clientY, e.shiftKey);
					}
				} else {
					if (!layerLocked.areas) {
						penTool.handlePenClick(e.clientX, e.clientY, e.shiftKey);
					}
				}
				e.stopPropagation();
				return;
			}

			// Fill tool click
			if (activeSectionTool === "fill") {
				const { layerLocked } = useAdminCanvasStore.getState();
				if (!layerLocked.areas) {
					fillTool.handleFillClick(e.clientX, e.clientY);
				}
				e.stopPropagation();
				return;
			}
		};

		// Track cursor for drawing preview (pen tool), foundation pending path,
		// placement preview (icon/object/space template hover footprint), and
		// door tool wall hover footprint.
		const onPointerMove = (e: PointerEvent) => {
			const worldPos = getWorldPosition(e.clientX, e.clientY);

			// Cursor-anchored paste reads the latest world position. Update
			// every move regardless of tool — this is just a tracker.
			setLatestCursorWorldPos(worldPos);

			// While an entity drag is in flight the window-level drag handler owns
			// the pointer; none of the tool previews below can be relevant, so
			// don't spend the frame on them.
			if (isDragInProgress()) return;

			// ── Pen tool flows (drawing preview + foundation pending path) ──
			if (activeSectionTool === "pen") {
				cursorPosRef.current = worldPos;

				// Section drawing preview (existing behavior)
				if (isDrawingSection) {
					if (!drawingRafRef.current) {
						drawingRafRef.current = requestAnimationFrame(() => {
							drawingRafRef.current = 0;
							const layers = layersRef.current;
							if (!layers?.overlay) return;
							setDrawingPreviewState(
								drawingPoints,
								cursorPosRef.current,
								isDrawingSection,
								shiftPressedRef.current,
							);
							renderDrawingPreview(layers.overlay);
						});
					}
				}

				// Foundation pen tool: pending path preview (dashed red line)
				if (foundationEditMode && foundationActiveVertexId) {
					if (!pendingPathRafRef.current) {
						pendingPathRafRef.current = requestAnimationFrame(() => {
							pendingPathRafRef.current = 0;
							const layers = layersRef.current;
							if (!layers?.pendingPath) return;
							const store = useFoundationEditStore.getState();
							const activeVertex = getDraft().foundation?.vertices.find(
								(v) => v.id === store.vertexSelection.activeId,
							);
							if (activeVertex && cursorPosRef.current) {
								setPendingPathState(activeVertex, cursorPosRef.current, shiftPressedRef.current);
								renderPendingPath(layers.pendingPath);
							} else {
								setPendingPathState(null, null, false);
								renderPendingPath(layers.pendingPath);
							}
						});
					}
				}
			}

			// ── Placement preview: guide-snapped outline when a template is pending ──
			{
				const layers = layersRef.current;
				const pending = useAdminCanvasStore.getState().pendingTemplate;
				if (pending && worldPos && layers?.placementPreview) {
					if (!placementPreviewRafRef.current) {
						placementPreviewRafRef.current = requestAnimationFrame(() => {
							placementPreviewRafRef.current = 0;
							const lyrs = layersRef.current;
							if (!lyrs?.placementPreview) return;
							const place = snapPlacement(
								worldPos,
								pending.width,
								pending.height,
								layersRef.current?.placementPreview.parent?.scale.x ?? 1,
							);
							setPlacementPreviewState({
								centerX: place.x,
								centerY: place.y,
								width: pending.width,
								height: pending.height,
								templateId: pending.templateId,
								svgData: pending.svgData,
							});
							renderPlacementPreview(lyrs.placementPreview);
						});
					}
				} else if (!pending && layers?.placementPreview) {
					// No pending template — clear any lingering preview
					setPlacementPreviewState(null);
					renderPlacementPreview(layers.placementPreview);
				}
			}

			// ── Door preview: pill footprint when door tool is over a valid wall ──
			{
				const layers = layersRef.current;
				if (activeSectionTool === "door" && worldPos && layers?.doorPreview && doorInteraction) {
					if (!doorPreviewRafRef.current) {
						const previewWorldPos = worldPos;
						doorPreviewRafRef.current = requestAnimationFrame(() => {
							doorPreviewRafRef.current = 0;
							const lyrs = layersRef.current;
							if (!lyrs?.doorPreview) return;
							const previewState = doorInteraction.computeDoorHoverPreview(previewWorldPos);
							setDoorPreviewState(previewState);
							renderDoorPreview(lyrs.doorPreview);
						});
					}
				} else if (activeSectionTool !== "door" && layers?.doorPreview) {
					// Tool is no longer "door" — clear any lingering preview
					setDoorPreviewState(null);
					renderDoorPreview(layers.doorPreview);
				}
			}

			// ── Label preview: "label slot" footprint that follows the cursor
			//    while the Label tool is active, so the user can see where a click
			//    will drop a label. ──
			{
				const layers = layersRef.current;
				if (activeSectionTool === "label" && worldPos && layers?.labelPreview) {
					if (!labelPreviewRafRef.current) {
						const previewWorldPos = worldPos;
						labelPreviewRafRef.current = requestAnimationFrame(() => {
							labelPreviewRafRef.current = 0;
							const lyrs = layersRef.current;
							if (!lyrs?.labelPreview) return;
							setLabelPreviewState({ x: previewWorldPos.x, y: previewWorldPos.y });
							renderLabelPreview(lyrs.labelPreview);
						});
					}
				} else if (activeSectionTool !== "label" && layers?.labelPreview) {
					// Tool is no longer "label" — clear any lingering preview
					setLabelPreviewState(null);
					renderLabelPreview(layers.labelPreview);
				}
			}

			// ── Window preview (hover): anchor dot + wall strip while the
			//    window tool is active and the user isn't currently drag-placing ──
			{
				const layers = layersRef.current;
				if (
					activeSectionTool === "window" &&
					worldPos &&
					layers?.windowPreview &&
					windowInteraction &&
					!windowInteraction.isDragging()
				) {
					if (!windowPreviewRafRef.current) {
						const previewWorldPos = worldPos;
						windowPreviewRafRef.current = requestAnimationFrame(() => {
							windowPreviewRafRef.current = 0;
							const lyrs = layersRef.current;
							if (!lyrs?.windowPreview) return;
							const previewState = windowInteraction.computeWindowHoverPreview(previewWorldPos);
							setWindowPreviewState(previewState);
							renderWindowPreview(lyrs.windowPreview);
						});
					}
				} else if (activeSectionTool !== "window" && layers?.windowPreview) {
					// Tool is no longer "window" — clear any lingering hover preview
					setWindowPreviewState(null);
					renderWindowPreview(layers.windowPreview);
				}
			}
		};

		// Clear previews when pointer leaves the canvas
		const onPointerLeave = () => {
			const layers = layersRef.current;
			if (layers?.placementPreview) {
				if (useAdminCanvasStore.getState().pendingTemplate) clearPlacementGuides();
				setPlacementPreviewState(null);
				renderPlacementPreview(layers.placementPreview);
			}
			if (layers?.doorPreview) {
				setDoorPreviewState(null);
				renderDoorPreview(layers.doorPreview);
			}
			if (layers?.labelPreview) {
				setLabelPreviewState(null);
				renderLabelPreview(layers.labelPreview);
			}
			// Only clear the window preview when no drag is in progress —
			// during a drag the window-interaction owns the preview layer.
			if (layers?.windowPreview && !windowInteraction?.isDragging()) {
				setWindowPreviewState(null);
				renderWindowPreview(layers.windowPreview);
			}
		};

		// Clear placement preview when the user deselects the pending template
		// (e.g. clicking the icon button again to toggle it off)
		const unsubscribePendingTemplate = useAdminCanvasStore.subscribe((state, prev) => {
			if (!state.pendingTemplate) {
				if (prev.pendingTemplate) clearPlacementGuides();
				const layers = layersRef.current;
				if (!layers?.placementPreview) return;
				setPlacementPreviewState(null);
				renderPlacementPreview(layers.placementPreview);
			}
		});

		// Pen tool keyboard handler + shift/space tracking for pending path & pan mode
		const onKeyDown = (e: KeyboardEvent) => {
			// Typing in a panel input (wall color hex, label editor, …) must not
			// flip the canvas into space-pan. Keyup stays unguarded so the held
			// state can never stick when focus moves mid-press.
			if (isTextInputTarget(e.target)) return;
			if (activeSectionTool === "pen" && isDrawingSection) {
				penTool.handlePenKeyDown(e);
			}
			if (e.key === "Shift") {
				shiftPressedRef.current = true;
				// Re-render pending path with constrained angle
				schedulePendingPathRender();
			}
			if (e.key === " " || e.code === "Space") {
				spacePressedRef.current = true;
				useAdminCanvasStore.getState().startSpacePan();
			}
		};

		const onKeyUp = (e: KeyboardEvent) => {
			if (e.key === "Shift") {
				shiftPressedRef.current = false;
				// Re-render pending path without constrained angle
				schedulePendingPathRender();
			}
			if (e.key === " " || e.code === "Space") {
				spacePressedRef.current = false;
				useAdminCanvasStore.getState().endSpacePan();
			}
		};

		// Alt-Tab / focus loss while holding space or shift would otherwise
		// leave the held flags (and the space-pan tool swap) stuck until the
		// next physical key press.
		const onWindowBlur = () => {
			shiftPressedRef.current = false;
			if (spacePressedRef.current) {
				spacePressedRef.current = false;
				useAdminCanvasStore.getState().endSpacePan();
			}
		};

		// Helper to schedule a pending path re-render on shift change
		const schedulePendingPathRender = () => {
			if (!foundationEditMode || !foundationActiveVertexId) return;
			if (!pendingPathRafRef.current) {
				pendingPathRafRef.current = requestAnimationFrame(() => {
					pendingPathRafRef.current = 0;
					const layers = layersRef.current;
					if (!layers?.pendingPath) return;
					const store = useFoundationEditStore.getState();
					const activeVertex = getDraft().foundation?.vertices.find(
						(v) => v.id === store.vertexSelection.activeId,
					);
					if (activeVertex && cursorPosRef.current) {
						setPendingPathState(activeVertex, cursorPosRef.current, shiftPressedRef.current);
						renderPendingPath(layers.pendingPath);
					}
				});
			}
		};

		// ── Right-click context menu for edge type toggling ──────────
		const onContextMenu = (e: MouseEvent) => {
			// Only intercept in foundation edit mode
			if (!foundationEditMode) return;
			e.preventDefault();

			const worldPos = getWorldPosition(e.clientX, e.clientY);
			if (!worldPos) return;

			const foundation = getDraft().foundation;
			if (!foundation) return;

			const edgeId = hitTestEdge(worldPos, foundation);
			if (edgeId && onEdgeRightClick) {
				onEdgeRightClick(edgeId, e.clientX, e.clientY);
			}
		};

		el.addEventListener("dblclick", onDblClick);
		el.addEventListener("pointerdown", onPointerDown, { capture: true });
		el.addEventListener("pointermove", onPointerMove);
		el.addEventListener("pointerleave", onPointerLeave);
		el.addEventListener("contextmenu", onContextMenu);
		window.addEventListener("keydown", onKeyDown);
		window.addEventListener("keyup", onKeyUp);
		window.addEventListener("blur", onWindowBlur);

		return () => {
			// Deliberately NOT unhooking activeGestures here — this cleanup runs
			// on every dep-driven re-run (renderer data changes on the same
			// render the pointerdown caused), which used to kill a drag one
			// frame after it started. In-flight gestures are unhooked by their
			// own pointerup or by the [isEditMode] teardown effect below.
			el.removeEventListener("dblclick", onDblClick);
			el.removeEventListener("pointerdown", onPointerDown, {
				capture: true,
			});
			el.removeEventListener("pointermove", onPointerMove);
			el.removeEventListener("pointerleave", onPointerLeave);
			el.removeEventListener("contextmenu", onContextMenu);
			window.removeEventListener("keydown", onKeyDown);
			window.removeEventListener("keyup", onKeyUp);
			window.removeEventListener("blur", onWindowBlur);
			unsubscribePendingTemplate();
			if (drawingRafRef.current) {
				cancelAnimationFrame(drawingRafRef.current);
				drawingRafRef.current = 0;
			}
			if (pendingPathRafRef.current) {
				cancelAnimationFrame(pendingPathRafRef.current);
				pendingPathRafRef.current = 0;
			}
			if (placementPreviewRafRef.current) {
				cancelAnimationFrame(placementPreviewRafRef.current);
				placementPreviewRafRef.current = 0;
			}
			if (doorPreviewRafRef.current) {
				cancelAnimationFrame(doorPreviewRafRef.current);
				doorPreviewRafRef.current = 0;
			}
			if (windowPreviewRafRef.current) {
				cancelAnimationFrame(windowPreviewRafRef.current);
				windowPreviewRafRef.current = 0;
			}
			if (labelPreviewRafRef.current) {
				cancelAnimationFrame(labelPreviewRafRef.current);
				labelPreviewRafRef.current = 0;
			}
			// Clear door + window + label previews on tool change / unmount so they don't linger
			const layers = layersRef.current;
			if (layers?.doorPreview) {
				setDoorPreviewState(null);
				renderDoorPreview(layers.doorPreview);
			}
			if (layers?.windowPreview) {
				setWindowPreviewState(null);
				renderWindowPreview(layers.windowPreview);
			}
			if (layers?.labelPreview) {
				setLabelPreviewState(null);
				renderLabelPreview(layers.labelPreview);
			}
		};
	}, [
		isEditMode,
		activeSectionTool,
		isDrawingSection,
		drawingPoints,
		editingSectionId,
		foundationEditMode,
		foundationActiveVertexId,
		foundationVertexEditing.handleDoubleClick,
		foundationVertexEditing.handlePenClick,
		foundationVertexEditing.handlePointerDown,
		foundationVertexEditing.handlePointerMove,
		foundationVertexEditing.handlePointerUp,
		vertexEditing.handleDoubleClick,
		vertexEditing.handlePointerDown,
		vertexEditing.handlePointerMove,
		vertexEditing.handlePointerUp,
		penTool.handlePenClick,
		penTool.handlePenKeyDown,
		fillTool.handleFillClick,
		getWorldPosition,
		startMarquee,
		onRequestLabelEditor,
		onRequestSpaceLabelEditor,
		onRequestIconLabelEditor,
		doorInteraction?.handleDoorPointerDown,
		doorInteraction?.handleDoorPointerMove,
		doorInteraction?.handleDoorPointerUp,
		doorInteraction?.computeDoorHoverPreview,
		windowInteraction?.handleWindowPointerDown,
		windowInteraction?.handleWindowPointerMove,
		windowInteraction?.handleWindowPointerUp,
		windowInteraction?.computeWindowHoverPreview,
		windowInteraction?.isDragging,
		drawnInteraction?.handleDrawnPointerDown,
		drawnInteraction?.handleDrawnPointerMove,
		drawnInteraction?.handleDrawnPointerUp,
		drawnInteraction?.hitTestDrawn,
	]);
}
