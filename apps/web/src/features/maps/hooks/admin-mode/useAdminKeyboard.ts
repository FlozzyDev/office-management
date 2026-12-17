/**
 * useAdminKeyboard - Unified keyboard handler for ALL editing contexts.
 *
 * ONE window.addEventListener("keydown") routes shortcuts based on
 * the current editing context (foundation / section-vertex / section-selected / door / window / general).
 */

import { placeOnWall, resolveDoorLength, snapToNearestWall } from "@app/map-core";
import { getFloorMetrics } from "../../components/canvas/pixi/floor-metrics";
import { useEffect } from "react";
import { redoDraft, undoDraft } from "../../lib/draft-history";
import { type EditingContext, getEditingContext } from "../../lib/editing-context";
import { useAdminCanvasStore } from "../../store/admin-canvas-store";
import { useDoorEditStore } from "../../store/door-edit-store";
import { useEditorUIStore } from "../../store/editor-ui-store";
import { useFoundationEditStore } from "../../store/foundation-edit-store";
import { useDrawnEditStore } from "../../store/drawn-edit-store";
import { toggleFlip } from "../../lib/draft-structure";
import { useFillerUIStore } from "../../store/filler-ui-store";
import { useSectionEditStore } from "../../store/section-edit-store";
import { useSelectionStore } from "../../store/selection-store";
import { useWindowEditStore } from "../../store/window-edit-store";
import type { AlignDirection } from "../../utils";
import { applyTabContext } from "../useEditorTabEffects";
import { patchPositions } from "../../lib/map-draft";
import { editDraft, getDraft, useMapDraftStore } from "../../store/map-draft-store";

// ── Types ─────────────────────────────────────────────────────────────────

interface UseAdminKeyboardParams {
	isEditMode: boolean;

	// Selection state (general context)
	selectedItemIds: string[];
	selectedItemType: "space" | "icon" | "object" | "filler" | "label" | null;
	setSelectedItemIds: React.Dispatch<React.SetStateAction<string[]>>;
	setSelectedItemType: React.Dispatch<
		React.SetStateAction<"space" | "icon" | "object" | "filler" | "label" | null>
	>;
	selectedVisualId: string | null;
	setSelectedVisualId: (id: string | null) => void;

	// General context: alignment/distribute/nudge
	handleAlign: (direction: AlignDirection) => void;
	handleDistribute: (axis: "horizontal" | "vertical") => void;
	handleNudge: (direction: "up" | "down" | "left" | "right", distance?: number) => void;

	// General context: delete
	handleDeleteIcon: (iconId: string) => void;
	handleDeleteObject: (objectId: string) => void;
	handleDeleteLabel: (labelId: string) => void;
	handleDeleteSpace: (spaceId: string) => void;
	/** Batch delete used when >1 entity of the same type is selected. */
	handleDeleteBatch: (
		type: "space" | "icon" | "object" | "filler" | "label",
		ids: string[],
	) => void;

	// General context: rotate (R key)
	icons: Array<{ id: string }>;
	objects: Array<{ id: string; rotation?: number }>;
	spaces: Array<{
		_id: string;
		position?: { rotation?: number };
	}>;

	// Section vertex context: requestRender
	requestRender: () => void;

	// Copy/Paste callbacks (general context)
	handleCopy: () => void;
	handlePaste: () => void;

	/** Enter-to-edit: open the inline label editor for a label target.
	 * Returns false when the target can't be resolved (multi-line label,
	 * missing entity) so Enter degrades to a no-op. */
	openLabelEditor?: (target: { parentKind: "space" | "icon" | "free"; id: string }) => boolean;
}

// ── Double-tap ESC detection ───────────────────────────────────────────────
/** Timestamp of the last ESC press (module-level for double-tap detection) */
let lastEscapeTime = 0;
/** Max interval (ms) between two ESC presses to count as a double-tap */
const DOUBLE_TAP_THRESHOLD = 400;

// ── Helper: skip if focus is in text input ────────────────────────────────

