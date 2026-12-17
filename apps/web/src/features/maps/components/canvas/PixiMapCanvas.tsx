import { EmptyState } from "@/components/feedback/EmptyState";
import { DEFAULT_MAP_METRICS, type FoundationNode, type MapMetrics } from "@app/map-core";
import { entitySize } from "./pixi/entity-size";
import type { IconTemplate, ObjectTemplate, SpaceVisualObject, Trace } from "@/lib/api";
import type { EditableSection } from "@app/map-core";
import { Map as MapIcon } from "lucide-react";
import type * as PIXI from "pixi.js";
import { forwardRef, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useFoundationVertexEditing } from "../../hooks/useFoundationVertexEditing";
import { useSectionFillTool } from "../../hooks/useSectionFillTool";
import { useSectionPenTool } from "../../hooks/useSectionPenTool";
import { useSectionVertexEditing } from "../../hooks/useSectionVertexEditing";
import { useAdminCanvasStore } from "../../store/admin-canvas-store";
import type { SectionTool } from "../../store/section-edit-store";
import { useSelectionStore } from "../../store/selection-store";
import { LabelTextEditor } from "./LabelTextEditor";
import type {
	DoorInstance,
	DuplicateEntityData,
	IconInstance,
	LabelInstance,
	MapOrientation,
	ObjectInstance,
	SectionWithSpace,
	SpaceAvailabilityStatus,
	SpaceScheduleInfo,
	SpaceVisualInstance,
} from "../../types";
import type { RenderCallbacks } from "./pixi/canvas-rendering";
import {
	containerCache as iconContainerCache,
	iconLabelOffsetPreviewOverrides,
	positionOverrides as iconPositionOverrides,
} from "./pixi/renderers/icons/state";
import { positionOverrides as labelPositionOverrides } from "./pixi/renderers/labels/state";
import { positionOverrides as objectPositionOverrides } from "./pixi/renderers/objects/state";
import {
	labelOffsetPreviewOverrides,
	containerCache as spaceContainerCache,
	positionOverrides as spacePositionOverrides,
} from "./pixi/renderers/spaces/state";
import { useCanvasCamera } from "./pixi/hooks/useCanvasCamera";
import { useCanvasDrag } from "./pixi/hooks/useCanvasDrag";
import { useCanvasInteraction } from "./pixi/hooks/useCanvasInteraction";
import { useCanvasRendering } from "./pixi/hooks/useCanvasRendering";
import { useContentBounds } from "./pixi/hooks/useContentBounds";
import { useDoorInteraction } from "./pixi/hooks/useDoorInteraction";
import { useDrawnInteraction } from "./pixi/hooks/useDrawnInteraction";
import { useWindowInteraction } from "./pixi/hooks/useWindowInteraction";
import { useLayerVisibility } from "./pixi/hooks/useLayerVisibility";
import { useMarqueeSelection } from "./pixi/hooks/useMarqueeSelection";
import { useObjectHover } from "./pixi/hooks/useObjectHover";
import { usePixiApp } from "./pixi/hooks/usePixiApp";
import { useToolCursor } from "./pixi/hooks/useToolCursor";
import type { PixiLayers } from "./pixi/setup";
import type { SpacePortraitData } from "./pixi/utils/portrait-renderer";

