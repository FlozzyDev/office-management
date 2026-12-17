import { Button, NonWorkingDayBanner, Spinner } from "@/components";
import { useToast } from "@/components/feedback/Toast";
import { setNavigationGuard } from "@/lib/navigation-guard";
import { CheckInBanner } from "@/components/reservations";
import { useCoarsePointer } from "@/hooks/useMediaQuery";
import { usePermissions } from "@/hooks/usePermissions";
import { anchorDraftSections } from "./lib/zone-label-anchors";
import type { Space } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { cn, getDateInTimezone, getLocalDateString, prefersReducedMotion } from "@/lib/utils";
import { mergeBookingPolicies } from "@app/core-domain";
import { useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams, useSearchParams } from "react-router-dom";
import {
	DoorEditPanel,
	RectEditPanel,
	StairEditPanel,
	FillerEditPanel,
	IconEditPanel,
	LabelDetailsPanel,
	LabelEditPanel,
	MultiSelectDetailPanel,
	ObjectEditPanel,
	PixiMapCanvas,
	type PixiMapCanvasRef,
	ReservationModal,
	SpaceEditPanel,
} from "./components";
import { NewMapDialog } from "./components/admin/NewMapDialog";
import { SaveMapDialog } from "./components/admin/SaveMapDialog";
import { entitySize } from "./components/canvas/pixi/entity-size";
import { TopNavBar } from "@/components/layout";
import {
	ActiveToolPill,
	EditButton,
	EditDrawer,
	MapInfoPanel,
	MapOptionsBar,
} from "./components/layout";
import { SunSliderDevTool } from "./components/dev/SunSliderDevTool";
import { DetailPanel, FunctionPanel } from "./components/panels";
import { ReservationDetailPanel } from "./components/timeline";
import { MapViewerModals, MapViewerOverlays } from "./components/viewer";
import { useAdminMode } from "./hooks/useAdminMode";
import { useEditorTabEffects } from "./hooks/useEditorTabEffects";
import { useMapViewerData } from "./hooks/useMapViewerData";
import { useMapViewerState } from "./hooks/useMapViewerState";
import { useReservationActions } from "./hooks/useReservationActions";
import { useReservationEdit } from "./hooks/useReservationEdit";
import { useSelectionTabSync } from "./hooks/useSelectionTabSync";
import { useSpaceAreaCreation } from "./hooks/useSpaceAreaCreation";
import { useSpaceSelection } from "./hooks/useSpaceSelection";
import { endBuilderSession } from "./lib/builder-session";
import { rotateMap } from "./lib/draft-structure";
import { FIT_PADDING, measureFitInsets } from "./lib/fit-insets";
import { patchPositions, updateIcon, updateSpace } from "./lib/map-draft";
import { getNowMinutesInTimezone } from "./components/timeline/utils";
import { computeReservationPrefill } from "./utils/reservation-prefill";
import { useAdminCanvasStore } from "./store/admin-canvas-store";
import { useDoorEditStore } from "./store/door-edit-store";
import { useEditorUIStore } from "./store/editor-ui-store";
import { useFoundationEditStore } from "./store/foundation-edit-store";
import { editDraft, getDraft, patchDraft, useMapDraftStore } from "./store/map-draft-store";
import { useSectionEditStore } from "./store/section-edit-store";
import { useWindowEditStore } from "./store/window-edit-store";
import { useSelectionStore } from "./store/selection-store";
import { FeatureHelpCard } from "./components/help";

/** Shared shell for the right-side detail panels. Below `sm` they become
 * full-width bottom sheets (the floating 380px card doesn't fit a phone). */
const DETAIL_PANEL_SHELL = {
	"data-fit-inset": "right",
	className:
		"absolute right-4 top-[84px] z-20 w-[380px] max-w-[calc(100vw-2rem)] max-h-[calc(100vh-14rem)] overflow-y-auto bg-white/90 backdrop-blur-md border border-gray-100 rounded-2xl shadow-lg shadow-black/5 max-sm:fixed max-sm:inset-x-0 max-sm:bottom-0 max-sm:top-auto max-sm:w-full max-sm:max-w-full max-sm:max-h-[60vh] max-sm:rounded-t-2xl max-sm:rounded-b-none max-sm:overscroll-contain",
};

/**
 * MapPage — Full-screen canvas-first map page.
 *
 * Single page that handles both viewer and editor modes — the user lands
 * here in viewer mode and clicks the Edit button to enter editor mode (a
 * UI state change, not a navigation). Replaces the legacy MapViewerPage
 * with a standalone full-screen layout where all UI floats as overlays
 * on top of the PixiJS canvas.
 */