function isTextInput(target: EventTarget | null): boolean {
	if (!target) return false;
	if (target instanceof HTMLInputElement) return true;
	if (target instanceof HTMLTextAreaElement) return true;
	if (target instanceof HTMLSelectElement) return true;
	if (target instanceof HTMLElement && target.isContentEditable) return true;
	return false;
}

// ── Hook ──────────────────────────────────────────────────────────────────

export function useAdminKeyboard({
	isEditMode,
	selectedItemIds,
	selectedItemType,
	setSelectedItemIds,
	setSelectedItemType,
	selectedVisualId,
	setSelectedVisualId,
	handleAlign,
	handleDistribute,
	handleNudge,
	handleDeleteIcon,
	handleDeleteObject,
	handleDeleteLabel,
	handleDeleteSpace,
	handleDeleteBatch,
	icons,
	objects,
	spaces,
	requestRender,
	handleCopy,
	handlePaste,
	openLabelEditor,
}: UseAdminKeyboardParams) {
	// biome-ignore lint/correctness/useExhaustiveDependencies: store.getState() is stable, refs read at call time
	useEffect(() => {
		if (!isEditMode) return;

		const handleKeyDown = (e: KeyboardEvent) => {
			if (isTextInput(e.target)) return;

			const context = getEditingContext();

			// ════════════════════════════════════════════════════════════
			// UNIVERSAL: Ctrl+Z / Ctrl+Shift+Z — Undo / Redo
			// ════════════════════════════════════════════════════════════
			if ((e.ctrlKey || e.metaKey) && e.code === "KeyZ") {
				e.preventDefault();
				if (e.shiftKey) redoDraft();
				else undoDraft();
				return;
			}

			// ════════════════════════════════════════════════════════════
			// UNIVERSAL: Ctrl+A — Select all (context-dependent)
			// ════════════════════════════════════════════════════════════
			if ((e.ctrlKey || e.metaKey) && e.code === "KeyA") {
				e.preventDefault();
				handleSelectAll(context);
				return;
			}

			// ════════════════════════════════════════════════════════════
			// Ctrl+C — Copy (general context)
			// ════════════════════════════════════════════════════════════
			if ((e.ctrlKey || e.metaKey) && e.code === "KeyC" && !e.shiftKey) {
				if (context === "general") {
					e.preventDefault();
					handleCopy();
				}
				return;
			}

			// ════════════════════════════════════════════════════════════
			// Ctrl+V — Paste (general context)
			// ════════════════════════════════════════════════════════════
			if ((e.ctrlKey || e.metaKey) && e.code === "KeyV" && !e.shiftKey) {
				if (context === "general") {
					e.preventDefault();
					handlePaste();
				}
				return;
			}

			// ════════════════════════════════════════════════════════════
			// UNIVERSAL: Delete / Backspace
			// ════════════════════════════════════════════════════════════
			if (e.code === "Delete" || e.code === "Backspace") {
				handleDelete(context, e);
				return;
			}

			// ════════════════════════════════════════════════════════════
			// UNIVERSAL: Escape
			// ════════════════════════════════════════════════════════════
			if (e.code === "Escape") {
				handleEscape(context, e);
				return;
			}

			// ════════════════════════════════════════════════════════════
			// Enter: edit the selected label inline (unified label UX).
			// - entityLabel drill-in (space/icon) → open the inline editor
			// - single freestanding label → open its editor
			// - single space/icon → drill into its label AND open the editor
			// Gated to the general context, no modifiers, no key-repeat.
			// isTextInput was already checked above, so a focused editor never
			// re-triggers.
			// ════════════════════════════════════════════════════════════
			if (
				e.code === "Enter" &&
				!e.repeat &&
				!e.shiftKey &&
				!e.ctrlKey &&
				!e.metaKey &&
				!e.altKey &&
				context === "general" &&
				openLabelEditor
			) {
				const sel = useSelectionStore.getState().selection;
				let handled = false;
				if (sel.type === "entityLabel") {
					handled = openLabelEditor({ parentKind: sel.parentKind, id: sel.id });
				} else if (sel.type === "entities" && sel.ids.length === 1) {
					if (sel.itemType === "label") {
						handled = openLabelEditor({ parentKind: "free", id: sel.ids[0] });
					} else if (sel.itemType === "space" || sel.itemType === "icon") {
						// Drill + edit in one step. Drill even when the editor can't
						// open (multi-line desk labels) so Enter still surfaces the
						// label panel.
						useSelectionStore.getState().selectEntityLabel(sel.itemType, sel.ids[0]);
						openLabelEditor({ parentKind: sel.itemType, id: sel.ids[0] });
						handled = true;
					}
				}
				if (handled) {
					e.preventDefault();
					return;
				}
			}

			// ════════════════════════════════════════════════════════════
			// L key: Drill into the selected entity's label (space → opens
			// LabelDetailsPanel; icon → arms the name label). Requires a single
			// space/icon selection. Mirrors clicking the pencil icon next to
			// the Label field in SpaceEditPanel.
			// ════════════════════════════════════════════════════════════
			if (e.code === "KeyL" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
				const sel = useSelectionStore.getState().selection;
				if (
					sel.type === "entities" &&
					(sel.itemType === "space" || sel.itemType === "icon") &&
					sel.ids.length === 1
				) {
					e.preventDefault();
					useSelectionStore.getState().selectEntityLabel(sel.itemType, sel.ids[0]);
					return;
				}
			}

			// ════════════════════════════════════════════════════════════
			// D / W keys: Door / Window tools — only when active L1 is Walls.
			// Switches to the Doors/Windows L2 sub-tab; useEditorTabEffects
			// then enters the right edit mode and sets the tool. In any other
			// L1 context, these letters are tab-navigation hotkeys handled by
			// MapPage (Design L1, Spaces → Desks L2, Walls L1, etc.).
			// ════════════════════════════════════════════════════════════
			if (e.code === "KeyD" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
				if (useEditorUIStore.getState().activeL1 !== "walls") return;
				e.preventDefault();
				useEditorUIStore.getState().setActive("walls", "doors");
				useAdminCanvasStore.getState().setActiveTool("door");
				return;
			}
			if (e.code === "KeyW" && !e.shiftKey && !e.ctrlKey && !e.metaKey) {
				if (useEditorUIStore.getState().activeL1 !== "walls") return;
				e.preventDefault();
				useEditorUIStore.getState().setActive("walls", "windows");
				useAdminCanvasStore.getState().setActiveTool("window");
				return;
			}

			// ════════════════════════════════════════════════════════════
			// ALIGNMENT shortcuts (Shift + W/A/S/D/Q/E, context-dependent)
			// ════════════════════════════════════════════════════════════
			if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
				const handled = handleAlignment(context, e);
				if (handled) return;
			}

			// ════════════════════════════════════════════════════════════
			// DISTRIBUTION shortcuts (Shift + H/V, general context only)
			// ════════════════════════════════════════════════════════════
			if (e.shiftKey && !e.ctrlKey && !e.metaKey) {
				if (context === "general" && selectedItemIds.length >= 3) {
					const key = e.key.toLowerCase();
					if (key === "h") {
						handleDistribute("horizontal");
						e.preventDefault();
						return;
					}
					if (key === "v") {
						handleDistribute("vertical");
						e.preventDefault();
						return;
					}
				}
			}

			// ════════════════════════════════════════════════════════════
			// Arrow keys: Nudge (context-dependent)
			// ════════════════════════════════════════════════════════════
			if (["ArrowUp", "ArrowDown", "ArrowLeft", "ArrowRight"].includes(e.code)) {
				const handled = handleArrowNudge(context, e);
				if (handled) return;
			}

			// ════════════════════════════════════════════════════════════
			// R key: Rotate selected item (general context only)
			// ════════════════════════════════════════════════════════════
			if (
				(e.key === "r" || e.key === "R") &&
				!e.shiftKey &&
				!e.ctrlKey &&
				!e.metaKey &&
				!e.altKey
			) {
				if (context === "general") {
					handleRotate(e);
				} else if (context === "drawn") {
					const sel = useSelectionStore.getState().selection;
					if (sel.type === "drawn" && sel.kind === "rect") {
						const rect = getDraft().rects.find((r) => r.id === sel.id);
						if (rect) {
							e.preventDefault();
							useDrawnEditStore
								.getState()
								.updateRect(sel.id, { rotation: ((rect.rotation ?? 0) + 90) % 360 });
						}
					}
				}
				return;
			}

			// M key: mirror the selected desks or objects left to right
			if (e.code === "KeyM" && !e.shiftKey && !e.ctrlKey && !e.metaKey && !e.altKey) {
				if (context !== "general") return;
				const ids =
					selectedItemType === "space" || selectedItemType === "object"
						? selectedItemIds
						: selectedVisualId && objects.some((o) => o.id === selectedVisualId)
							? [selectedVisualId]
							: [];
				if (ids.length === 0) return;
				e.preventDefault();
				editDraft((draft) => toggleFlip(draft, ids));
			}
		};

		// ── Select All handler per context ──────────────────────────────

		function handleSelectAll(context: EditingContext) {
			switch (context) {
				case "foundation": {
					useFoundationEditStore.getState().selectAllVertices();
					break;
				}
				case "section-vertex": {
					const state = useSectionEditStore.getState();
					const section = getDraft().sections.get(state.editingSectionId ?? "");
					if (section) {
						const allVertexIds = new Set<string>();
						for (const ring of section.rings) {
							for (const vertex of ring) {
								allVertexIds.add(vertex.id);
							}
						}
						useSectionEditStore.setState({
							vertexSelection: {
								selectedIds: allVertexIds,
								activeId: null,
								activeRingIndex: 0,
							},
						});
						requestRender();
					}
					break;
				}
				case "general": {
					// Select all spaces (most common use case)
					if (spaces.length > 0) {
						setSelectedItemIds(spaces.map((s) => s._id));
						setSelectedItemType("space");
						setSelectedVisualId(null);
					}
					break;
				}
				default:
					break;
			}
		}

		// ── Delete handler per context ──────────────────────────────────

		function handleDelete(context: EditingContext, e: KeyboardEvent) {
			switch (context) {
				case "foundation": {
					const state = useFoundationEditStore.getState();
					if (state.vertexSelection.selectedIds.size > 0) {
						e.preventDefault();
						state.deleteSelectedVertices();
					} else if (state.selectedEdgeIds.size > 0) {
						e.preventDefault();
						state.deleteSelectedEdges();
					}
					break;
				}
				case "section-vertex": {
					const state = useSectionEditStore.getState();
					if (state.editingSectionId && state.vertexSelection.selectedIds.size > 0) {
						e.preventDefault();
						const vertexIds = [...state.vertexSelection.selectedIds];
						useMapDraftStore.getState().gesture(() => {
							for (const vertexId of vertexIds) {
								useSectionEditStore.getState().deleteSectionVertex(vertexId);
							}
						});
						requestRender();
					}
					break;
				}
				case "section-selected": {
					const sel = useSelectionStore.getState().selection;
					const sectionId = sel.type === "section" ? sel.sectionId : null;
					if (sectionId) {
						e.preventDefault();
						useSectionEditStore.getState().deleteSection(sectionId);
						useSelectionStore.getState().clearSelection();
						requestRender();
					}
					break;
				}
				case "drawn": {
					const sel = useSelectionStore.getState().selection;
					if (sel.type === "drawn") {
						e.preventDefault();
						useDrawnEditStore.getState().remove(sel.kind, sel.id);
					}
					break;
				}
				case "door": {
					const sel = useSelectionStore.getState().selection;
					const doorId = sel.type === "door" ? sel.doorId : null;
					if (doorId) {
						e.preventDefault();
						useDoorEditStore.getState().removeDoor(doorId);
						useSelectionStore.getState().clearSelection();
					}
					break;
				}
				case "window": {
					const sel = useSelectionStore.getState().selection;
					const windowId = sel.type === "window" ? sel.windowId : null;
					if (windowId) {
						e.preventDefault();
						useWindowEditStore.getState().removeWindow(windowId);
						useSelectionStore.getState().clearSelection();
					}
					break;
				}
				case "general": {
					// Wall-filler delete: routes through filler-ui-store so the
					// FillerEditPanel can show its confirm modal — matches the
					// click-the-Delete-button UX exactly. Multi-select fillers
					// aren't a thing today (single selection only).
					{
						const sel = useSelectionStore.getState().selection;
						if (sel.type === "entities" && sel.itemType === "filler" && sel.ids.length === 1) {
							e.preventDefault();
							useFillerUIStore.getState().requestDeleteFiller(sel.ids[0]);
							break;
						}
					}

					// Multi-select: route to the batch flow so the user gets a single
					// "Delete N <Type>" confirm covering everything they selected.
					if (selectedItemType && selectedItemIds.length > 1) {
						e.preventDefault();
						handleDeleteBatch(selectedItemType, selectedItemIds);
						break;
					}
					if (selectedItemType === "label" && selectedVisualId) {
						handleDeleteLabel(selectedVisualId);
					} else if (selectedVisualId) {
						const icon = icons.find((i) => i.id === selectedVisualId);
						const obj = objects.find((o) => o.id === selectedVisualId);
						if (icon) {
							handleDeleteIcon(selectedVisualId);
						} else if (obj) {
							handleDeleteObject(selectedVisualId);
						}
					} else if (selectedItemType === "space" && selectedItemIds.length === 1) {
						handleDeleteSpace(selectedItemIds[0]);
					}
					break;
				}
			}
		}

		// ── Escape handler ─────────────────────────────────────────────
		// Single ESC: deselect / cancel current action (context-aware)
		// Double-tap ESC: exit ALL edit modes (nuclear)

		function handleEscape(context: EditingContext, e: KeyboardEvent) {
			e.preventDefault();

			// ── Pending template (icon/object/space placement) takes priority ──
			// If the user has an icon/object/space queued for placement, ESC just
			// cancels the placement and exits — no other ESC actions fire.
			// Intentionally does not touch lastEscapeTime so a subsequent ESC
			// behaves as a normal single press, not a double-tap nuclear exit.
			{
				const canvasState = useAdminCanvasStore.getState();
				if (canvasState.pendingTemplate) {
					canvasState.setPendingTemplate(null);
					return;
				}
			}

			const now = Date.now();
			const isDoubleTap = now - lastEscapeTime < DOUBLE_TAP_THRESHOLD;
			lastEscapeTime = now;

			if (isDoubleTap) {
				// ── Double-tap: nuclear exit ──────────────────────────
				const foundState = useFoundationEditStore.getState();
				if (foundState.isFoundationEditMode) {
					foundState.exitFoundationEditMode();
				}

				const sectState = useSectionEditStore.getState();
				if (sectState.isDrawingSection) sectState.cancelDrawingSection();
				if (sectState.editingSectionId) sectState.exitSectionEditMode();

				const canvasState = useAdminCanvasStore.getState();
				if (canvasState.activeTool !== "select") canvasState.setActiveTool("select");

				useSelectionStore.getState().clearSelection();

				const doorState = useDoorEditStore.getState();
				if (doorState.isDoorEditMode) doorState.exitDoorEditMode();

				const windowState = useWindowEditStore.getState();
				if (windowState.isWindowEditMode) windowState.exitWindowEditMode();

				useAdminCanvasStore.getState().exitEditMode();

				// Re-apply the active tab's baseline context so the tab and the
				// stores can't desync — the exits above tore down foundation/
				// door/window modes the CURRENT tab may require (leaving e.g.
				// the Interior tab dead until the user switches tabs and back),
				// and exitEditMode() resets wallDrawingMode to "exterior" even
				// when the Interior tab is active. Then force Select: nuclear
				// exit means "put everything down", and applyTabContext would
				// otherwise re-arm the tab's default tool (pen/door/…).
				const ui = useEditorUIStore.getState();
				applyTabContext(ui.activeL1, ui.activeL2);
				useAdminCanvasStore.getState().setActiveTool("select");

				setSelectedItemIds([]);
				setSelectedItemType(null);
				setSelectedVisualId(null);
				requestRender();
				return;
			}

			// ── Single ESC: back-key for drill-in selections ────────
			// Entity labels demote back to their parent entity (keeps the
			// parent's detail panel open).
			{
				const currentSel = useSelectionStore.getState().selection;
				if (currentSel.type === "entityLabel") {
					useSelectionStore.getState().demoteEntityLabelToParent();
					requestRender();
					return;
				}
			}

			// ── Single ESC: context-aware deselect ───────────────────
			switch (context) {
				case "foundation": {
					const state = useFoundationEditStore.getState();
					if (
						state.vertexSelection.selectedIds.size > 0 ||
						state.vertexSelection.activeId != null
					) {
						state.clearVertexSelection();
					}
					state.selectEdge(null);
					// Single ESC does NOT exit foundation edit mode
					break;
				}
				case "section-vertex": {
					const state = useSectionEditStore.getState();
					if (state.isDrawingSection) {
						state.cancelDrawingSection();
					} else if (state.vertexSelection.selectedIds.size > 0) {
						useSectionEditStore.setState({
							vertexSelection: {
								selectedIds: new Set<string>(),
								activeId: null,
								activeRingIndex: 0,
							},
						});
					} else {
						// No vertices selected — exit vertex edit but stay in section selected
						state.exitSectionEditMode();
					}
					requestRender();
					break;
				}
				case "section-selected": {
					useSelectionStore.getState().clearSelection();
					requestRender();
					break;
				}
				case "drawn": {
					useSelectionStore.getState().clearSelection();
					break;
				}
				case "door": {
					const sel = useSelectionStore.getState().selection;
					if (sel.type === "door") {
						useSelectionStore.getState().clearSelection();
					}
					break;
				}
				case "window": {
					const sel = useSelectionStore.getState().selection;
					if (sel.type === "window") {
						useSelectionStore.getState().clearSelection();
					}
					break;
				}
				case "general": {
					setSelectedItemIds([]);
					setSelectedItemType(null);
					setSelectedVisualId(null);
					break;
				}
			}
		}

		// ── Alignment handler per context ───────────────────────────────

		function handleAlignment(context: EditingContext, e: KeyboardEvent): boolean {
			const code = e.code;
			type AlignDir = "left" | "right" | "top" | "bottom" | "centerH" | "centerV";
			let dir: AlignDir | null = null;
			if (code === "KeyW") dir = "top";
			if (code === "KeyA") dir = "left";
			if (code === "KeyS") dir = "bottom";
			if (code === "KeyD") dir = "right";
			if (code === "KeyQ") dir = "centerH";
			if (code === "KeyE") dir = "centerV";

			if (!dir) return false;

			switch (context) {
				case "foundation": {
					const state = useFoundationEditStore.getState();
					if (state.vertexSelection.selectedIds.size >= 2) {
						e.preventDefault();
						state.alignSelectedVertices(dir);
						return true;
					}
					return false;
				}
				case "section-vertex": {
					const state = useSectionEditStore.getState();
					if (state.editingSectionId && state.vertexSelection.selectedIds.size >= 2) {
						e.preventDefault();
						state.alignSelectedSectionVertices(dir);
						requestRender();
						return true;
					}
					return false;
				}
				case "general": {
					if (selectedItemIds.length >= 2) {
						e.preventDefault();
						handleAlign(dir);
						return true;
					}
					return false;
				}
				default:
					return false;
			}
		}

		// ── Arrow nudge handler per context ─────────────────────────────

		function handleArrowNudge(context: EditingContext, e: KeyboardEvent): boolean {
			switch (context) {
				case "foundation": {
					const state = useFoundationEditStore.getState();
					if (state.vertexSelection.selectedIds.size === 0) return false;

					e.preventDefault();
					const amount = e.shiftKey ? 10 : 1;
					let dx = 0;
					let dy = 0;

					switch (e.code) {
						case "ArrowUp":
							dy = -amount;
							break;
						case "ArrowDown":
							dy = amount;
							break;
						case "ArrowLeft":
							dx = -amount;
							break;
						case "ArrowRight":
							dx = amount;
							break;
					}

					state.pushHistory();
					const currentFoundation = getDraft().foundation;
					if (currentFoundation) {
						for (const vertex of currentFoundation.vertices) {
							if (state.vertexSelection.selectedIds.has(vertex.id)) {
								useFoundationEditStore
									.getState()
									.updateVertex(vertex.id, vertex.x + dx, vertex.y + dy);
							}
						}
					}
					return true;
				}
				case "section-vertex": {
					const state = useSectionEditStore.getState();
					if (!state.editingSectionId || state.vertexSelection.selectedIds.size === 0) return false;

					e.preventDefault();
					const amount = e.shiftKey ? 10 : 1;
					let dx = 0;
					let dy = 0;

					switch (e.code) {
						case "ArrowUp":
							dy = -amount;
							break;
						case "ArrowDown":
							dy = amount;
							break;
						case "ArrowLeft":
							dx = -amount;
							break;
						case "ArrowRight":
							dx = amount;
							break;
					}

					const currentState = useSectionEditStore.getState();
					const section = getDraft().sections.get(currentState.editingSectionId ?? "");
					if (section) {
						for (const ring of section.rings) {
							for (const vertex of ring) {
								if (currentState.vertexSelection.selectedIds.has(vertex.id)) {
									currentState.updateSectionVertex(vertex.id, vertex.x + dx, vertex.y + dy);
								}
							}
						}
					}
					requestRender();
					return true;
				}
				case "section-selected": {
					const selState = useSelectionStore.getState().selection;
					const sectionId = selState.type === "section" ? selState.sectionId : null;
					if (!sectionId) return false;

					e.preventDefault();
					const amount = e.shiftKey ? 10 : 1;
					let dx = 0;
					let dy = 0;

					switch (e.code) {
						case "ArrowUp":
							dy = -amount;
							break;
						case "ArrowDown":
							dy = amount;
							break;
						case "ArrowLeft":
							dx = -amount;
							break;
						case "ArrowRight":
							dx = amount;
							break;
					}

					useSectionEditStore.getState().translateSection(sectionId, dx, dy);
					requestRender();
					return true;
				}
				case "door": {
					const doorStore = useDoorEditStore.getState();
					const selState = useSelectionStore.getState().selection;
					if (selState.type !== "door") return false;
					const door = getDraft().doors.get(selState.doorId);
					if (!door) return false;

					const foundation = getDraft().foundation;
					if (!foundation) return false;

					e.preventDefault();
					const snap = snapToNearestWall({ x: door.x, y: door.y }, foundation, 30);
					if (!snap) return false;

					// Wall direction unit vector
					const wdx = snap.segTo.x - snap.segFrom.x;
					const wdy = snap.segTo.y - snap.segFrom.y;
					const wLen = Math.sqrt(wdx * wdx + wdy * wdy);
					if (wLen === 0) return false;
					const wallDirX = wdx / wLen;
					const wallDirY = wdy / wLen;

					// Arrow key direction vector
					let arrowX = 0;
					let arrowY = 0;
					switch (e.code) {
						case "ArrowUp":
							arrowY = -1;
							break;
						case "ArrowDown":
							arrowY = 1;
							break;
						case "ArrowLeft":
							arrowX = -1;
							break;
						case "ArrowRight":
							arrowX = 1;
							break;
					}

					// Dot product to project arrow onto wall direction
					const dot = arrowX * wallDirX + arrowY * wallDirY;
					if (Math.abs(dot) < 0.1) return false; // perpendicular — no movement

					const step = (dot > 0 ? 1 : -1) * (e.shiftKey ? 10 : 1);
					const candidateX = door.x + step * wallDirX;
					const candidateY = door.y + step * wallDirY;

					const candidateSnap = snapToNearestWall({ x: candidateX, y: candidateY }, foundation, 30);
					if (!candidateSnap) return false;

					const doorLen = resolveDoorLength(getFloorMetrics(), door);
					const placed = placeOnWall(candidateSnap, doorLen / 2);

					// Don't move if position didn't change
					if (Math.abs(placed.x - door.x) < 0.5 && Math.abs(placed.y - door.y) < 0.5) return false;

					doorStore.pushHistory();
					// Use the candidate snap's edge type — nudging across a
					// wall-type boundary updates the door's wallType too.
					doorStore.updateDoorPosition(selState.doorId, placed.x, placed.y, candidateSnap.edgeType);
					return true;
				}
				case "drawn": {
					const sel = useSelectionStore.getState().selection;
					if (sel.type !== "drawn") return false;
					const step = e.shiftKey ? 10 : 1;
					const dx = e.code === "ArrowLeft" ? -step : e.code === "ArrowRight" ? step : 0;
					const dy = e.code === "ArrowUp" ? -step : e.code === "ArrowDown" ? step : 0;
					e.preventDefault();
					useDrawnEditStore.getState().nudge(sel.kind, sel.id, dx, dy);
					return true;
				}
				case "general": {
					// Bail only if nothing arrow-nudge-able is selected. An
					// entityLabel selection is a valid nudge target (handleNudge
					// branches internally on selection.type) even though it
					// doesn't populate selectedItemIds.
					const sel = useSelectionStore.getState().selection;
					const isLabelSel = sel.type === "entityLabel";
					if (selectedItemIds.length === 0 && !isLabelSel) return false;
					const nudgeDistance = e.shiftKey ? 10 : 1;
					let handled = false;
					switch (e.code) {
						case "ArrowUp":
							handleNudge("up", nudgeDistance);
							handled = true;
							break;
						case "ArrowDown":
							handleNudge("down", nudgeDistance);
							handled = true;
							break;
						case "ArrowLeft":
							handleNudge("left", nudgeDistance);
							handled = true;
							break;
						case "ArrowRight":
							handleNudge("right", nudgeDistance);
							handled = true;
							break;
					}
					if (handled) {
						e.preventDefault();
						return true;
					}
					return false;
				}
				default:
					return false;
			}
		}

		// ── Rotate handler (general context only) ──────────────────────

		function handleRotate(e: KeyboardEvent) {
			// Objects snap to the next 90° step above their angle; desks turn by 90°.
			let id: string | null = null;
			let next = 0;
			if (selectedVisualId && objects.some((o) => o.id === selectedVisualId)) {
				id = selectedVisualId;
				const current = getDraft().positions[id]?.rotation ?? 0;
				next = (Math.ceil((current + 1) / 90) * 90) % 360;
			} else if (selectedItemType === "space" && selectedItemIds.length === 1) {
				id = selectedItemIds[0];
				next = ((getDraft().positions[id]?.rotation ?? 0) + 90) % 360;
			}
			if (!id) return;
			const target = id;
			editDraft((draft) => patchPositions(draft, { [target]: { rotation: next } }));
			e.preventDefault();
		}

		window.addEventListener("keydown", handleKeyDown);
		return () => window.removeEventListener("keydown", handleKeyDown);
	}, [
		isEditMode,
		selectedVisualId,
		selectedItemIds,
		selectedItemType,
		icons,
		objects,
		spaces,
		handleDeleteIcon,
		handleDeleteObject,
		handleDeleteLabel,
		handleDeleteSpace,
		handleDeleteBatch,
		handleAlign,
		handleDistribute,
		handleNudge,
		setSelectedItemIds,
		setSelectedItemType,
		setSelectedVisualId,
		requestRender,
		handleCopy,
		handlePaste,
	]);
}