/** Admin-only props grouped to reduce the main props interface */
export interface AdminConfig {
	previewVersion?: number;
	onPositionChange?: (
		resourceId: string,
		position: {
			x: number;
			y: number;
			rotation?: number;
			width?: number;
			height?: number;
		},
	) => void;
	onGroupPositionChange?: (positions: Array<{ id: string; x: number; y: number }>) => void;
	onCreateFromTemplate?: (
		templateId: string,
		resourceType: "space" | "icon" | "object",
		position: { x: number; y: number },
	) => void;
	/** A desk, object or icon was resized with its handle. */
	onSizeChange?: (id: string, size: { width: number; height: number }) => void;
	onDuplicateEntity?: (
		entityType: "space" | "icon" | "object",
		sourceData: DuplicateEntityData,
		dropPosition: { x: number; y: number },
	) => Promise<void>;
	onDuplicateBatch?: (
		items: Array<{
			entityType: "space" | "icon" | "object";
			sourceData: DuplicateEntityData;
			dropPosition: { x: number; y: number };
		}>,
	) => Promise<void>;
	/** Create a standalone text label at a world position (Labels tool). */
	onCreateLabel?: (text: string, position: { x: number; y: number }) => Promise<string | null>;
	/** Update a label's text (inline re-edit). */
	onUpdateLabel?: (labelId: string, updates: { text?: string }) => void;
	/** Update a SPACE's label text (inline edit via double-click on the desk label). */
	onUpdateSpaceLabel?: (spaceId: string, text: string) => void;
	/** Rename an ICON via its inline name-label editor (dblclick / Enter). */
	onUpdateIconName?: (iconId: string, name: string) => void;
	editableSections?: EditableSection[];
	editingSectionId?: string | null;
	selectedVertexIds?: Set<string>;
	activeSectionTool?: SectionTool | import("../../store/admin-canvas-store").CanvasTool;
	isDrawingSection?: boolean;
	drawingPoints?: [number, number][];
	onSectionCreated?: (sectionId: string) => void;
	foundationEditMode?: boolean;
	foundationData?: FoundationNode | null;
	foundationSelectedVertexIds?: Set<string>;
	foundationActiveVertexId?: string | null;
	foundationMergeTargetId?: string | null;
	doorEditMode?: boolean;
	editingDoors?: Map<string, import("@app/map-core").DoorInstance>;
	selectedDoorId?: string | null;
	editingDoorColor?: string;
	windowEditMode?: boolean;
	editingWindows?: Map<string, import("@app/map-core").WindowInstance>;
	selectedWindowId?: string | null;
	backgroundImage?: import("./pixi/renderers/background-image").BackgroundImageState | null;
	/** Marquee selection for entities: set multiple items as selected */
	onMarqueeEntitySelect?: (ids: string[], type: "space" | "icon" | "object") => void;
	/** Right-click on a foundation edge (for type toggling context menu) */
	onEdgeRightClick?: (edgeId: string, clientX: number, clientY: number) => void;
}

export interface PixiMapCanvasProps {
	trace: Trace | null;
	sections: SectionWithSpace[];
	icons: IconInstance[];
	objects: ObjectInstance[];
	labels: LabelInstance[];
	doors?: DoorInstance[];
	windows?: import("@app/map-core").WindowInstance[];
	doorColor?: string;
	/** Size rules of the floor, built from its trace. */
	metrics?: MapMetrics;
	/** Stairs and counters, drawn from map-core shapes. */
	stairs?: import("@app/map-core").StairInstance[];
	rects?: import("@app/map-core").RectInstance[];
	/** Foundation graph for wall rendering */
	foundation?: FoundationNode | null;
	/** Pre-computed floor polygon for floor fill and shadows */
	floorPolygon?: Array<{ x: number; y: number }> | null;
	iconTemplates: Map<string, IconTemplate>;
	objectTemplates: Map<string, ObjectTemplate>;
	spaceVisuals: SpaceVisualInstance[];
	spaceTemplates: Map<string, SpaceVisualObject>;
	spaceAvailability: Map<string, SpaceAvailabilityStatus>;
	/** Map of spaceId -> forward-looking schedule info (booked-all-day, next free, etc.) */
	spaceScheduleInfo: Map<string, SpaceScheduleInfo>;
	/** Map of spaceId -> space-group color (for coloring baseVisual rect) */
	groupColors: Map<string, string>;
	/** Map of spaceId -> portrait data (avatars, status for composite rendering) */
	spacePortraitData: Map<string, SpacePortraitData>;
	selectedSectionId: string | null;
	selectedSpaceId: string | null;
	/** Array of selected space IDs for multi-select (admin mode) */
	selectedSpaceIds?: string[];
	selectedVisualId: string | null;
	/** Array of selected visual IDs for multi-select (admin mode) - icons/objects */
	selectedVisualIds?: string[];
	hoveredVisualId: string | null;
	onSelectSection: (sectionId: string | null) => void;
	/** Space selection callback - addToSelection flag for Ctrl+click multi-select */
	onSelectSpace: (spaceId: string | null, addToSelection?: boolean) => void;
	/** Visual selection callback - addToSelection flag for Ctrl+click multi-select */
	onSelectVisual: (poiId: string | null, addToSelection?: boolean) => void;
	onHoverVisual: (poiId: string | null) => void;
	/** Callback when hovering over a space (for tooltip). Uses event delegation. */
	onHoverSpace: (spaceId: string | null, mousePosition: { x: number; y: number } | null) => void;
	/** Group-dot dwell hover — fires after ≥1s on the colored group tag */
	onHoverGroupDot?: (
		spaceId: string | null,
		mousePosition: { x: number; y: number } | null,
	) => void;
	/** Object-name dwell hover (viewer mode) — fires after ≥1s hovering an object */
	onHoverObjectName?: (
		objectId: string | null,
		mousePosition: { x: number; y: number } | null,
	) => void;
	floorName: string;
	/** Global map orientation (0=N, 90=E, 180=S, 270=W) - rotates entire viewport */
	mapOrientation?: MapOrientation;
	/** Admin mode enables drag-and-drop editing of positions */
	isEditMode?: boolean;
	/** Skip initial centering - used when parent will handle initial camera position (e.g., highlight zoom) */
	skipInitialCenter?: boolean;
	/** When true (and we have working hours), the dynamic sun-shadow layer renders. */
	isLiveMode?: boolean;
	/** Working hours used to compute workday progress for the sun's arc. */
	workingHoursConfig?: import("@/lib/api").WorkingHoursConfig;
	/** Live floor texture key (overrides trace.floor_texture_key for preview before save) */
	floorTextureKey?: string | null;
	/** Background floorplan image (renders in both viewer and admin mode) */
	backgroundImage?: import("./pixi/renderers/background-image").BackgroundImageState | null;
	/** Whether the floor polygon layer is visible (persisted via trace).
	 * When false, the floor layer is hidden in both admin and viewer modes. */
	floorVisible?: boolean;
	/** Admin-only configuration (callbacks, editing state, foundation data) */
	adminConfig?: AdminConfig;
}