export function MapPage() {
	const { placeId } = useParams<{ placeId: string }>();
	const [searchParams, setSearchParams] = useSearchParams();
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const { showToast } = useToast();
	const canvasRef = useRef<PixiMapCanvasRef>(null);

	// Query params
	const querySpaceId = searchParams.get("spaceId");
	const highlightSpaceId = searchParams.get("highlight");
	const autoReserve = searchParams.get("reserve") === "true";
	const isCreateMode = searchParams.get("mode") === "create";

	// Touch-first device — hover-only affordances (dwell tooltips) are dead
	// on touch, so don't render them; the same info lives in the tap panels.
	const isCoarsePointer = useCoarsePointer();

	// Reset cross-map state whenever the user navigates to a different floor.
	// The selection store is global, so without this an entity selected on the
	// previous map (or an Edit Area Shape session) leaks into the new map and
	// renders against IDs that don't exist there. Clear on every placeId change
	// AND on unmount so leaving /maps/:placeId entirely also resets.
	// biome-ignore lint/correctness/useExhaustiveDependencies: placeId is the trigger, not a closure value
	useEffect(() => {
		useSelectionStore.getState().clearSelection();
		return () => {
			useSelectionStore.getState().clearSelection();
		};
	}, [placeId]);

	// Auth / permissions
	const currentUser = useAuthStore((state) => state.user);
	const { hasPermission } = usePermissions();
	const canEditMaps = hasPermission("manage_spaces");

	// ── Core UI state ───────────────────────────────────────────────────
	const state = useMapViewerState();

	// First-pass effective date (before siteTimezone is known)
	const effectiveDateInitial = useMemo(() => {
		if (state.viewMode === "live") return getLocalDateString();
		return state.selectedDate;
	}, [state.viewMode, state.selectedDate]);

	// ── Data fetching (first pass — discovers siteTimezone) ─────────────
	const dataFirstPass = useMapViewerData({
		placeId,
		viewMode: state.viewMode,
		selectedDate: state.selectedDate,
		selectedTimeStart: state.selectedTimeStart,
		selectedTimeEnd: state.selectedTimeEnd,
		siteTimezone: undefined,
		effectiveDate: effectiveDateInitial,
	});

	// Effective date with proper siteTimezone
	const siteTimezone = dataFirstPass.siteTimezone;
	const effectiveDate = useMemo(() => {
		if (state.viewMode === "live") {
			return siteTimezone ? getDateInTimezone(new Date(), siteTimezone) : getLocalDateString();
		}
		return state.selectedDate;
	}, [state.viewMode, state.selectedDate, siteTimezone]);

	// ── Data fetching (second pass with timezone-aware effective date) ───
	const d = useMapViewerData({
		placeId,
		viewMode: state.viewMode,
		selectedDate: state.selectedDate,
		selectedTimeStart: state.selectedTimeStart,
		selectedTimeEnd: state.selectedTimeEnd,
		siteTimezone,
		effectiveDate,
	});

	// Correct initial date once timezone is known
	useEffect(() => {
		state.correctDateForTimezone(d.siteTimezone);
	}, [d.siteTimezone, state.correctDateForTimezone]);

	// ── Reservation actions ─────────────────────────────────────────────
	const res = useReservationActions({
		placeId,
		effectiveDate,
		siteTimezone: d.siteTimezone,
		setViewMode: state.setViewMode,
		setSelectedDate: state.setSelectedDate,
		spaceAvailability: d.spaceAvailability,
		restrictionLabels: d.restrictionLabels,
	});

	// ── Reservation edit hook ───────────────────────────────────────────
	const edit = useReservationEdit();

	// ── Edit mode source of truth ────────────────────────────────────────
	// Single boolean for "is the user in editor mode". Subscribed via a
	// focused selector so the page only re-renders when this specific field
	// changes. `isEditMode` props and `admin.isEditMode` are this same value.
	const isEditMode = useEditorUIStore((s) => s.isEditMode);

	// ── Space / section selection ────────────────────────────────────────
	const sel = useSpaceSelection({
		spaces: d.spaces,
		sections: d.sections,
		icons: d.icons,
		objects: d.objects,
		labels: d.labels,
		spaceVisuals: d.spaceVisuals,
		spaceTypes: d.spaceTypes,
		reservations: d.reservations,
		spaceAvailability: d.spaceAvailability,
		spaceScheduleInfo: d.spaceScheduleInfo,
		isEditMode,
		setTimelinePanelOpen: res.setTimelinePanelOpen,
		setSelectedReservation: res.setSelectedReservation,
	});

	// ── Admin mode ──────────────────────────────────────────────────────
	const admin = useAdminMode({
		placeId,
		spaces: d.spaces,
		spaceVisuals: d.spaceVisuals,
		icons: d.icons,
		objects: d.objects,
		labels: d.labels,
		defaultLayout: d.defaultLayout,
		spaceTemplates: d.spaceTemplates,
		iconTemplates: d.iconTemplates,
		objectTemplates: d.objectTemplates,
		spaceTypes: d.spaceTypes,
		selectedItemIds: sel.selectedItemIds,
		selectedItemType: sel.selectedItemType,
		setSelectedItemIds: sel.setSelectedItemIds,
		setSelectedItemType: sel.setSelectedItemType,
		selectedVisualId: sel.selectedVisualId,
		setSelectedVisualId: sel.setSelectedVisualId,
		bumpPreviewVersion: state.bumpPreviewVersion,
		openLabelEditor: (target) => canvasRef.current?.openLabelEditor(target) ?? false,
	});

	// Bridge L1/L2 tab changes to existing stores
	useEditorTabEffects();

	// Reverse bridge: when an entity is selected on the canvas, switch the
	// L1/L2 tabs to match (e.g. clicking a desk → spaces/desks).
	useSelectionTabSync({
		spaces: d.spaces,
		spaceTypes: d.spaceTypes,
		isEditMode,
	});

	// Open the builder: load the floor into the draft, then switch to edit mode.
	// Live view is forced: the schedule and time picker are hidden while editing.
	const handleEnterEditMode = useCallback(async () => {
		sel.handleClearSelection();
		res.setSelectedReservation(null);
		state.setViewMode("live");
		const opened = await admin.enterAdminMode();
		if (!opened) showToast("Could not load the map for editing. Try again.");
	}, [
		sel.handleClearSelection,
		res.setSelectedReservation,
		state.setViewMode,
		admin.enterAdminMode,
		showToast,
	]);

	const handleBackgroundImageUploaded = useCallback(() => {
		queryClient.invalidateQueries({ queryKey: ["trace", placeId] });
	}, [queryClient, placeId]);

	// Section edit store subscriptions
	const sectionEditStore = useSectionEditStore;
	const draft = useMapDraftStore((s) => s.doc);
	const sectionEditSections = draft.sections;
	const sectionEditEditingId = sectionEditStore((s) => s.editingSectionId);
	const sectionEditVertexSelection = sectionEditStore((s) => s.vertexSelection);
	const sectionIsDrawing = sectionEditStore((s) => s.isDrawingSection);
	const sectionDrawingPoints = sectionEditStore((s) => s.drawingPoints);
	const selectionState = useSelectionStore((s) => s.selection);
	const sectionEditSelectedId = selectionState.type === "section" ? selectionState.sectionId : null;
	const sectionActiveTool = useAdminCanvasStore((s) => s.activeTool);
	const editableSections = useMemo(
		() =>
			isEditMode
				? anchorDraftSections(Array.from(sectionEditSections.values()), d.zoneLabelAnchors)
				: undefined,
		[isEditMode, sectionEditSections, d.zoneLabelAnchors],
	);

	const zoneIconSizeOf = (spaceId: string): number | undefined => {
		for (const [sectionId, section] of sectionEditSections) {
			if (section.spaceId === spaceId) return d.zoneLabelAnchors.get(sectionId)?.iconSize;
		}
		return undefined;
	};

	// Auto-exit section vertex edit mode when the section's user-facing
	// "anchor" selection is no longer active. For space-area sections that's
	// the linked Space (clicking another entity closes shape-edit). For
	// wall-filler sections it's the filler entity itself (selection.itemType
	// === "filler" with the same id).
	useEffect(() => {
		if (!isEditMode) return;
		if (sectionEditEditingId === null) return;

		const section = getDraft().sections.get(sectionEditEditingId);
		if (!section) {
			useSectionEditStore.getState().exitSectionEditMode();
			return;
		}

		const anchorSelected =
			section.sectionType === "wall-filler"
				? selectionState.type === "entities" &&
					selectionState.itemType === "filler" &&
					selectionState.ids.includes(sectionEditEditingId)
				: !!section.spaceId &&
					selectionState.type === "entities" &&
					selectionState.itemType === "space" &&
					selectionState.ids.includes(section.spaceId);

		if (!anchorSelected) {
			useSectionEditStore.getState().exitSectionEditMode();
		}
	}, [isEditMode, sectionEditEditingId, selectionState]);

	// ── Space Area creation (pen/fill → auto-create space + link) ────
	const { handleSectionCreated } = useSpaceAreaCreation({
		placeId,
		spaceTypes: d.spaceTypes,
	});

	// ── Wall, door and window tool state ───────────────────────────────
	const isFoundationEditMode = useFoundationEditStore((s) => s.isFoundationEditMode);
	const foundationVertexSelection = useFoundationEditStore((s) => s.vertexSelection);
	const foundationMergeTargetId = useFoundationEditStore((s) => s.mergeTargetVertexId);
	const isDoorEditMode = useDoorEditStore((s) => s.isDoorEditMode);
	const isWindowEditMode = useWindowEditStore((s) => s.isWindowEditMode);

	// ── Picture and floor look ─────────────────────────────────────────
	// The picture file is stored the moment it is uploaded or removed. Its
	// placement and visibility, the floor texture and visibility, and the
	// map rotation come from the draft while the builder is open.
	const backgroundImage = useMemo(
		() => ({
			url: d.trace?.background_image_url ?? null,
			naturalWidth: d.trace?.background_image_natural_width ?? null,
			naturalHeight: d.trace?.background_image_natural_height ?? null,
			visible: isEditMode ? draft.pictureVisible : (d.trace?.background_image_visible ?? true),
			transform: (isEditMode ? draft.pictureTransform : d.trace?.background_image_transform) ?? {
				x: 0,
				y: 0,
				scale: 1,
			},
		}),
		[d.trace, isEditMode, draft.pictureVisible, draft.pictureTransform],
	);
	const floorTextureKey = isEditMode ? draft.floorTextureKey : (d.trace?.floor_texture_key ?? null);
	const floorVisible = isEditMode ? draft.floorVisible : (d.trace?.floor_visible ?? true);
	const mapOrientation = isEditMode ? draft.orientation : (d.trace?.orientation ?? 0);

	// A picture upload creates the stored trace for a floor that had none.
	const hasStoredTrace = !!d.trace;
	useEffect(() => {
		if (isEditMode && hasStoredTrace) useMapDraftStore.getState().noteStoredTrace();
	}, [isEditMode, hasStoredTrace]);

	const handleToggleFloorplanVisibility = useCallback(() => {
		if (!backgroundImage.url) return;
		editDraft((doc) => ({ ...doc, pictureVisible: !doc.pictureVisible }));
	}, [backgroundImage.url]);

	const handleToggleFloorVisibility = useCallback(() => {
		editDraft((doc) => ({ ...doc, floorVisible: !doc.floorVisible }));
	}, []);

	const effectiveFloorPolygon = useMemo(() => {
		if (!isEditMode) return d.floorPolygon;
		if (!draft.floorPolygon || draft.floorPolygon.length === 0) return null;
		return draft.floorPolygon.map(([x, y]) => ({ x, y }));
	}, [isEditMode, draft.floorPolygon, d.floorPolygon]);

	const handleSelectSection = useCallback(
		(sectionId: string | null) => {
			sel.handleSelectSection(sectionId);
		},
		[sel.handleSelectSection],
	);

	// ── A map ALWAYS opens in view mode, on its own data ────────────
	// The editing session lives in module-level stores and renderer maps
	// that outlive this page (see lib/builder-session.ts). Reset it on mount,
	// on every floor change AND on unmount: without the mount/unmount halves,
	// top nav → /maps → another floor opened the new floor already in edit
	// mode with the previous floor's walls, floor polygon and sections
	// blended in — and Save would have written them to the wrong trace
	// (owner, 2026-10-01). Runs before the create-mode auto-enter effect
	// below, which is what re-enters edit mode when that's intended.
	const hasAutoEnteredRef = useRef(false);
	// biome-ignore lint/correctness/useExhaustiveDependencies: placeId is the trigger, not a closure value
	useEffect(() => {
		hasAutoEnteredRef.current = false;
		endBuilderSession();
		return () => {
			endBuilderSession();
		};
	}, [placeId]);

	// ── Leaving the builder asks about unsaved changes ──────────────
	// In-app navigation (top nav, "View all floors", floor switcher, sign
	// out, switch org) goes through lib/navigation-guard. A clean draft
	// leaves silently; a dirty one opens the save dialog, and the navigation
	// goes ahead only after Save or Discard.
	const requestLeaveRef = useRef(admin.requestLeave);
	requestLeaveRef.current = admin.requestLeave;
	const leaveWaiterRef = useRef<((ok: boolean) => void) | null>(null);
	useEffect(() => {
		if (!isEditMode) return;
		setNavigationGuard(
			() =>
				new Promise<boolean>((resolve) => {
					leaveWaiterRef.current = resolve;
					requestLeaveRef.current(() => {
						leaveWaiterRef.current = null;
						resolve(true);
					});
				}),
		);
		return () => setNavigationGuard(null);
	}, [isEditMode]);

	const handleKeepEditing = useCallback(() => {
		admin.keepEditing();
		leaveWaiterRef.current?.(false);
		leaveWaiterRef.current = null;
	}, [admin.keepEditing]);

	// ── Edge right-click context menu ──────────────────────────────────
	const [edgeContextMenu, setEdgeContextMenu] = useState<{
		edgeId: string;
		x: number;
		y: number;
	} | null>(null);

	useEffect(() => {
		if (!edgeContextMenu) return;
		const dismiss = () => setEdgeContextMenu(null);
		window.addEventListener("wheel", dismiss, { passive: true });
		window.addEventListener("pointerdown", dismiss);
		return () => {
			window.removeEventListener("wheel", dismiss);
			window.removeEventListener("pointerdown", dismiss);
		};
	}, [edgeContextMenu]);

	const handleEdgeRightClick = useCallback((edgeId: string, clientX: number, clientY: number) => {
		setEdgeContextMenu({ edgeId, x: clientX, y: clientY });
	}, []);

	const handleSetEdgeType = useCallback(
		(edgeType: "exterior" | "interior") => {
			if (edgeContextMenu) {
				useFoundationEditStore.getState().setEdgeType(edgeContextMenu.edgeId, edgeType);
			}
			setEdgeContextMenu(null);
		},
		[edgeContextMenu],
	);

	// ── Auto-enter admin mode for "Create Map" flow ─────────────────
	// Goes straight to edit mode with Floorplan → Upload (no prompt)
	// biome-ignore lint/correctness/useExhaustiveDependencies: one-shot effect guarded by ref
	useEffect(() => {
		if (isCreateMode && canEditMaps && !isEditMode && !hasAutoEnteredRef.current && d.place) {
			hasAutoEnteredRef.current = true;

			sel.handleClearSelection();
			void admin.enterAdminMode(); // Opens on floorplan:upload

			searchParams.delete("mode");
			setSearchParams(searchParams, { replace: true });
		}
	}, [isCreateMode, canEditMaps, isEditMode, d.place]);

	// ── Section tool keyboard shortcuts ──────────────────────────────
	useEffect(() => {
		if (!isEditMode) return;

		const onKeyDown = (e: KeyboardEvent) => {
			const target = e.target as HTMLElement;
			if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
				return;
			if (sectionEditEditingId) return;

			if (e.code === "KeyV" || e.code === "Digit1") {
				useAdminCanvasStore.getState().setActiveTool("select");
			} else if (e.code === "Digit2") {
				// On the Labels tab, "2" toggles the Label tool (like the toolbar
				// button); elsewhere it's the pen tool.
				const ui = useEditorUIStore.getState();
				if (ui.activeL1 === "design" && ui.activeL2 === "labels") {
					const canvas = useAdminCanvasStore.getState();
					canvas.setActiveTool(canvas.activeTool === "label" ? "select" : "label");
				} else {
					useAdminCanvasStore.getState().setActiveTool("pen");
				}
			} else if (e.code === "Digit4") {
				useAdminCanvasStore.getState().setActiveTool("door");
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isEditMode, sectionEditEditingId]);

	// ── Admin tab navigation hotkeys ──────────────────────────────────
	// Bare letter presses jump between L1 tabs (and select an L2 sub-tab
	// when natural). Modifier-key combos bypass these so the alignment +
	// undo/redo shortcuts in useAdminKeyboard keep working.
	//
	// Mapping:
	//   w → Walls L1 (deferred to Window tool when already on Walls — see useAdminKeyboard)
	//   f → Floor L1                    e → Walls + Exterior L2
	//   a → Areas L1                    i → Walls/Interior or Design/Icons
	//   s → Spaces L1                   o → Design/Objects
	//   d → Design L1 (or Spaces/Desks L2; deferred to Door tool when on Walls — see useAdminKeyboard)
	useEffect(() => {
		if (!isEditMode) return;

		const onKeyDown = (e: KeyboardEvent) => {
			const target = e.target as HTMLElement;
			if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
				return;
			if (sectionEditEditingId) return;
			if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;

			const ui = useEditorUIStore.getState();
			const l1 = ui.activeL1;

			switch (e.code) {
				case "KeyW":
					// Walls context: defer to useAdminKeyboard's Window-tool shortcut.
					if (l1 === "walls") return;
					ui.setActiveL1("walls");
					e.preventDefault();
					break;
				case "KeyF":
					if (l1 !== "floor") ui.setActiveL1("floor");
					e.preventDefault();
					break;
				case "KeyA":
					if (l1 !== "areas") ui.setActiveL1("areas");
					e.preventDefault();
					break;
				case "KeyS":
					if (l1 !== "spaces") ui.setActiveL1("spaces");
					e.preventDefault();
					break;
				case "KeyD":
					// Walls context: defer to useAdminKeyboard's Door-tool shortcut.
					// Spaces context: jump to the Workspaces L2.
					// Anywhere else: switch to the Design L1.
					if (l1 === "walls") return;
					if (l1 === "spaces") {
						ui.setActiveL2("workspaces");
					} else if (l1 !== "design") {
						ui.setActiveL1("design");
					}
					e.preventDefault();
					break;
				case "KeyE":
					ui.setActive("walls", "exterior");
					e.preventDefault();
					break;
				case "KeyI":
					if (l1 === "walls") {
						ui.setActiveL2("interior");
						e.preventDefault();
					} else if (l1 === "design") {
						ui.setActiveL2("icons");
						e.preventDefault();
					}
					break;
				case "KeyO":
					if (l1 === "design") {
						ui.setActiveL2("objects");
						e.preventDefault();
					}
					break;
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isEditMode, sectionEditEditingId]);

	// ── Viewer-mode "E" hotkey: dual-purpose ──
	// - Single space selected → open the EditSpacePanel for that space.
	// - Nothing selected → enter edit mode (mirrors clicking EDIT).
	// Outside edit mode, admin-gated (canEditMaps).
	useEffect(() => {
		if (isEditMode) return;
		if (!canEditMaps) return;

		const onKeyDown = (e: KeyboardEvent) => {
			const target = e.target as HTMLElement;
			if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
				return;
			if (e.ctrlKey || e.metaKey || e.shiftKey || e.altKey) return;
			if (e.code !== "KeyE") return;

			const sel = useSelectionStore.getState().selection;
			if (sel.type === "none") {
				e.preventDefault();
				handleEnterEditMode();
				return;
			}
			if (sel.type === "entities" && sel.itemType === "space" && sel.ids.length === 1) {
				e.preventDefault();
				useEditorUIStore.getState().openSpaceEditPanel();
				return;
			}
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isEditMode, canEditMaps, handleEnterEditMode]);

	// ── Edit-mode "Ctrl+S / Cmd+S" hotkey: same as the Save Map button ──
	// preventDefault overrides the browser's save dialog.
	useEffect(() => {
		if (!isEditMode) return;

		const onKeyDown = (e: KeyboardEvent) => {
			if (e.code !== "KeyS") return;
			if (!(e.ctrlKey || e.metaKey)) return;
			if (e.shiftKey || e.altKey) return;
			const target = e.target as HTMLElement;
			if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
				return;
			e.preventDefault();
			admin.requestSave();
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isEditMode, admin.requestSave]);

	// ── Viewer-mode "Escape" hotkey: clear the active selection ──
	// Pairs with the new viewer-mode click-to-deselect rules: single-click on
	// empty canvas no longer clears, so users need an explicit way out without
	// finding the panel's X button. Double-click on empty canvas works too.
	// In edit mode, Escape is owned by tool/mode exits in useAdminKeyboard.
	useEffect(() => {
		if (isEditMode) return;

		const onKeyDown = (e: KeyboardEvent) => {
			if (e.key !== "Escape") return;
			const target = e.target as HTMLElement;
			if (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)
				return;

			const store = useSelectionStore.getState();
			if (store.selection.type === "none" && store.selectedVisualId === null) return;

			store.clearSelection();
			useEditorUIStore.getState().closeSpaceEditPanel();
		};

		window.addEventListener("keydown", onKeyDown);
		return () => window.removeEventListener("keydown", onKeyDown);
	}, [isEditMode]);

	// Building-level effective policy for the selected space's type (WITHOUT
	// the space's custom layer) — what "Use building policy" means in the
	// space edit panel's Policy tab.
	const buildingPolicy = useMemo(() => {
		if (!sel.selectedSpaceType) return null;
		return mergeBookingPolicies(
			sel.selectedSpaceType.booking_policy,
			d.buildingData?.space_type_policies?.[sel.selectedSpaceType._id],
		);
	}, [sel.selectedSpaceType, d.buildingData?.space_type_policies]);

	// Resolved booking policy for selected space — mirrors the server chain:
	// SpaceType base → Building per-type policy → Space custom policy
	const resolvedPolicy = useMemo(() => {
		if (!buildingPolicy) return null;
		return mergeBookingPolicies(buildingPolicy, sel.selectedSpace?.booking_policy);
	}, [buildingPolicy, sel.selectedSpace?.booking_policy]);

	// ── Smart reserve: prefill a sensible time window for the modal ─────
	const handleSmartReserve = useCallback(
		(space: Space, fallbackStartTime?: string) => {
			const reservationsForSpace = d.reservations.filter(
				(r) => r.space_id === space._id && r.status !== "cancelled",
			);
			const now = new Date();
			const prefill = computeReservationPrefill({
				policy: resolvedPolicy,
				viewMode: state.viewMode,
				selectedDate: state.selectedDate,
				selectedTimeStart: state.selectedTimeStart,
				selectedTimeEnd: state.selectedTimeEnd,
				now,
				workingHoursConfig: d.workingHoursConfig,
				reservationsForSpace,
				siteTimezone: d.siteTimezone,
			});

			// If the timeline empty-slot click provided an explicit startTime and
			// it's not already in the past for live mode, honor it. Otherwise
			// fall back to the smart prefill (which never lands in the past).
			if (fallbackStartTime) {
				const todayInTz = d.siteTimezone
					? getDateInTimezone(now, d.siteTimezone)
					: getLocalDateString();
				const isToday = state.selectedDate === todayInTz;
				const nowMin = getNowMinutesInTimezone(d.siteTimezone, now);
				const [sh, sm] = fallbackStartTime.split(":").map(Number);
				const slotMin = sh * 60 + sm;
				const slotInPast = state.viewMode === "live" && isToday && slotMin < nowMin;
				if (!slotInPast) {
					res.handleOpenReservation(space, fallbackStartTime);
					return;
				}
			}

			res.handleOpenReservationWithPrefill(space, prefill);
		},
		[
			d.reservations,
			d.workingHoursConfig,
			d.siteTimezone,
			resolvedPolicy,
			state.viewMode,
			state.selectedDate,
			state.selectedTimeStart,
			state.selectedTimeEnd,
			res.handleOpenReservation,
			res.handleOpenReservationWithPrefill,
		],
	);

	// ── Zoom handlers ───────────────────────────────────────────────────
	// Displayed % is the camera scale itself: 100% is one map unit per
	// screen pixel, so a floor that fits at 0.83 reads 83%.
	const computeDisplayPercent = useCallback((zoom: number) => Math.round(zoom * 100), []);

	// Raw camera scale, unrounded, for the MapOptionsBar slider thumb.
	const [currentScale, setCurrentScale] = useState(1);

	const syncZoomState = useCallback(
		(zoom: number) => {
			setCurrentScale((prev) => (prev !== zoom ? zoom : prev));
			state.setZoomPercent((prev) => {
				const next = computeDisplayPercent(zoom);
				return prev !== next ? next : prev;
			});
		},
		[state.setZoomPercent, computeDisplayPercent],
	);

	const fitMap = useCallback(
		(duration: number) =>
			canvasRef.current?.fitToContent(FIT_PADDING, duration, measureFitInsets()) ?? null,
		[],
	);

	const handleZoomIn = useCallback(() => {
		canvasRef.current?.zoomIn();
		const zoom = canvasRef.current?.getZoom();
		if (zoom !== undefined) syncZoomState(zoom);
	}, [syncZoomState]);

	const handleZoomOut = useCallback(() => {
		canvasRef.current?.zoomOut();
		const zoom = canvasRef.current?.getZoom();
		if (zoom !== undefined) syncZoomState(zoom);
	}, [syncZoomState]);

	const handleSetScale = useCallback(
		(scale: number) => {
			canvasRef.current?.setZoom(scale);
			const zoom = canvasRef.current?.getZoom();
			if (zoom !== undefined) syncZoomState(zoom);
		},
		[syncZoomState],
	);

	const handleZoomToFit = useCallback(() => {
		fitMap(300);
		setTimeout(() => {
			const zoom = canvasRef.current?.getZoom();
			if (zoom !== undefined) syncZoomState(zoom);
		}, 350);
	}, [syncZoomState, fitMap]);

	// Inline edits on the canvas (double-click or Enter on a label).
	const handleUpdateSpaceLabel = useCallback((spaceId: string, text: string) => {
		const label = text.trim();
		if (label) editDraft((doc) => updateSpace(doc, spaceId, { label }));
	}, []);

	const handleUpdateIconName = useCallback((iconId: string, name: string) => {
		if (name.trim()) editDraft((doc) => updateIcon(doc, iconId, { name }));
	}, []);

	// ── Group-dot dwell tooltip ─────────────────────────────────────────
	// Fired by the canvas after hovering a desk's colored group tag for ≥1s.
	const [groupDotTooltip, setGroupDotTooltip] = useState<{
		spaceId: string;
		x: number;
		y: number;
	} | null>(null);
	const handleHoverGroupDot = useCallback(
		(spaceId: string | null, pos: { x: number; y: number } | null) => {
			setGroupDotTooltip(spaceId && pos ? { spaceId, x: pos.x, y: pos.y } : null);
		},
		[],
	);
	const groupDotGroup = useMemo(() => {
		if (!groupDotTooltip) return null;
		const space = d.spaces.find((s) => s._id === groupDotTooltip.spaceId);
		if (!space?.groupId) return null;
		return d.spaceGroups.find((g) => g._id === space.groupId) ?? null;
	}, [groupDotTooltip, d.spaces, d.spaceGroups]);

	// ── Object-name dwell tooltip (viewer mode) ─────────────────────────
	// Fired by useObjectHover after ≥1s hovering a floor object — lets a
	// user identify furniture/equipment without any click affordance.
	const [objectNameTooltip, setObjectNameTooltip] = useState<{
		objectId: string;
		x: number;
		y: number;
	} | null>(null);
	const handleHoverObjectName = useCallback(
		(objectId: string | null, pos: { x: number; y: number } | null) => {
			setObjectNameTooltip(objectId && pos ? { objectId, x: pos.x, y: pos.y } : null);
		},
		[],
	);
	const hoveredObjectName = useMemo(() => {
		if (!objectNameTooltip) return null;
		return d.objects.find((o) => o.id === objectNameTooltip.objectId)?.name ?? null;
	}, [objectNameTooltip, d.objects]);

	// Icon label styling (pill, color, size, width) lives on the icon's position.
	const handleUpdateIconLabelSettings = useCallback(
		(
			iconId: string,
			settings: {
				labelHasBackground?: boolean;
				labelBackgroundColor?: string;
				labelFontSize?: number;
				labelMaxWidth?: number;
			},
		) => {
			editDraft((doc) => patchPositions(doc, { [iconId]: settings }));
		},
		[],
	);

	// ── Initial fit to content ──────────────────────────────────────────
	const initialFitDoneRef = useRef(false);
	// Entrance choreography: the canvas fades in while the camera settles
	// from slightly-zoomed-in out to fit — continues the /maps "dive" motion.
	// Highlight deep-links (QR flow) also start hidden: the fade lifts on the
	// first successful panToSpace, so a slow cold load never flashes the
	// unfitted (0,0)-scale-1 viewport.
	const [mapEntered, setMapEntered] = useState(false);

	// Last deliberate camera framing — replayed on orientation change so a
	// phone rotation re-frames what the user was looking at.
	const cameraIntentRef = useRef<
		{ type: "fit" } | { type: "space"; x: number; y: number; w: number; h: number }
	>({ type: "fit" });

	// Failsafe: if the initial fit never succeeds (no trace yet / empty
	// content), the canvas must not stay invisible — force-enter after 800ms.
	useEffect(() => {
		if (mapEntered) return;
		const timer = setTimeout(() => setMapEntered(true), 800);
		return () => clearTimeout(timer);
	}, [mapEntered]);

	useEffect(() => {
		if (initialFitDoneRef.current) return;
		if (highlightSpaceId) return;

		if (d.trace && d.spaces.length >= 0 && canvasRef.current) {
			let rafId: number | null = null;

			// Retry on rAF until fitToContent succeeds. PIXI app initialization
			// is async (waits for container dimensions, atlas/font loading) and
			// can finish after `d.trace` arrives — without retry, a stale-cache
			// hard refresh leaves the viewport at (0,0) scale 1 because the
			// fitToContent call early-returned before refs were ready.
			const tryFit = () => {
				const scale = fitMap(0);
				if (scale != null) {
					initialFitDoneRef.current = true;
					cameraIntentRef.current = { type: "fit" };
					if (!prefersReducedMotion()) {
						// Snap fit centered the content; start 25% closer at the
						// same center, then tween back out to fit (the production
						// Zoom-to-Fit tween). Fit scale caps at 2, MAX_SCALE is 3,
						// so 1.25× never clips.
						canvasRef.current?.setZoom(scale * 1.25);
						fitMap(450);
					}
					setMapEntered(true);
					const zoom = canvasRef.current?.getZoom();
					if (zoom !== undefined) syncZoomState(zoom);
					return;
				}
				rafId = requestAnimationFrame(tryFit);
			};

			const timer = setTimeout(tryFit, 100);
			return () => {
				clearTimeout(timer);
				if (rafId !== null) cancelAnimationFrame(rafId);
			};
		}
	}, [d.trace, d.spaces, highlightSpaceId, fitMap, syncZoomState]);

	// The free area differs between the viewer and the builder (function
	// panel, edit drawer), and a map rotation swaps width and height, so
	// either one frames the map again.
	const fittedViewRef = useRef("");
	useEffect(() => {
		const view = `${isEditMode}|${mapOrientation}`;
		if (fittedViewRef.current === view) return;
		const first = fittedViewRef.current === "";
		fittedViewRef.current = view;
		if (first) return;
		if (!initialFitDoneRef.current) return;
		const rafId = requestAnimationFrame(() => {
			cameraIntentRef.current = { type: "fit" };
			handleZoomToFit();
		});
		return () => cancelAnimationFrame(rafId);
	}, [isEditMode, mapOrientation, handleZoomToFit]);

	// Poll zoom changes from scroll wheel
	useEffect(() => {
		const interval = setInterval(() => {
			const zoom = canvasRef.current?.getZoom();
			if (zoom !== undefined) syncZoomState(zoom);
		}, 200);
		return () => clearInterval(interval);
	}, [syncZoomState]);

	// ── Auto-select space from query param ──────────────────────────────
	useEffect(() => {
		if (querySpaceId && d.sections.length > 0) {
			const spaceExists = d.spaces.some((s) => s._id === querySpaceId);
			if (spaceExists) {
				sel.handleSelectSpace(querySpaceId);
				setSearchParams({}, { replace: true });
			}
		}
	}, [querySpaceId, d.sections.length, d.spaces, sel.handleSelectSpace, setSearchParams]);

	// ── Highlight space from dashboard navigation / QR deep link ────────
	const highlightHandledRef = useRef(false);
	const highlightTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
	const highlightRafRef = useRef<number | null>(null);

	useEffect(() => {
		if (!highlightSpaceId || highlightHandledRef.current) return;
		if (d.spaceVisuals.length === 0 && d.sections.length === 0) return;

		// Point-based spaces (desks, spots, parking) have a visual instance…
		const visual = d.spaceVisuals.find((v) => v.spaceId === highlightSpaceId);

		// …but AREA-backed spaces (meeting rooms / offices / AOIs) don't —
		// their geometry is the linked trace section's polygon, so pan to the
		// polygon's bounding box instead.
		let targetX: number;
		let targetY: number;
		let width: number;
		let height: number;
		if (visual) {
			const template = visual.templateId ? d.spaceTemplates.get(visual.templateId) : null;
			targetX = visual.x;
			targetY = visual.y;
			({ width, height } = entitySize(visual.spaceId, visual, template));
		} else {
			const section = d.sections.find((s) => s.linked_space_id === highlightSpaceId);
			if (!section || section.polygon_coordinates.length === 0) return;
			const xs = section.polygon_coordinates.map(([px]) => px);
			const ys = section.polygon_coordinates.map(([, py]) => py);
			const minX = Math.min(...xs);
			const maxX = Math.max(...xs);
			const minY = Math.min(...ys);
			const maxY = Math.max(...ys);
			targetX = (minX + maxX) / 2;
			targetY = (minY + maxY) / 2;
			width = maxX - minX;
			height = maxY - minY;
		}

		highlightHandledRef.current = true;
		initialFitDoneRef.current = true;

		// panToSpace early-returns false while PIXI is still initializing —
		// on a slow mobile cold load (QR scan) that can be well after the data
		// arrives. Retry on rAF (tryFit-style) instead of hoping 150ms is
		// enough; select/auto-reserve/URL-cleanup only run once it lands.
		const tryPan = () => {
			const ok = canvasRef.current?.panToSpace(targetX, targetY, width, height, undefined, 450);
			if (!ok) {
				highlightRafRef.current = requestAnimationFrame(tryPan);
				return;
			}
			cameraIntentRef.current = { type: "space", x: targetX, y: targetY, w: width, h: height };
			setMapEntered(true);

			sel.handleSelectSpace(highlightSpaceId);

			if (autoReserve) {
				const space = d.spaces.find((s) => s._id === highlightSpaceId);
				if (space?.is_reservable) {
					setTimeout(() => handleSmartReserve(space), 200);
				}
			}

			setTimeout(() => {
				const zoom = canvasRef.current?.getZoom();
				if (zoom !== undefined) {
					state.setZoomPercent(Math.round(zoom * 100));
				}
			}, 500);

			setSearchParams(
				(prev) => {
					const next = new URLSearchParams(prev);
					next.delete("highlight");
					next.delete("reserve");
					return next;
				},
				{ replace: true },
			);
		};

		highlightTimerRef.current = setTimeout(tryPan, 150);
	}, [
		highlightSpaceId,
		autoReserve,
		d.spaceVisuals,
		d.sections,
		d.spaces,
		d.spaceTemplates,
		sel.handleSelectSpace,
		handleSmartReserve,
		setSearchParams,
		state.setZoomPercent,
	]);

	useEffect(() => {
		return () => {
			if (highlightTimerRef.current) clearTimeout(highlightTimerRef.current);
			if (highlightRafRef.current !== null) cancelAnimationFrame(highlightRafRef.current);
		};
	}, []);

	// ── Orientation re-fit (mobile) ─────────────────────────────────────
	// A phone rotation resizes the canvas (Pixi's resizeTo handles the
	// surface) but nothing re-frames the camera — replay the last deliberate
	// framing. Deliberately NOT bare `resize` (mobile URL-bar show/hide fires
	// it constantly and would fight the user's camera).
	useEffect(() => {
		if (isEditMode) return;

		const replay = () => {
			// Two rAFs: let Pixi's resizeTo apply the new canvas size first
			requestAnimationFrame(() => {
				requestAnimationFrame(() => {
					const intent = cameraIntentRef.current;
					if (intent.type === "space") {
						canvasRef.current?.panToSpace(intent.x, intent.y, intent.w, intent.h, undefined, 300);
					} else {
						fitMap(300);
					}
					const zoom = canvasRef.current?.getZoom();
					if (zoom !== undefined) syncZoomState(zoom);
				});
			});
		};

		const so = window.screen?.orientation;
		if (so?.addEventListener) {
			so.addEventListener("change", replay);
			return () => so.removeEventListener("change", replay);
		}
		window.addEventListener("orientationchange", replay);
		return () => window.removeEventListener("orientationchange", replay);
	}, [isEditMode, fitMap, syncZoomState]);

	// ── Timeline reserve handler ────────────────────────────────────────
	const handleTimelineReserve = useCallback(
		(startTime?: string) => {
			if (sel.selectedSpace) {
				handleSmartReserve(sel.selectedSpace, startTime);
			}
		},
		[sel.selectedSpace, handleSmartReserve],
	);

	// ── Date change (clears selection) ───────────────────────────────────
	const handleDateChange = useCallback(
		(date: string) => {
			state.setSelectedDate(date);
			sel.handleClearSelection();
			res.setSelectedReservation(null);
		},
		[state.setSelectedDate, sel.handleClearSelection, res.setSelectedReservation],
	);

	// ── Non-working day ─────────────────────────────────────────────────
	const isNonWorking = state.isSelectedDateNonWorking(d.workingHoursConfig);
	const handleGoToNextWorkingDay = useCallback(() => {
		state.handleGoToNextWorkingDay(d.workingHoursConfig, d.siteTimezone ?? "");
	}, [state.handleGoToNextWorkingDay, d.workingHoursConfig, d.siteTimezone]);

	// ── Hard refresh handler ────────────────────────────────────────────
	const handleHardRefresh = useCallback(async () => {
		// While the builder is open the draft is left alone: only stored data
		// and templates are fetched again.
		if (!isEditMode) sel.handleClearSelection();

		await Promise.all([
			queryClient.invalidateQueries({ queryKey: ["place", placeId] }),
			queryClient.invalidateQueries({ queryKey: ["placeHierarchy", placeId] }),
			queryClient.invalidateQueries({ queryKey: ["trace", placeId] }),
			queryClient.invalidateQueries({ queryKey: ["spaces", placeId] }),
			queryClient.invalidateQueries({ queryKey: ["tags", placeId] }),
			queryClient.invalidateQueries({
				queryKey: ["layout", "default", placeId],
			}),
			queryClient.invalidateQueries({ queryKey: ["floorIcons", placeId] }),
			queryClient.invalidateQueries({ queryKey: ["floorObjects", placeId] }),
			queryClient.invalidateQueries({
				queryKey: ["reservations", "by-place", placeId],
			}),
			queryClient.invalidateQueries({ queryKey: ["spaceViewerAccess", placeId] }),
			queryClient.invalidateQueries({ queryKey: ["spaceTypes"] }),
			queryClient.invalidateQueries({ queryKey: ["iconTemplates"] }),
			queryClient.invalidateQueries({ queryKey: ["objectTemplates"] }),
			queryClient.invalidateQueries({ queryKey: ["spaceVisualObjects"] }),
			queryClient.invalidateQueries({ queryKey: ["users", "batch"] }),
		]);
	}, [placeId, queryClient, isEditMode, sel.handleClearSelection]);

	// ── Hovered space details ───────────────────────────────────────────
	const hoveredDetails = sel.getHoveredSpaceDetails(
		state.hoveredSpaceId,
		state.viewMode,
		state.selectedDate,
		state.selectedTimeStart,
		state.selectedTimeEnd,
		d.siteTimezone,
	);

	// ── Redirect non-Floor places ───────────────────────────────────────
	const isNonFloorPlace = d.place && d.place.type !== "Floor";
	useEffect(() => {
		if (isNonFloorPlace) {
			navigate("/maps", { replace: true });
		}
	}, [isNonFloorPlace, navigate]);

	// ── Guards ──────────────────────────────────────────────────────────
	if (isNonFloorPlace) {
		return null;
	}

	if (d.placeLoading) {
		return (
			<div className="flex items-center justify-center h-screen bg-muted">
				<Spinner size="lg" />
			</div>
		);
	}

	if (d.placeError || !d.place) {
		return (
			<div className="flex flex-col items-center justify-center h-screen gap-4 bg-muted">
				<div className="text-4xl">&#128533;</div>
				<h2 className="text-lg font-semibold text-foreground">
					{d.placeError ? "Failed to load place" : "Place not found"}
				</h2>
				<Button onClick={() => navigate("/maps")}>Back to Maps</Button>
			</div>
		);
	}

	// ── JSX ─────────────────────────────────────────────────────────────
	return (
		<div className="relative h-dvh w-screen overflow-hidden">
			{/* PixiJS Canvas — fills entire viewport, sits behind everything */}
			{/* Opacity-only entrance (never CSS-scale a live WebGL canvas) —
			    hides the pre-fit (0,0)/scale-1 flash while PIXI initializes. */}
			<div
				className={`absolute inset-0 z-0 flex transition-opacity duration-300 ${
					mapEntered ? "opacity-100" : "opacity-0"
				}`}
			>
				<PixiMapCanvas
					ref={canvasRef}
					trace={d.trace || null}
					sections={d.sections}
					icons={d.icons}
					objects={d.objects}
					labels={d.labels}
					doors={d.doors}
					windows={d.windows}
					doorColor={d.doorColor}
					metrics={d.metrics}
					stairs={d.stairs}
					rects={d.rects}
					foundation={d.foundation}
					floorPolygon={effectiveFloorPolygon}
					iconTemplates={d.iconTemplates}
					objectTemplates={d.objectTemplates}
					spaceVisuals={d.spaceVisuals}
					spaceTemplates={d.spaceTemplates}
					spaceAvailability={d.spaceAvailability}
					spaceScheduleInfo={d.spaceScheduleInfo}
					groupColors={d.groupColors}
					spacePortraitData={d.spacePortraitData}
					selectedSectionId={isEditMode ? sectionEditSelectedId : sel.selectedSectionId}
					selectedSpaceId={sel.selectedSpaceId}
					selectedSpaceIds={sel.selectedItemType === "space" ? sel.selectedItemIds : []}
					selectedVisualId={sel.selectedVisualId}
					selectedVisualIds={
						sel.selectedItemType === "icon" ||
						sel.selectedItemType === "object" ||
						sel.selectedItemType === "label"
							? sel.selectedItemIds
							: []
					}
					hoveredVisualId={sel.hoveredVisualId}
					onSelectSection={handleSelectSection}
					onSelectSpace={sel.handleSelectSpace}
					onSelectVisual={sel.handleSelectVisual}
					onHoverVisual={sel.setHoveredVisualId}
					onHoverSpace={state.handleHoverSpace}
					onHoverGroupDot={handleHoverGroupDot}
					onHoverObjectName={handleHoverObjectName}
					floorName={d.place.name}
					floorTextureKey={floorTextureKey}
					mapOrientation={mapOrientation}
					isEditMode={isEditMode}
					// MapPage owns ALL framing (initial fit via tryFit, highlight via
					// panToSpace) — the canvas must never auto-center, including on
					// content-bounds changes mid-edit (camera-yank bug).
					skipInitialCenter
					isLiveMode={state.viewMode === "live"}
					workingHoursConfig={d.workingHoursConfig}
					backgroundImage={backgroundImage}
					floorVisible={floorVisible}
					adminConfig={
						isEditMode
							? {
									previewVersion: state.previewVersion,
									onPositionChange: admin.handlePositionChange,
									onGroupPositionChange: admin.handleGroupPositionChange,
									onCreateFromTemplate: admin.handleCreateFromTemplate,
									onSizeChange: admin.handleSizeChange,
									onDuplicateEntity: admin.handleDuplicateEntity,
									onDuplicateBatch: admin.handleDuplicateBatch,
									onCreateLabel: admin.handleCreateLabel,
									onUpdateLabel: admin.handleUpdateLabel,
									onUpdateSpaceLabel: handleUpdateSpaceLabel,
									onUpdateIconName: handleUpdateIconName,
									editableSections,
									editingSectionId: sectionEditEditingId ?? null,
									selectedVertexIds: sectionEditVertexSelection.selectedIds,
									activeSectionTool: sectionActiveTool,
									isDrawingSection: sectionIsDrawing,
									drawingPoints: sectionDrawingPoints,
									onSectionCreated: handleSectionCreated,
									foundationEditMode: isFoundationEditMode,
									foundationData: draft.foundation,
									foundationSelectedVertexIds: foundationVertexSelection.selectedIds,
									foundationActiveVertexId: foundationVertexSelection.activeId,
									foundationMergeTargetId,
									doorEditMode: isDoorEditMode,
									editingDoors: draft.doors,
									selectedDoorId: selectionState.type === "door" ? selectionState.doorId : null,
									editingDoorColor: draft.doorColor,
									windowEditMode: isWindowEditMode,
									editingWindows: draft.windows,
									selectedWindowId:
										selectionState.type === "window" ? selectionState.windowId : null,
									backgroundImage,
									onMarqueeEntitySelect: (ids: string[], type: "space" | "icon" | "object") => {
										sel.setSelectedItemIds(ids);
										sel.setSelectedItemType(type);
										sel.setSelectedVisualId(null);
									},
									onEdgeRightClick: handleEdgeRightClick,
								}
							: undefined
					}
				/>
				{import.meta.env.DEV && <SunSliderDevTool workingHoursConfig={d.workingHoursConfig} />}
			</div>

			{/* Fixed overlays */}
			<TopNavBar position="fixed" />

			{/* Left rail — unified MapInfoPanel (building + floor + clock /
			    date picker), FunctionPanel below. Single absolute-positioned
			    flex column so FunctionPanel reflows when MapInfoPanel grows
			    (Pick-a-Date opens the date/time card). max-h clamps the
			    column above the toolbar that shares the left edge — see
			    CanvasToolbar. */}
			{/* Map options bar — floating top-center (refresh + zoom). Sized
			    to its remaining contents only; drops below the
			    NonWorkingDayBanner when one is showing. */}
			<MapOptionsBar
				zoomPercent={state.zoomPercent}
				currentScale={currentScale}
				onZoomIn={handleZoomIn}
				onZoomOut={handleZoomOut}
				onZoomToFit={handleZoomToFit}
				onSetScale={handleSetScale}
				onHardRefresh={handleHardRefresh}
				bannerVisible={isNonWorking}
			/>

			{/* Active tool pill — edit-mode "what's in your hand" indicator,
			    floats under MapOptionsBar (self-gates on isEditMode). */}
			<ActiveToolPill bannerVisible={isNonWorking} />

			{/* Mobile floor pill — the full left rail is desktop-only; phones
			    just need to know where they are (date nav lives in the
			    timeline sheet). */}
			<div className="sm:hidden absolute top-[84px] left-4 z-20 max-w-[55vw] bg-white/90 backdrop-blur-md border border-gray-100 rounded-full shadow-lg shadow-black/5 px-3.5 py-1.5">
				<p className="text-xs font-medium text-foreground truncate">
					{d.buildingInfo?.name ? `${d.buildingInfo.name} · ` : ""}
					{d.floorInfo?.name ?? d.place.name}
				</p>
			</div>

			<div
				data-fit-inset="left"
				className="max-sm:hidden absolute top-[84px] left-4 z-20 flex flex-col gap-2 max-h-[calc(100vh-16rem)]"
			>
				{/* Live/Pick-a-Date controls hidden in edit mode (irrelevant
				    while editing structure — handleEnterEditMode forces Live). */}
				<MapInfoPanel
					buildingName={d.buildingInfo?.name ?? ""}
					buildingId={d.buildingInfo?._id ?? ""}
					currentFloorId={placeId ?? ""}
					currentFloorName={d.floorInfo?.name ?? d.place.name}
					workingHoursConfig={d.workingHoursConfig}
					siteTimezone={siteTimezone}
					viewMode={state.viewMode}
					onViewModeChange={state.setViewMode}
					selectedDate={state.selectedDate}
					onDateChange={handleDateChange}
					selectedTimeStart={state.selectedTimeStart}
					selectedTimeEnd={state.selectedTimeEnd}
					onTimeStartChange={state.setSelectedTimeStart}
					onTimeEndChange={state.setSelectedTimeEnd}
					weekStartDay={currentUser?.weekStartDay ?? "sunday"}
					hideTimeControls={isEditMode}
				/>
				<FunctionPanel
					placeId={placeId ?? ""}
					spaceTemplates={d.spaceTemplates}
					iconTemplates={d.iconTemplates}
					objectTemplates={d.objectTemplates}
					spaceTypes={d.spaceTypes}
					onBackgroundImageUploaded={handleBackgroundImageUploaded}
					onBackgroundImageRemoved={() => {
						queryClient.invalidateQueries({ queryKey: ["trace", placeId] });
						patchDraft({ pictureTransform: null, pictureVisible: true });
					}}
					onBackgroundScaleChange={(scale) => {
						editDraft(
							(doc) => ({
								...doc,
								pictureTransform: { ...(doc.pictureTransform ?? { x: 0, y: 0 }), scale },
							}),
							"picture",
						);
					}}
					onBackgroundOffsetChange={(axis, value) => {
						editDraft(
							(doc) => ({
								...doc,
								pictureTransform: {
									...(doc.pictureTransform ?? { x: 0, y: 0, scale: 1 }),
									[axis]: value,
								},
							}),
							"picture",
						);
					}}
					backgroundImageUrl={backgroundImage.url}
					backgroundImageTransform={backgroundImage.transform}
					floorTextureKey={floorTextureKey}
					onFloorTextureChange={(key) => editDraft({ floorTextureKey: key })}
					mapOrientation={mapOrientation}
					onRotateMap={(turn) => editDraft((doc) => rotateMap(doc, turn))}
					floorVisible={floorVisible}
					onToggleFloorVisibility={handleToggleFloorVisibility}
					floorplanVisible={backgroundImage.visible}
					onToggleFloorplanVisibility={handleToggleFloorplanVisibility}
				/>
			</div>

			{/* Edit button (viewer mode only; editing is desktop-only — hidden below sm) */}
			{!isEditMode && canEditMaps && (
				<div className="max-sm:hidden">
					<EditButton onClick={handleEnterEditMode} />
				</div>
			)}

			{/* Edit drawer (slides up from bottom) */}
			<EditDrawer
				onExitEdit={admin.requestSave}
				hasFloorplan={backgroundImage.url !== null}
				floorplanVisible={backgroundImage.visible}
				onToggleFloorplanVisibility={handleToggleFloorplanVisibility}
				floorVisible={floorVisible}
				onToggleFloorVisibility={handleToggleFloorVisibility}
			/>

			{/* Detail panel (right, when entity selected) — hidden while a
			    reservation is being viewed so the reservation panel can take
			    over the same right-column slot. */}
			{!res.selectedReservation && (
				<div
					className={cn(
						// Mobile: the timeline sheet is the single booking surface for a
						// reservable space — don't stack the detail panel behind it.
						!isEditMode && res.timelinePanelOpen && "max-sm:hidden",
					)}
				>
					<DetailPanel
						isEditMode={isEditMode}
						spaces={d.spaces}
						spaceVisuals={d.spaceVisuals}
						spaceTypes={d.spaceTypes}
						icons={d.icons}
						objects={d.objects}
						iconTemplates={d.iconTemplates}
						objectTemplates={d.objectTemplates}
						spaceAvailability={d.spaceAvailability}
						restrictionLabels={d.restrictionLabels}
						resolvedPolicy={resolvedPolicy}
						buildingPolicy={buildingPolicy}
						spaceScheduleInfo={d.spaceScheduleInfo}
						spaceSlotUsage={d.spaceSlotUsage}
						spaceSlotHolders={d.spaceSlotHolders}
						timezone={d.siteTimezone}
						onClose={sel.handleClearSelection}
						onDelete={(id, type) => {
							if (type === "space") admin.handleDeleteSpace(id);
							else if (type === "icon") admin.handleDeleteIcon(id);
							else if (type === "object") admin.handleDeleteObject(id);
						}}
					/>
				</div>
			)}

			{/* Reservation detail panel (right, when a reservation is clicked
			    in the timeline). Replaces the space DetailPanel above so the
			    user can flip between space details and a single reservation. */}
			{!isEditMode &&
				res.selectedReservation &&
				sel.selectedSpace &&
				(() => {
					const space = sel.selectedSpace;
					const spaceType = d.spaceTypes.find((t) => t._id === space.space_type_id) ?? null;
					return (
						<div {...DETAIL_PANEL_SHELL}>
							<ReservationDetailPanel
								reservation={res.selectedReservation}
								space={space}
								spaceType={spaceType}
								currentUserId={currentUser?.id}
								isAdmin={hasPermission("manage_reservations")}
								onBack={res.handleBackFromReservation}
								onCheckIn={res.handleCheckIn}
								onCheckOut={res.handleCheckOut}
								onEdit={edit.startEdit}
								onCancel={res.handleCancelReservation}
								buildingName={d.buildingInfo?.name ?? ""}
								buildingId={d.buildingInfo?._id ?? ""}
								floorName={d.floorInfo?.name ?? d.place.name}
								floorId={placeId ?? ""}
							/>
						</div>
					);
				})()}

			{/* Space details panel (single space selected in admin mode — including
			    Meeting Room / Office / Area of Interest spaces, which surface the
			    "Edit Area Shape" affordance via SpaceEditPanel itself). */}
			{isEditMode &&
				selectionState.type === "entities" &&
				selectionState.itemType === "space" &&
				selectionState.ids.length === 1 &&
				(() => {
					const space = d.spaces.find((s) => s._id === selectionState.ids[0]);
					if (!space) return null;
					const spaceType = d.spaceTypes.find((t) => t._id === space.space_type_id);
					const spaceVisual = d.spaceVisuals.find((v) => v.spaceId === space._id);
					return (
						<div {...DETAIL_PANEL_SHELL}>
							<SpaceEditPanel
								space={space}
								spaceType={spaceType}
								placeId={placeId}
								onClose={() => useSelectionStore.getState().clearSelection()}
								onDelete={admin.handleDeleteSpace}
								spaceVisual={spaceVisual}
								template={spaceVisual ? d.spaceTemplates.get(spaceVisual.templateId) : undefined}
								metrics={d.metrics}
								onSizeChange={admin.handleSizeChange}
								labelUnderIconSize={zoneIconSizeOf(space._id)}
							/>
						</div>
					);
				})()}

			{/* Label details panel (drilled into a space's label in admin mode) */}
			{isEditMode &&
				selectionState.type === "entityLabel" &&
				selectionState.parentKind === "space" &&
				(() => {
					const space = d.spaces.find((s) => s._id === selectionState.id);
					if (!space) return null;
					const spaceType = d.spaceTypes.find((t) => t._id === space.space_type_id) ?? null;
					return (
						<div {...DETAIL_PANEL_SHELL}>
							<LabelDetailsPanel
								space={space}
								spaceType={spaceType}
								spaceVisual={d.spaceVisuals.find((v) => v.spaceId === space._id)}
								metrics={d.metrics}
								labelUnderIconSize={zoneIconSizeOf(space._id)}
							/>
						</div>
					);
				})()}

			{/* Icon details panel (single icon selected in admin mode; stays open
			    while drilled into the icon's name label) */}
			{isEditMode &&
				((selectionState.type === "entities" &&
					selectionState.itemType === "icon" &&
					selectionState.ids.length === 1) ||
					(selectionState.type === "entityLabel" && selectionState.parentKind === "icon")) &&
				(() => {
					const selectedIconId =
						selectionState.type === "entities" ? selectionState.ids[0] : selectionState.id;
					const icon = d.icons.find((i) => i.id === selectedIconId);
					if (!icon) return null;
					const template = icon.templateId ? d.iconTemplates.get(icon.templateId) : undefined;
					return (
						<div {...DETAIL_PANEL_SHELL}>
							<IconEditPanel
								icon={icon}
								template={template}
								onClose={() => useSelectionStore.getState().clearSelection()}
								onDelete={admin.handleDeleteIcon}
								metrics={d.metrics}
								onSizeChange={admin.handleSizeChange}
								onUpdateLabelSettings={handleUpdateIconLabelSettings}
							/>
						</div>
					);
				})()}

			{/* Filler details panel (single wall-filler selected in admin mode) */}
			{isEditMode &&
				selectionState.type === "entities" &&
				selectionState.itemType === "filler" &&
				selectionState.ids.length === 1 && (
					<div {...DETAIL_PANEL_SHELL}>
						<FillerEditPanel
							fillerId={selectionState.ids[0]}
							onClose={() => useSelectionStore.getState().clearSelection()}
						/>
					</div>
				)}

			{/* Object details panel (single object selected in admin mode) */}
			{isEditMode &&
				selectionState.type === "entities" &&
				selectionState.itemType === "object" &&
				selectionState.ids.length === 1 &&
				(() => {
					const object = d.objects.find((o) => o.id === selectionState.ids[0]);
					if (!object) return null;
					const template = object.templateId ? d.objectTemplates.get(object.templateId) : undefined;
					return (
						<div {...DETAIL_PANEL_SHELL}>
							<ObjectEditPanel
								object={object}
								template={template}
								objectTemplates={d.objectTemplates}
								onClose={() => useSelectionStore.getState().clearSelection()}
								onDelete={admin.handleDeleteObject}
								metrics={d.metrics}
								onSizeChange={admin.handleSizeChange}
								onVariantChange={admin.handleChangeObjectVariant}
								linkedSpace={
									object.linkedSpaceId
										? d.spaces.find((s) => s._id === object.linkedSpaceId)
										: undefined
								}
								spotType={d.spaceTypes.find((t) => t.category === "spot")}
							/>
						</div>
					);
				})()}

			{/* Label details panel (single text label selected in admin mode) */}
			{isEditMode &&
				selectionState.type === "entities" &&
				selectionState.itemType === "label" &&
				selectionState.ids.length === 1 &&
				(() => {
					const label = d.labels.find((l) => l.id === selectionState.ids[0]);
					if (!label) return null;
					return (
						<div {...DETAIL_PANEL_SHELL}>
							<LabelEditPanel
								label={label}
								onClose={() => useSelectionStore.getState().clearSelection()}
								onDelete={admin.handleDeleteLabel}
							/>
						</div>
					);
				})()}

			{/* Multi-select details panel (2+ entities of the same type).
			    Tighter max-h than the single-entity panels — the EditDrawer
			    sits at the bottom (~130px tall) and the multi-select panel
			    has more content than the single panels. 16rem reserve =
			    drawer height + comfortable gap. */}
			{isEditMode && selectionState.type === "entities" && selectionState.ids.length > 1 && (
				<div {...DETAIL_PANEL_SHELL}>
					<MultiSelectDetailPanel
						selectedIds={selectionState.ids}
						selectionType={selectionState.itemType}
						spaces={d.spaces}
						spaceVisuals={d.spaceVisuals}
						icons={d.icons}
						objects={d.objects}
						spaceTypes={d.spaceTypes}
						objectTemplates={d.objectTemplates}
						onBatchObjectTheme={admin.handleBatchObjectTheme}
						onBatchObjectVariant={admin.handleBatchObjectVariant}
						onClearSelection={() => useSelectionStore.getState().clearSelection()}
						onAlign={admin.handleAlign}
						onDistribute={admin.handleDistribute}
						onBatchRotation={admin.handleBatchRotation}
						onDeleteAll={() => admin.handleDeleteBatch(selectionState.itemType, selectionState.ids)}
					/>
				</div>
			)}

			{/* Door details panel (single door selected in admin mode) */}
			{isEditMode && selectionState.type === "door" && (
				<div {...DETAIL_PANEL_SHELL}>
					<DoorEditPanel
						doorId={selectionState.doorId}
						onClose={() => useSelectionStore.getState().clearSelection()}
					/>
				</div>
			)}

			{isEditMode && selectionState.type === "drawn" && (
				<div {...DETAIL_PANEL_SHELL}>
					{selectionState.kind === "rect" ? (
						<RectEditPanel
							id={selectionState.id}
							onClose={() => useSelectionStore.getState().clearSelection()}
						/>
					) : (
						<StairEditPanel
							id={selectionState.id}
							onClose={() => useSelectionStore.getState().clearSelection()}
						/>
					)}
				</div>
			)}

			{/* Check-in due NOW — floating banner (viewer mode only, and only
			    when the due space is on THIS floor). Sits just below the
			    MapOptionsBar; when the non-working banner pushes the options
			    bar down, this drops with it. */}
			{!isEditMode && (
				<div
					className={cn(
						"absolute left-1/2 -translate-x-1/2 z-20 w-[min(560px,calc(100vw-2rem))] max-sm:hidden",
						isNonWorking ? "top-[224px]" : "top-[140px]",
					)}
				>
					<CheckInBanner variant="floating" placeId={placeId} />
				</div>
			)}

			{/* Non-working day banner */}
			{isNonWorking && (
				<div className="absolute top-[84px] left-1/2 -translate-x-1/2 z-20">
					<NonWorkingDayBanner
						dayOfWeek={state.selectedDateObj.getDay()}
						siteName={d.siteData?.name}
						onGoToWorkingDay={handleGoToNextWorkingDay}
					/>
				</div>
			)}

			{/* Object-name dwell tooltip — object name after ≥1s hover on a floor
			    object (viewer mode only; useObjectHover is inert in edit mode).
			    Same pill as the group-dot tooltip, positioned above the pointer. */}
			{!isEditMode && !isCoarsePointer && objectNameTooltip && hoveredObjectName && (
				<div
					className="fixed z-50 pointer-events-none"
					style={{ left: objectNameTooltip.x + 10, top: objectNameTooltip.y - 34 }}
				>
					<div className="bg-gray-900 text-gray-50 text-xs font-medium rounded-lg px-2.5 py-1.5 shadow-lg">
						{hoveredObjectName}
					</div>
				</div>
			)}

			{/* Group-dot dwell tooltip — group name after ≥1s hover on the colored
			    tag. Renders in BOTH viewer and edit mode (unlike the space
			    tooltip), positioned just above the pointer. */}
			{!isCoarsePointer && groupDotTooltip && groupDotGroup && (
				<div
					className="fixed z-50 pointer-events-none"
					style={{ left: groupDotTooltip.x + 10, top: groupDotTooltip.y - 34 }}
				>
					<div className="flex items-center gap-1.5 bg-gray-900 text-gray-50 text-xs font-medium rounded-lg px-2.5 py-1.5 shadow-lg">
						<span
							className="w-2 h-2 rounded-full shrink-0"
							style={{ backgroundColor: groupDotGroup.color ?? "#8a8680" }}
						/>
						{groupDotGroup.name}
					</div>
				</div>
			)}

			{/* Overlays (tooltip + timeline) */}
			<MapViewerOverlays
				isEditMode={isEditMode}
				hoveredSpace={hoveredDetails.hoveredSpace}
				hoveredSpaceAvailability={hoveredDetails.hoveredSpaceAvailability ?? null}
				hoveredSpaceActiveReservation={hoveredDetails.hoveredSpaceActiveReservation}
				hoveredSpaceScheduleInfo={hoveredDetails.hoveredSpaceScheduleInfo ?? null}
				hoveredSpaceIsArea={hoveredDetails.hoveredSpaceIsArea}
				hoveredSpaceRestrictionLabel={
					hoveredDetails.hoveredSpace
						? (d.restrictionLabels.get(hoveredDetails.hoveredSpace._id) ?? null)
						: null
				}
				siteTimezone={d.siteTimezone}
				mousePosition={state.mousePosition}
				hoveredSpaceId={state.hoveredSpaceId}
				selectedSpaceId={sel.selectedSpaceId}
				timelinePanelOpen={res.timelinePanelOpen}
				selectedSpace={sel.selectedSpace}
				selectedSpaceType={sel.selectedSpaceType}
				selectedSpaceReservations={sel.selectedSpaceReservations}
				selectedSpaceAvailability={
					sel.selectedSpace ? (d.spaceAvailability.get(sel.selectedSpace._id) ?? null) : null
				}
				selectedSpaceOpenSlots={
					sel.selectedSpace && (state.viewMode === "live" || state.selectedTimeStart)
						? d.spaceSlotUsage.get(sel.selectedSpace._id)?.open
						: undefined
				}
				selectedDate={state.selectedDate}
				onTimelineDateChange={res.handleTimelineDateChange}
				workingHoursConfig={d.workingHoursConfig}
				currentUserId={currentUser?.id}
				viewMode={state.viewMode}
				onCloseTimeline={res.handleCloseTimeline}
				onOpenTimeline={() => res.setTimelinePanelOpen(true)}
				onTimelineReserve={handleTimelineReserve}
				onSelectReservation={res.handleSelectReservation}
				timelineCheckInWindowMinutes={resolvedPolicy?.check_in_window_minutes}
				onTimelineCheckIn={res.handleCheckIn}
				totalFloorReservations={d.reservations.length}
			/>

			{/* Reservation Modal */}
			{res.spaceToReserve && (
				<ReservationModal
					space={res.spaceToReserve}
					spaceType={sel.selectedSpaceType}
					policy={resolvedPolicy}
					selectedDate={state.selectedDate}
					isOpen={res.reservationModalOpen}
					onClose={res.handleCloseReservationModal}
					onSuccess={res.handleReservationSuccess}
					prefillStartTime={res.prefillStartTime}
					prefillEndTime={res.prefillEndTime}
					prefillDate={res.prefillDate}
					prefillIsAllDay={res.prefillIsAllDay}
					workingHoursConfig={d.workingHoursConfig}
					weekStartDay={currentUser?.weekStartDay ?? "sunday"}
				/>
			)}

			{/* All other modals */}
			<MapViewerModals
				checkoutConfirmOpen={res.checkoutConfirmOpen}
				checkoutLoading={res.checkoutLoading}
				onCancelCheckout={res.handleCancelCheckout}
				onConfirmCheckout={res.handleConfirmCheckout}
				editingReservation={edit.editingReservation}
				isEditModalOpen={edit.isEditModalOpen}
				onCloseEdit={edit.closeAll}
				onEditSave={edit.handleEditSave}
				isEditLoading={edit.isLoading}
				siteTimezone={siteTimezone}
				workingHoursConfig={d.workingHoursConfig}
			/>

			{/* Per-feature help card — opens when a FeatureHelpIcon is clicked
			    inside any FunctionPanel. */}
			<FeatureHelpCard />

			{/* Save Map, and leaving the builder with unsaved changes. */}
			<SaveMapDialog
				dialog={admin.dialog}
				onSave={admin.confirmSave}
				onDiscard={admin.discard}
				onKeepEditing={handleKeepEditing}
			/>

			<NewMapDialog
				isOpen={admin.newMapPrompt && !admin.dialog}
				placeId={placeId ?? ""}
				onBackgroundImageUploaded={handleBackgroundImageUploaded}
				onClose={admin.dismissNewMapPrompt}
			/>

			{/* Edge type right-click context menu */}
			{edgeContextMenu && (
				<>
					{/* biome-ignore lint/a11y/useKeyWithClickEvents: backdrop dismiss */}
					<div className="fixed inset-0 z-40" onClick={() => setEdgeContextMenu(null)} />
					<div
						className="fixed z-50 bg-white rounded-xl shadow-lg border border-gray-100 py-1 min-w-[160px]"
						style={{
							left: edgeContextMenu.x,
							top: edgeContextMenu.y,
						}}
					>
						<button
							type="button"
							className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 transition-colors"
							onClick={() => handleSetEdgeType("exterior")}
						>
							{(() => {
								const edge = getDraft().foundation?.edges.find(
									(e) => e.id === edgeContextMenu.edgeId,
								);
								return edge?.type === "exterior" ? (
									<span className="text-pop-600">&#10003;</span>
								) : (
									<span className="w-4" />
								);
							})()}
							Exterior Wall
						</button>
						<button
							type="button"
							className="w-full flex items-center gap-2 px-3 py-2 text-sm hover:bg-gray-50 transition-colors"
							onClick={() => handleSetEdgeType("interior")}
						>
							{(() => {
								const edge = getDraft().foundation?.edges.find(
									(e) => e.id === edgeContextMenu.edgeId,
								);
								return edge?.type === "interior" ? (
									<span className="text-pop-600">&#10003;</span>
								) : (
									<span className="w-4" />
								);
							})()}
							Interior Wall
						</button>
					</div>
				</>
			)}
		</div>
	);
}