export interface PixiMapCanvasRef {
	panTo: (x: number, y: number, duration?: number) => void;
	/** Fit content into the area left free by `insets`. Returns the
	 * computed target scale, or `null` if the canvas wasn't ready (PIXI app
	 * still initializing). Callers can retry until they get a non-null result. */
	fitToContent: (
		padding?: number,
		duration?: number,
		insets?: import("../../lib/fit-insets").FitInsets,
	) => number | null;
	/** Pan and zoom to focus on a specific space/area. Returns false while
	 * PIXI is still initializing — callers can retry until true. */
	panToSpace: (
		worldX: number,
		worldY: number,
		width: number,
		height: number,
		targetZoom?: number,
		duration?: number,
	) => boolean;
	zoomIn: () => void;
	zoomOut: () => void;
	/** Drive zoom from a slider — clamped to the camera's scale bounds. */
	setZoom: (scale: number) => void;
	getZoom: () => number;
	/** Last scale produced by fitToContent — used to anchor "100% = fit". */
	getFitScale: () => number | null;
	/** Open the inline label editor for a selected label (Enter-to-edit).
	 * Returns false when the target can't be resolved (e.g. multi-line space
	 * label, missing entity) so callers can fall back gracefully. */
	openLabelEditor: (target: { parentKind: "space" | "icon" | "free"; id: string }) => boolean;
}

/**
 * PixiMapCanvas - WebGL-accelerated map canvas using PixiJS
 *
 * Replaces MapGridCanvas for better performance with large floor plans.
 * Supports pan/zoom, interactive sections, space visuals, icons, and objects.
 */
// Stable empty arrays to prevent reference churn when props are undefined
const EMPTY_DRAWING_POINTS: [number, number][] = [];

export const PixiMapCanvas = forwardRef<PixiMapCanvasRef, PixiMapCanvasProps>(
	function PixiMapCanvas(props, ref) {
		const {
			trace,
			sections,
			icons,
			objects,
			labels,
			doors = [],
			windows = [],
			doorColor = "#DAA14A",
			metrics = DEFAULT_MAP_METRICS,
			stairs,
			rects,
			foundation,
			floorPolygon,
			iconTemplates,
			objectTemplates,
			spaceVisuals,
			spaceTemplates,
			spaceAvailability,
			spaceScheduleInfo,
			groupColors,
			spacePortraitData,
			selectedSectionId,
			selectedSpaceId,
			selectedSpaceIds = [],
			selectedVisualId,
			selectedVisualIds = [],
			hoveredVisualId,
			onSelectSection,
			onSelectSpace,
			onSelectVisual,
			onHoverVisual,
			onHoverSpace,
			onHoverGroupDot,
			onHoverObjectName,
			floorName,
			mapOrientation = 0,
			isEditMode = false,
			isLiveMode = false,
			workingHoursConfig,
			skipInitialCenter = false,
			backgroundImage: propBackgroundImage,
			floorVisible = true,
			adminConfig,
		} = props;

		// Destructure admin config with defaults
		const {
			previewVersion = 0,
			onPositionChange,
			onGroupPositionChange,
			onCreateFromTemplate,

			onSizeChange,
			onDuplicateEntity,
			onDuplicateBatch,
			onCreateLabel,
			onUpdateLabel,
			onUpdateSpaceLabel,
			onUpdateIconName,
			editableSections,
			editingSectionId,
			selectedVertexIds,
			activeSectionTool = "select",
			isDrawingSection = false,
			drawingPoints = EMPTY_DRAWING_POINTS,
			onSectionCreated,
			foundationEditMode = false,
			foundationData,
			foundationSelectedVertexIds,
			foundationActiveVertexId,
			foundationMergeTargetId,
			doorEditMode = false,
			editingDoors,
			selectedDoorId: adminSelectedDoorId,
			editingDoorColor,
			windowEditMode = false,
			editingWindows,
			selectedWindowId: adminSelectedWindowId,
			backgroundImage: adminBackgroundImage,
		} = adminConfig ?? {};

		// Use admin state when in admin mode (has live transform), otherwise top-level prop
		const resolvedBackgroundImage = adminBackgroundImage ?? propBackgroundImage ?? null;

		// ─── Resolve doors: use editing store data when in admin mode ────

		const resolvedDoors = useMemo((): DoorInstance[] => {
			if (!editingDoors) {
				return doors;
			}
			return Array.from(editingDoors.values());
		}, [editingDoors, doors]);

		const resolvedDoorColor = editingDoorColor ?? doorColor;

		const resolvedWindows = useMemo(() => {
			if (!editingWindows) {
				return windows ?? [];
			}
			return Array.from(editingWindows.values());
		}, [editingWindows, windows]);

		// ─── Shared Refs ────────────────────────────────────────────────────

		const containerRef = useRef<HTMLDivElement>(null);
		const appRef = useRef<PIXI.Application | null>(null);
		const viewportRef = useRef<PIXI.Container | null>(null);
		const layersRef = useRef<PixiLayers | null>(null);
		const panAnimationRef = useRef<number>(0);
		const marqueeRef = useRef<HTMLDivElement>(null);

		// Whether the pointer is genuinely over the canvas div rather than a
		// floating DOM overlay (detail panel, function panel, drawer…). PIXI's
		// event system listens for pointer MOVES at the window level, so it
		// keeps hit-testing (and hover-firing) map objects underneath overlays
		// — the hover callbacks below gate on this flag so a desk/office behind
		// the detail panel can't pop its tooltip while you're on the panel.
		const pointerOverCanvasRef = useRef(false);

		// Fix #5: Single allocation for callbacksRef (assign once per render, no double-init)
		const callbacksRef = useRef<RenderCallbacks>(undefined as unknown as RenderCallbacks);
		callbacksRef.current = {
			onSelectSection,
			onSelectSpace,
			onSelectVisual,
			onHoverVisual: (poiId) => onHoverVisual(pointerOverCanvasRef.current ? poiId : null),
			onHoverSpace: (spaceId, mousePosition) => {
				if (pointerOverCanvasRef.current) onHoverSpace(spaceId, mousePosition);
				else onHoverSpace(null, null);
			},
			onHoverGroupDot: onHoverGroupDot
				? (spaceId, mousePosition) => {
						if (pointerOverCanvasRef.current) onHoverGroupDot(spaceId, mousePosition);
						else onHoverGroupDot(null, null);
					}
				: undefined,
			onPositionChange,
			onGroupPositionChange,
			onCreateFromTemplate,

			onSizeChange,
			onDuplicateEntity,
			onDuplicateBatch,
			onDoorHover: (_doorId: string | null) => {
				// Hover state is handled visually inside the renderer
			},
			onDoorSelect: (doorId: string) => {
				useSelectionStore.getState().select({ type: "door", doorId });
			},
		};

		// CRITICAL: Store isEditMode in a ref so event handler closures can read current value
		const isEditModeRef = useRef(isEditMode);
		isEditModeRef.current = isEditMode;

		// ─── Hook 1: Content Bounds ─────────────────────────────────────────

		const { contentX, contentY, contentWidth, contentHeight, contentBoundsRef, getViewportBounds } =
			useContentBounds({
				trace,
				foundation: foundation ?? null,
				sections,
				spaceVisuals,
				icons,
				objects,
				spaceTemplates,
				iconTemplates,
				objectTemplates,
				backgroundImage: resolvedBackgroundImage,
				appRef,
				viewportRef,
			});

		// ─── Hook 2: PixiJS App Lifecycle ───────────────────────────────────

		const { renderKey, webglError } = usePixiApp({
			containerRef,
			appRef,
			viewportRef,
			layersRef,
			panAnimationRef,
			hasTrace: !!trace || isEditMode,
			isEditMode,
			callbacksRef,
		});

		// ─── Hook 3: Drag Interaction ───────────────────────────────────────

		useCanvasDrag({
			containerRef,
			viewportRef,
			isEditModeRef,
			contentBoundsRef,
			callbacksRef,
		});

		// ─── Hook 3.1: Viewer-mode object hover (ring + dwell name popup) ──
		useObjectHover({
			appRef,
			viewportRef,
			objects,
			objectTemplates,
			isEditMode,
			renderKey,
			onHoverObjectName,
		});

		// Dev-only debug handle: lets e2e diagnostics and manual console work
		// convert world↔screen and inspect edit-store state without prod cost.
		useEffect(() => {
			if (!import.meta.env.DEV) return;
			let cancelled = false;
			import("../../store/section-edit-store").then((mod) => {
				if (cancelled) return;
				(window as unknown as Record<string, unknown>).__mapDebug = {
					appRef,
					viewportRef,
					sectionEditStore: mod.useSectionEditStore,
					selectionStore: useSelectionStore,
					adminCanvasStore: useAdminCanvasStore,
				};
			});
			return () => {
				cancelled = true;
				(window as unknown as Record<string, unknown>).__mapDebug = undefined;
			};
		}, []);

		// ─── Hook 3.5: Vertex Editing ──────────────────────────────────────

		const getWorldPosition = useCallback((clientX: number, clientY: number) => {
			const app = appRef.current;
			const viewport = viewportRef.current;
			if (!app || !viewport) return null;

			const canvas = app.canvas as HTMLCanvasElement;
			const rect = canvas.getBoundingClientRect();
			const screenX = clientX - rect.left;
			const screenY = clientY - rect.top;

			// Use PixiJS coordinate conversion (handles pan, zoom, rotation)
			const worldPoint = viewport.toLocal({ x: screenX, y: screenY });
			return { x: worldPoint.x, y: worldPoint.y };
		}, []);

		const getScale = useCallback(() => {
			return viewportRef.current?.scale.x ?? 1;
		}, []);

		// ─── Inline label editor (Labels tool + label dblclick/Enter) ───────
		// One editor for every label kind — the commit discriminates by
		// parentKind: "space" → Space.label, "icon" → FloorIcon.name,
		// "free" → FloorLabel (id absent = create-new at worldPos).
		const [labelEditor, setLabelEditor] = useState<{
			worldPos: { x: number; y: number };
			parentKind: "space" | "icon" | "free";
			id?: string;
			initialText: string;
		} | null>(null);

		const handleRequestLabelEditor = useCallback(
			(worldPos: { x: number; y: number }, existing?: { id: string; text: string }) => {
				setLabelEditor({
					worldPos,
					parentKind: "free",
					id: existing?.id,
					initialText: existing?.text ?? "",
				});
			},
			[],
		);

		const handleRequestSpaceLabelEditor = useCallback(
			(worldPos: { x: number; y: number }, target: { spaceId: string; text: string }) => {
				setLabelEditor({
					worldPos,
					parentKind: "space",
					id: target.spaceId,
					initialText: target.text,
				});
			},
			[],
		);

		const handleRequestIconLabelEditor = useCallback(
			(worldPos: { x: number; y: number }, target: { iconId: string; text: string }) => {
				setLabelEditor({
					worldPos,
					parentKind: "icon",
					id: target.iconId,
					initialText: target.text,
				});
			},
			[],
		);

		// Convert a world point to canvas-local screen pixels (canvas fills the
		// container, so canvas-local === container-local). Handles pan/zoom/rotation.
		const worldToScreen = useCallback((world: { x: number; y: number }) => {
			const viewport = viewportRef.current;
			if (!viewport) return { x: 0, y: 0 };
			const global = viewport.toGlobal({ x: world.x, y: world.y });
			return { x: global.x, y: global.y };
		}, []);

		const handleLabelEditorCommit = useCallback(
			(text: string) => {
				const editor = labelEditor;
				setLabelEditor(null);
				if (!editor) return;
				const trimmed = text.trim();
				if (editor.parentKind === "space" && editor.id) {
					// Space label: persist on change, including clearing to empty.
					if (trimmed !== editor.initialText) {
						onUpdateSpaceLabel?.(editor.id, trimmed);
					}
				} else if (editor.parentKind === "icon" && editor.id) {
					// Icon name is required (min 1) — an empty commit is a cancel.
					if (trimmed && trimmed !== editor.initialText) {
						onUpdateIconName?.(editor.id, trimmed);
					}
				} else if (editor.parentKind === "free" && editor.id) {
					// Re-edit: only persist when the text actually changed.
					if (trimmed && trimmed !== editor.initialText) {
						onUpdateLabel?.(editor.id, { text: trimmed });
					}
				} else if (trimmed) {
					onCreateLabel?.(trimmed, editor.worldPos);
				}
			},
			[labelEditor, onCreateLabel, onUpdateLabel, onUpdateSpaceLabel, onUpdateIconName],
		);

		// Imperative Enter-to-edit entry: resolve the label's current text +
		// world position and open the shared inline editor. Prefers the live
		// PIXI container (exact position incl. default slots); falls back to
		// prop data so culled/not-yet-created containers still work (R4).
		const openLabelEditor = useCallback(
			(target: { parentKind: "space" | "icon" | "free"; id: string }): boolean => {
				if (!isEditMode) return false;

				const worldFromContainer = (
					parentContainer: PIXI.Container | undefined,
				): { x: number; y: number } | null => {
					const viewport = viewportRef.current;
					if (!viewport || !parentContainer || parentContainer.destroyed) return null;
					const labelChild = parentContainer.children.find((c) => c.label === "labelContainer");
					if (!labelChild) return null;
					const local = viewport.toLocal(labelChild.getGlobalPosition());
					return { x: local.x, y: local.y };
				};

				if (target.parentKind === "space") {
					const visual = spaceVisuals.find((v) => v.spaceId === target.id);
					if (!visual) return false;
					// Multi-line labels are panel-only (same rule as dblclick).
					if ((visual.labelLines?.length ?? 0) > 1) return false;
					const text = visual.label ?? "";
					const offset = labelOffsetPreviewOverrides.get(target.id) ?? visual.labelOffset;
					const worldPos = worldFromContainer(spaceContainerCache.get(target.id)) ?? {
						x: visual.x + (offset?.dx ?? 0),
						y: visual.y + (offset?.dy ?? 0),
					};
					handleRequestSpaceLabelEditor(worldPos, { spaceId: target.id, text });
					return true;
				}

				if (target.parentKind === "icon") {
					const icon = icons.find((i) => i.id === target.id);
					if (!icon) return false;
					const offset = iconLabelOffsetPreviewOverrides.get(target.id) ?? icon.labelOffset;
					const worldPos = worldFromContainer(iconContainerCache.get(target.id)) ?? {
						x: icon.x + (offset?.dx ?? 0),
						y: icon.y + (offset?.dy ?? 0),
					};
					handleRequestIconLabelEditor(worldPos, { iconId: target.id, text: icon.name });
					return true;
				}

				const label = labels.find((l) => l.id === target.id);
				if (!label) return false;
				const override = labelPositionOverrides.get(target.id);
				handleRequestLabelEditor(
					{ x: override?.x ?? label.x, y: override?.y ?? label.y },
					{ id: label.id, text: label.text },
				);
				return true;
			},
			[
				isEditMode,
				spaceVisuals,
				icons,
				labels,
				handleRequestSpaceLabelEditor,
				handleRequestIconLabelEditor,
				handleRequestLabelEditor,
			],
		);

		// Delegated to useCanvasCamera's useImperativeHandle via a ref so the
		// camera hook doesn't take on this callback's dependencies.
		const extraHandleRef = useRef<{
			openLabelEditor: (target: { parentKind: "space" | "icon" | "free"; id: string }) => boolean;
		} | null>(null);
		useEffect(() => {
			extraHandleRef.current = { openLabelEditor };
		}, [openLabelEditor]);

		// No-op: store updates cascade through React subscriptions to trigger re-renders
		const requestRender = useCallback(() => {}, []);

		const vertexEditing = useSectionVertexEditing({
			isEditMode,
			getWorldPosition,
			getScale,
			requestRender,
		});

		const foundationVertexEditing = useFoundationVertexEditing({
			isEditMode,
			getWorldPosition,
			getScale,
			requestRender,
		});

		// ─── Hook 3.6: Pen & Fill Tools ───────────────────────────────────

		const penTool = useSectionPenTool({
			isEditMode,
			getWorldPosition,
			getScale,
			onSectionCreated,
		});

		const fillTool = useSectionFillTool({
			isEditMode,
			foundation: foundation ?? null,
			getWorldPosition,
			onSectionCreated,
		});

		// ─── Hook 3.7: Marquee Selection ───────────────────────────────────

		const onEntityMarquee = useCallback(
			(rect: { x: number; y: number; width: number; height: number }, _shiftKey: boolean) => {
				const cb = adminConfig?.onMarqueeEntitySelect;
				if (!cb) return;

				const rx = rect.x;
				const ry = rect.y;
				const rr = rect.x + rect.width;
				const rb = rect.y + rect.height;

				// Entity x/y are CENTER coordinates (containers anchor at center),
				// and unsaved drags live only in the renderers' positionOverrides
				// maps — the marquee must test the EFFECTIVE center or it selects
				// against stale pre-drag positions, half a footprint off.
				const centerHit = (cx: number, cy: number, w: number, h: number): boolean =>
					cx + w / 2 > rx && cx - w / 2 < rr && cy + h / 2 > ry && cy - h / 2 < rb;

				// Check spaces
				const hitSpaces: string[] = [];
				for (const sv of spaceVisuals) {
					const { width: w, height: h } = entitySize(
						sv.spaceId,
						sv,
						spaceTemplates.get(sv.templateId),
					);
					const override = spacePositionOverrides.get(sv.spaceId);
					const cx = override && !Number.isNaN(override.x) ? override.x : sv.x;
					const cy = override && !Number.isNaN(override.y) ? override.y : sv.y;
					if (centerHit(cx, cy, w, h)) {
						hitSpaces.push(sv.spaceId);
					}
				}

				if (hitSpaces.length > 0) {
					cb(hitSpaces, "space");
					return;
				}

				// Check icons
				const hitIcons: string[] = [];
				for (const icon of icons) {
					const { width: w, height: h } = entitySize(
						icon.id,
						icon,
						iconTemplates.get(icon.templateId),
					);
					const override = iconPositionOverrides.get(icon.id);
					if (centerHit(override?.x ?? icon.x, override?.y ?? icon.y, w, h)) {
						hitIcons.push(icon.id);
					}
				}

				if (hitIcons.length > 0) {
					cb(hitIcons, "icon");
					return;
				}

				// Check objects
				const hitObjects: string[] = [];
				for (const obj of objects) {
					const { width: w, height: h } = entitySize(
						obj.id,
						obj,
						objectTemplates.get(obj.templateId),
					);
					const override = objectPositionOverrides.get(obj.id);
					if (centerHit(override?.x ?? obj.x, override?.y ?? obj.y, w, h)) {
						hitObjects.push(obj.id);
					}
				}

				if (hitObjects.length > 0) {
					cb(hitObjects, "object");
					return;
				}
			},
			[
				adminConfig?.onMarqueeEntitySelect,
				spaceVisuals,
				spaceTemplates,
				icons,
				iconTemplates,
				objects,
				objectTemplates,
			],
		);

		const { startMarquee } = useMarqueeSelection({
			containerRef,
			marqueeRef,
			getWorldPosition,
			onEntityMarquee,
		});

		// ─── Hook 3.75: Door Interaction ──────────────────────────────────────

		const doorInteraction = useDoorInteraction({
			isEditMode,
			activeSectionTool,
			foundation: foundationData ?? null,
			getWorldPosition,
		});

		const windowInteraction = useWindowInteraction({
			isEditMode,
			activeSectionTool,
			foundation: foundationData ?? null,
			layersRef,
			getWorldPosition,
			getViewportScale: () => viewportRef.current?.scale.x ?? 1,
		});

		const drawnInteraction = useDrawnInteraction({
			isEditMode,
			activeSectionTool,
			getWorldPosition,
			getViewportScale: () => viewportRef.current?.scale.x ?? 1,
		});

		// ─── Hook 3.8: Canvas Interaction ──────────────────────────────────

		useCanvasInteraction({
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
			onEdgeRightClick: adminConfig?.onEdgeRightClick,
			spaceVisuals,
			icons,
			objects,
			objectTemplates,
			spaceTemplates,
			iconTemplates,
			labels,
			onRequestLabelEditor: handleRequestLabelEditor,
			onRequestSpaceLabelEditor: handleRequestSpaceLabelEditor,
			onRequestIconLabelEditor: handleRequestIconLabelEditor,
		});

		// ─── Hook 4: Rendering ──────────────────────────────────────────────

		useCanvasRendering({
			layersRef,
			viewportRef,
			appRef,
			getViewportBounds,
			renderKey,
			trace,
			sections,
			doors: resolvedDoors,
			doorColor: resolvedDoorColor,
			metrics,
			stairs,
			rects,
			foundation: foundation ?? null,
			floorPolygon: floorPolygon ?? null,
			spaceVisuals,
			spaceTemplates,
			spaceAvailability,
			spaceScheduleInfo,
			groupColors,
			spacePortraitData,
			icons,
			iconTemplates,
			objects,
			objectTemplates,
			labels,
			selectedSectionId,
			selectedSpaceId,
			selectedSpaceIds,
			selectedVisualId,
			selectedVisualIds,
			hoveredVisualId,
			isEditMode,
			isEditModeRef,
			mapOrientation,
			previewVersion,
			callbacksRef,
			editableSections,
			editingSectionId,
			selectedVertexIds,
			onPositionChange,
			onGroupPositionChange,

			onDuplicateEntity,
			onDuplicateBatch,
			isLiveMode,
			workingHoursConfig,
			isDrawingSection,
			drawingPoints,
			activeSectionTool,
			foundationEditMode,
			foundationData,
			foundationSelectedVertexIds,
			foundationActiveVertexId,
			foundationMergeTargetId,
			selectedDoorId: adminSelectedDoorId,
			doorEditMode,
			windows: resolvedWindows,
			selectedWindowId: adminSelectedWindowId,
			windowEditMode,
			backgroundImage: resolvedBackgroundImage,
			floorTextureKey: props.floorTextureKey,
		});

		// ─── Hook 5: Camera ─────────────────────────────────────────────────

		useCanvasCamera({
			ref,
			appRef,
			viewportRef,
			panAnimationRef,
			contentX,
			contentY,
			contentWidth,
			contentHeight,
			mapOrientation,
			renderKey,
			skipInitialCenter,
			extraHandleRef,
		});

		// ─── Hook 6: Tool Cursor ────────────────────────────────────────────

		const cursorStyle = useToolCursor(containerRef, isEditMode, activeSectionTool);

		// ─── Hook 7: Layer Visibility ───────────────────────────────────────

		// `renderKey` is threaded so the visibility effect re-runs after the
		// async PIXI init finishes — without it, isEditMode flipping before
		// PIXI is ready would leave `layersRef.current` null at effect time.
		useLayerVisibility(layersRef, isEditMode, renderKey);

		// Floor visibility — persisted on the trace (`floor_visible`), so it
		// applies in both viewer and admin modes regardless of the layer-
		// visibility hook above (which deliberately doesn't manage floor).
		// biome-ignore lint/correctness/useExhaustiveDependencies: layersRef.current is read at effect time; renderKey re-runs after PIXI init
		useEffect(() => {
			const layers = layersRef.current;
			if (!layers) return;
			layers.floor.visible = floorVisible;
		}, [floorVisible, renderKey]);

		// ─── JSX ───────────────────────────────────────────────────────────

		// No trace - show placeholder. The builder still gets its canvas, so a
		// floor can be drawn from nothing.
		if (!trace && !isEditMode) {
			return (
				<div className="flex-1 bg-muted overflow-hidden relative flex items-center justify-center">
					<EmptyState
						icon={MapIcon}
						title="No map available"
						description="Edit the map to add a floor plan"
					/>
				</div>
			);
		}

		// WebGL error - show error message with recovery instructions
		if (webglError) {
			return (
				<div className="flex-1 bg-muted overflow-hidden relative flex items-center justify-center">
					<div className="text-center max-w-md px-4">
						<svg
							className="w-16 h-16 mx-auto mb-3 text-destructive/50"
							fill="none"
							viewBox="0 0 24 24"
							stroke="currentColor"
							aria-hidden="true"
						>
							<path
								strokeLinecap="round"
								strokeLinejoin="round"
								strokeWidth={1.5}
								d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-3L13.732 4c-.77-1.333-2.694-1.333-3.464 0L3.34 16c-.77 1.333.192 3 1.732 3z"
							/>
						</svg>
						<p className="text-lg font-medium text-foreground mb-2">Graphics Error</p>
						<p className="text-sm text-muted-foreground mb-4">{webglError}</p>
						<button
							type="button"
							onClick={() => window.location.reload()}
							className="px-4 py-2 rounded-lg bg-primary text-primary-foreground text-sm font-medium hover:bg-primary/90 transition-colors"
						>
							Refresh Page
						</button>
					</div>
				</div>
			);
		}

		return (
			<div
				ref={containerRef}
				className="flex-1 overflow-hidden relative bg-[#1C1B19] select-none"
				style={{ touchAction: "none", cursor: cursorStyle }}
				role="img"
				aria-label={`Map of ${floorName}`}
				onContextMenu={(e) => e.preventDefault()}
				onPointerEnter={() => {
					pointerOverCanvasRef.current = true;
				}}
				onPointerMove={() => {
					// Belt-and-braces alongside onPointerEnter: any move that
					// actually targets the canvas subtree proves the pointer is
					// here (covers the pointer already resting over the canvas
					// at mount, where no enter event ever fires).
					pointerOverCanvasRef.current = true;
				}}
				onPointerLeave={() => {
					// DOM-level guarantee: when the cursor leaves the canvas div
					// (onto a React overlay sitting on top, or off the browser
					// window), clear hover state. PIXI's federated event system
					// keeps hit-testing via window-level moves, so the flag below
					// is what stops it re-setting hover while over an overlay.
					pointerOverCanvasRef.current = false;
					callbacksRef.current.onHoverSpace(null, null);
					callbacksRef.current.onHoverVisual(null);
					callbacksRef.current.onHoverGroupDot?.(null, null);
				}}
			>
				<div
					ref={marqueeRef}
					className="absolute pointer-events-none border border-pop-500/60 bg-pop-500/10 z-10"
					style={{ display: "none" }}
				/>
				{labelEditor &&
					(() => {
						const screen = worldToScreen(labelEditor.worldPos);
						return (
							<LabelTextEditor
								screenX={screen.x}
								screenY={screen.y}
								initialText={labelEditor.initialText}
								onCommit={handleLabelEditorCommit}
								onCancel={() => setLabelEditor(null)}
							/>
						);
					})()}
			</div>
		);
	},
);
