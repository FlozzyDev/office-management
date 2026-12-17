import {
	buildDoorDetailShapes,
	buildRectEditShapes,
	buildRectPreviewShapes,
	buildRectShapes,
	buildStairEditShapes,
	buildStairsShapes,
	buildWallSelectionShapes,
	calculateContentBounds,
} from "@app/map-core";
import type { FoundationNode, MapMetrics, RectInstance, Shape, StairInstance } from "@app/map-core";
// svgToFoundationNode removed — foundation graph now passed directly
import type { IconTemplate, ObjectTemplate, SpaceVisualObject, Trace } from "@/lib/api";
import type { EditableSection } from "@app/map-core";
import type { AABB } from "@/lib/spatial-index";
import type * as PIXI from "pixi.js";
import { useEffect } from "react";
import { useAdminCanvasStore } from "../../../../store/admin-canvas-store";
import { useSectionEditStore } from "../../../../store/section-edit-store";
import { useSelectionStore } from "../../../../store/selection-store";
import { useDrawnEditStore } from "../../../../store/drawn-edit-store";
import { useFoundationEditStore } from "../../../../store/foundation-edit-store";
import { renderShapes } from "../renderers/shapes";
import { useWindowEditStore } from "../../../../store/window-edit-store";
import { cloneFillerWithOffset } from "../../../../lib/filler-clipboard";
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
} from "../../../../types";
import { type SnapPiece, setSnapGuidesContainer, setSnapItems } from "../canvas-interaction";
import {
	buildShadowEntities,
	setEntityShadowInputs,
	setEntityShadowLayer,
	updateEntityShadows,
} from "../renderers/entity-shadows";
import {
	type RenderCallbacks,
	renderDoorsLayer,
	renderWindowsLayer,
	renderDrawingPreviewLayer,
	renderFillersLayer,
	renderFloorLayer,
	renderIconsLayer,
	renderLabelsLayer,
	renderObjectsLayer,
	renderSectionsLayer,
	renderSelectionOverlayLayer,
	renderSpacesLayer,
	renderWallsLayer,
	updateSelectedIconForLabel,
} from "../canvas-rendering";
import {
	type BackgroundImageState,
	clearBackgroundImageCache,
	renderBackgroundImage,
} from "../renderers/background-image";
import { renderBoundingBox } from "../renderers/bounding-box";
import { entitySize } from "../entity-size";
import { setFloorMetrics } from "../floor-metrics";
import { clearWallsCache } from "../renderers/foundation";
import { renderFoundationEditing } from "../renderers/foundation-edit";
import { destroySnapGuides } from "../renderers/snap-guides";
import type { PixiLayers } from "../setup";
import { useDynamicShadows } from "./useDynamicShadows";
import { clearContainer } from "../utils/clear-container";
import type { SpacePortraitData } from "../utils/portrait-renderer";
import { getDraft } from "../../../../store/map-draft-store";

interface UseCanvasRenderingParams {
	layersRef: React.RefObject<PixiLayers | null>;
	viewportRef: React.RefObject<PIXI.Container | null>;
	/** PIXI app ref — forwarded to `useDynamicShadows` so it can crossfade
	 *  the renderer's canvas clear color between cream and night-blue. */
	appRef: React.RefObject<PIXI.Application | null>;
	getViewportBounds: () => AABB | null;
	renderKey: number;

	// Data
	trace: Trace | null;
	sections: SectionWithSpace[];
	doors: DoorInstance[];
	doorColor: string;
	/** Size rules of the floor: wall thickness, door lengths, node size, limits. */
	metrics: MapMetrics;
	/** Foundation graph for wall rendering */
	foundation: FoundationNode | null;
	/** Pre-computed floor polygon for floor fill and shadows */
	floorPolygon: Array<{ x: number; y: number }> | null;
	spaceVisuals: SpaceVisualInstance[];
	spaceTemplates: Map<string, SpaceVisualObject>;
	spaceAvailability: Map<string, SpaceAvailabilityStatus>;
	spaceScheduleInfo: Map<string, SpaceScheduleInfo>;
	groupColors: Map<string, string>;
	spacePortraitData: Map<string, SpacePortraitData>;
	icons: IconInstance[];
	iconTemplates: Map<string, IconTemplate>;
	objects: ObjectInstance[];
	objectTemplates: Map<string, ObjectTemplate>;
	labels: LabelInstance[];

	// Selection
	selectedSectionId: string | null;
	selectedSpaceId: string | null;
	selectedSpaceIds: string[];
	selectedVisualId: string | null;
	selectedVisualIds: string[];
	hoveredVisualId: string | null;

	// Admin mode
	isEditMode: boolean;
	isEditModeRef: React.RefObject<boolean>;
	mapOrientation: MapOrientation;
	previewVersion: number;
	callbacksRef: React.RefObject<RenderCallbacks>;

	// Section editing (admin mode)
	editableSections?: EditableSection[];
	/** Section currently in vertex edit mode */
	editingSectionId?: string | null;
	/** Currently selected vertex IDs for vertex editing */
	selectedVertexIds?: Set<string>;

	// Foundation editing (admin mode)
	foundationEditMode?: boolean;
	foundationData?: FoundationNode | null;
	foundationSelectedVertexIds?: Set<string>;
	foundationActiveVertexId?: string | null;
	foundationMergeTargetId?: string | null;

	// Door editing (admin mode)
	selectedDoorId?: string | null;
	doorEditMode?: boolean;

	stairs?: import("@app/map-core").StairInstance[];
	rects?: import("@app/map-core").RectInstance[];

	// Window editing (admin mode)
	windows?: import("@app/map-core").WindowInstance[];
	selectedWindowId?: string | null;
	windowEditMode?: boolean;

	// Live mode + dynamic sun shadows
	isLiveMode?: boolean;
	workingHoursConfig?: import("@/lib/api").WorkingHoursConfig;

	// Drawing preview (pen tool)
	isDrawingSection?: boolean;
	drawingPoints?: [number, number][];
	/** Active section tool — controls cursor on section graphics */
	activeSectionTool?: string;

	// Floor texture (live preview before save)
	floorTextureKey?: string | null;

	// Background image (non-interactive on the canvas; its scale is set
	// from the Upload tab)
	backgroundImage?: BackgroundImageState | null;

	// Callbacks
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
}

const EMPTY_STAIRS: StairInstance[] = [];
const EMPTY_RECTS: RectInstance[] = [];

export function useCanvasRendering(params: UseCanvasRenderingParams): void {
	const {
		layersRef,
		viewportRef,
		getViewportBounds,
		renderKey,
		trace,
		sections,
		doors,
		doorColor,
		metrics,
		foundation,
		floorPolygon,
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
		onPositionChange,
		onGroupPositionChange,
	} = params;
	const editingSectionId = params.editingSectionId ?? null;
	const selectedVertexIds = params.selectedVertexIds;
	const foundationEditMode = params.foundationEditMode ?? false;
	const foundationData = params.foundationData ?? null;

	// Use admin mode foundation if editing, otherwise use viewer foundation from trace
	const doorFoundation = foundationData ?? foundation;
	const foundationSelectedVertexIds = params.foundationSelectedVertexIds;
	const foundationActiveVertexId = params.foundationActiveVertexId ?? null;
	const foundationMergeTargetId = params.foundationMergeTargetId ?? null;
	const selectedDoorId = params.selectedDoorId ?? null;
	const doorEditMode = params.doorEditMode ?? false;
	const isDrawingSection = params.isDrawingSection ?? false;
	const drawingPoints = params.drawingPoints;
	const activeSectionTool = params.activeSectionTool ?? "select";
	const backgroundImage = params.backgroundImage ?? null;

	// Handlers that run outside a render pass read the floor's metrics here.
	useEffect(() => {
		setFloorMetrics(metrics);
	}, [metrics]);

	// ─── Render Background Image ───────────────────────────────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		const layers = layersRef.current;
		if (!layers?.backgroundImage) return;

		if (backgroundImage?.url) {
			renderBackgroundImage(layers.backgroundImage, backgroundImage);
		} else {
			// No image — clear the container and reset module-level cache
			clearBackgroundImageCache();
			layers.backgroundImage.removeChildren();
		}
	}, [backgroundImage, renderKey]);

	// ─── Dynamic Sun Shadows (live mode only) ─────────────────────────────

	useDynamicShadows({
		layersRef,
		appRef: params.appRef,
		foundation,
		doors,
		metrics,
		windows: params.windows ?? [],
		mapOrientation,
		workingHoursConfig: params.workingHoursConfig,
		isLiveMode: params.isLiveMode ?? false,
		isEditMode: params.isEditMode,
		floorPolygon,
		renderKey,
	});

	// ─── Render Walls ───────────────────────────────────────────────────
	// ONE wall renderer for viewer, admin and foundation edit mode alike: the
	// map-core polylines. Edit mode adds vertex handles on the foundationEdit
	// layer and a highlight overlay on the active wall type, nothing else, so
	// wall bodies look identical in every mode.
	//
	// In admin mode the walls draw from the LIVE edit-store foundation
	// (`foundationData`), the same source the door layer and the handles use —
	// never from the saved trace, or every vertex move / new wall would only
	// show up after Save while doors moved live and came off their walls.

	const wallDrawingMode = useAdminCanvasStore((s) => s.wallDrawingMode);

	// Stable identity for the current floor — used as part of the wall hash key
	// and to wipe the module-level Graphics cache when switching floors. Without
	// this, a stale wall Graphics from a previous floor can survive into the
	// next floor's render (the PIXI app is reused across floor switches).
	const traceIdentity = trace?._id ?? "no-trace";

	// Wipe the wall cache on floor change so a stale Graphics from the prior
	// floor can't be cloned into the new floor's render. traceIdentity is the
	// firing trigger, not a dependency the effect body reads.
	// biome-ignore lint/correctness/useExhaustiveDependencies: traceIdentity is the intentional fire trigger
	useEffect(() => {
		clearWallsCache();
	}, [traceIdentity]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		if (!layersRef.current) return;
		renderWallsLayer(
			layersRef.current,
			doorFoundation,
			traceIdentity,
			doors,
			metrics,
			floorPolygon,
			isEditMode && foundationEditMode ? wallDrawingMode : null,
		);
	}, [
		doorFoundation,
		doors,
		metrics,
		renderKey,
		traceIdentity,
		floorPolygon,
		isEditMode,
		foundationEditMode,
		wallDrawingMode,
	]);

	// ─── Dim Walls During Section Vertex Editing ────────────────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: layersRef is a stable ref
	useEffect(() => {
		const layers = layersRef.current;
		if (!layers?.walls) return;
		layers.walls.alpha = editingSectionId ? 0.3 : 1;
	}, [editingSectionId]);

	// ─── Foundation Edit Handles ──────────────────────────────────────
	// Vertex handles only, only during foundation edit mode. The wall bodies
	// underneath come from the walls layer in every mode (see Render Walls).

	// biome-ignore lint/correctness/useExhaustiveDependencies: layersRef is a stable ref
	useEffect(() => {
		const layers = layersRef.current;
		if (!layers) return;

		if (isEditMode && foundationEditMode && foundationData) {
			layers.foundationEdit.visible = true;
			renderFoundationEditing(layers.foundationEdit, foundationData, {
				selectedVertexIds: foundationSelectedVertexIds ?? new Set(),
				activeVertexId: foundationActiveVertexId,
				mergeTargetVertexId: foundationMergeTargetId,
			});
		} else {
			if (layers.foundationEdit.children.length > 0) {
				clearContainer(layers.foundationEdit);
			}
			layers.foundationEdit.visible = false;
		}
	}, [
		isEditMode,
		foundationEditMode,
		foundationData,
		foundationSelectedVertexIds,
		foundationActiveVertexId,
		foundationMergeTargetId,
	]);

	// ─── Clear Pending Path When Conditions Not Met ──────────────────────
	// The actual RAF-driven rendering happens in PixiMapCanvas's pointermove handler.
	// This effect clears the container when conditions change (exit edit mode, switch tools, etc.)

	// biome-ignore lint/correctness/useExhaustiveDependencies: layersRef is a stable ref
	useEffect(() => {
		const layers = layersRef.current;
		if (!layers?.pendingPath) return;

		const shouldShowPendingPath =
			foundationEditMode && activeSectionTool === "pen" && foundationActiveVertexId !== null;

		if (!shouldShowPendingPath && layers.pendingPath.children.length > 0) {
			clearContainer(layers.pendingPath);
		}
	}, [foundationEditMode, activeSectionTool, foundationActiveVertexId]);

	// ─── Render Floor Fill ──────────────────────────────────────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		if (!layersRef.current) return;
		// Use live floorTextureKey (from panel) with fallback to saved trace value
		const effectiveTextureKey =
			params.floorTextureKey !== undefined ? params.floorTextureKey : trace?.floor_texture_key;
		renderFloorLayer(layersRef.current, floorPolygon, effectiveTextureKey);
	}, [floorPolygon, trace?.floor_texture_key, params.floorTextureKey, renderKey]);

	// ─── Render Sections ────────────────────────────────────────────────

	// Subscribe to label-armed state so the section renderer re-runs when the
	// user clicks a label (which sets labelSelectedSectionId without changing
	// any other prop). Without this, __isSelectedLabel never flips to true and
	// the second click that would normally start the drag just re-arms the label.
	const labelSelectedSectionId = useSelectionStore((s) => s.labelSelectedSectionId);

	// Drill-in selection on an entity label — triggers the spaces AND icons
	// render effects so per-entity label selection rings track the selection.
	const entityLabelSelectionKey = useSelectionStore((s) =>
		s.selection.type === "entityLabel" ? `${s.selection.parentKind}:${s.selection.id}` : null,
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		if (!layersRef.current) return;

		renderSectionsLayer(
			layersRef.current,
			sections,
			spaceAvailability,
			spaceScheduleInfo,
			spacePortraitData,
			selectedSectionId,
			selectedSpaceId,
			callbacksRef,
			mapOrientation,
			trace?.foundation?.strokeColor ?? "#CFC2AB",
			isEditMode,
			editableSections,
			editingSectionId,
			selectedVertexIds,
		);
	}, [
		sections,
		spaceAvailability,
		spaceScheduleInfo,
		spacePortraitData,
		selectedSectionId,
		selectedSpaceId,
		mapOrientation,
		renderKey,
		trace?.foundation?.strokeColor,
		isEditMode,
		editableSections,
		editingSectionId,
		selectedVertexIds,
		labelSelectedSectionId,
	]);

	// ─── Render Wall Fillers ────────────────────────────────────────────

	const selectedFillerId = useSelectionStore((s) =>
		s.selection.type === "entities" &&
		s.selection.itemType === "filler" &&
		s.selection.ids.length === 1
			? s.selection.ids[0]
			: null,
	);

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		if (!layersRef.current) return;
		// Prefer the admin working copy's strokeColor so live edits in the
		// Exterior/Interior color picker propagate to fillers in real time.
		const adminWallColor = foundationData?.strokeColor;
		const fillColor = adminWallColor ?? trace?.foundation?.strokeColor ?? "#CFC2AB";
		const traceSections = trace?.sections ?? [];
		renderFillersLayer(
			layersRef.current,
			traceSections,
			editableSections,
			selectedFillerId,
			fillColor,
			isEditMode,
			{
				onSelect: (fillerId: string) => {
					useSelectionStore.getState().select({
						type: "entities",
						ids: [fillerId],
						itemType: "filler",
					});
				},
				onDragEnd: (fillerId: string, dx: number, dy: number, alt: boolean) => {
					if (dx === 0 && dy === 0) return;
					const store = useSectionEditStore.getState();
					if (alt) {
						const original = getDraft().sections.get(fillerId);
						if (!original) return;
						const clone = cloneFillerWithOffset(original, dx, dy);
						if (clone) {
							store.addSection(clone);
							useSelectionStore.getState().select({
								type: "entities",
								ids: [clone.id],
								itemType: "filler",
							});
						}
						return;
					}
					store.translateSection(fillerId, dx, dy);
				},
				getWorldScale: () => viewportRef.current?.scale.x ?? 1,
			},
		);
	}, [
		trace?.sections,
		trace?.foundation?.strokeColor,
		foundationData?.strokeColor,
		editableSections,
		selectedFillerId,
		isEditMode,
		renderKey,
	]);

	// ─── Render Selection Overlay (bold ring above walls) ───────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		if (!layersRef.current) return;
		renderSelectionOverlayLayer(
			layersRef.current,
			sections,
			spaceAvailability,
			selectedSpaceId,
			isEditMode,
			editableSections,
		);
	}, [sections, spaceAvailability, selectedSpaceId, isEditMode, editableSections, renderKey]);

	// ─── Render Doors ───────────────────────────────────────────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		if (!layersRef.current) return;
		const wallStrokeColor = trace?.foundation?.strokeColor ?? "#000000";
		const callbacks = callbacksRef.current;
		renderDoorsLayer(
			layersRef.current,
			doors,
			doorColor,
			metrics,
			wallStrokeColor,
			doorFoundation,
			selectedDoorId,
			doorEditMode,
			callbacks?.onDoorHover,
			callbacks?.onDoorSelect,
			activeSectionTool === "door",
		);
	}, [
		doors,
		doorColor,
		metrics,
		trace?.foundation?.strokeColor,
		doorFoundation,
		selectedDoorId,
		doorEditMode,
		activeSectionTool,
		renderKey,
	]);

	// ─── Stairs, counters, door details (plain shapes from map-core) ────

	const stairs = params.stairs ?? EMPTY_STAIRS;
	const rects = params.rects ?? EMPTY_RECTS;

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		const layers = layersRef.current;
		if (!layers) return;
		renderShapes(layers.stairs, buildStairsShapes(stairs));
		renderShapes(layers.rects, buildRectShapes(rects));
	}, [stairs, rects, renderKey]);

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		const layers = layersRef.current;
		if (!layers) return;
		renderShapes(
			layers.doorDetails,
			buildDoorDetailShapes(doors, doorFoundation, metrics, { outlineOpenings: isEditMode }),
		);
	}, [doors, doorFoundation, metrics, isEditMode, renderKey]);

	const drawnSelection = useSelectionStore((s) =>
		s.selection.type === "drawn" ? s.selection : null,
	);
	const drawnPreview = useDrawnEditStore((s) => s.preview);
	const selectedEdgeIds = useFoundationEditStore((s) => s.selectedEdgeIds);

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		const layers = layersRef.current;
		if (!layers) return;
		const shapes: Shape[] = [];
		if (isEditMode && drawnSelection?.kind === "rect") {
			const rect = rects.find((r) => r.id === drawnSelection.id);
			if (rect) shapes.push(...buildRectEditShapes(rect));
		} else if (isEditMode && drawnSelection?.kind === "stair") {
			const stair = stairs.find((s) => s.stair_id === drawnSelection.id);
			if (stair) shapes.push(...buildStairEditShapes(stair));
		}
		if (isEditMode && drawnPreview) shapes.push(...buildRectPreviewShapes(drawnPreview));
		if (foundationEditMode && foundationData && selectedEdgeIds.size > 0) {
			shapes.push(...buildWallSelectionShapes(foundationData, selectedEdgeIds, metrics));
		}
		renderShapes(layers.drawnEdit, shapes);
	}, [
		stairs,
		rects,
		drawnSelection,
		drawnPreview,
		selectedEdgeIds,
		foundationEditMode,
		foundationData,
		metrics,
		isEditMode,
		renderKey,
	]);

	// ─── Render Windows ─────────────────────────────────────────────────

	const windowsToRender = params.windows ?? [];
	const selectedWindowId = params.selectedWindowId ?? null;
	const windowEditMode = params.windowEditMode ?? false;

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		if (!layersRef.current) return;
		renderWindowsLayer(
			layersRef.current,
			windowsToRender,
			metrics,
			selectedWindowId,
			windowEditMode,
			undefined,
			(windowId: string) => {
				// Pointerdown on a window. Behavior depends on the active tool:
				// - window tool → delete (renderer-level entry; the canvas-level
				//   useWindowInteraction handler also runs and deletes idempotently)
				// - select tool → select the window so the detail panel + drag
				//   logic in useWindowInteraction can take over
				if (activeSectionTool === "window") {
					useWindowEditStore.getState().removeWindow(windowId);
				} else {
					useSelectionStore.getState().select({ type: "window", windowId });
				}
			},
			activeSectionTool === "window",
		);
	}, [windowsToRender, selectedWindowId, windowEditMode, activeSectionTool, renderKey]);

	// ─── Render Spaces ──────────────────────────────────────────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: previewVersion triggers re-render with visual override values
	useEffect(() => {
		const layers = layersRef.current;
		const viewport = viewportRef.current;
		if (!layers?.spaces || !viewport) return;

		renderSpacesLayer({
			layers,
			viewport,
			spaceVisuals,
			spaceTemplates,
			spaceAvailability,
			groupColors,
			spacePortraitData,
			selectedSpaceId,
			selectedSpaceIds,
			callbacksRef,
			mapOrientation,
			isEditMode,
			onPositionChange,
			onGroupPositionChange,
			onDuplicateEntity: callbacksRef.current.onDuplicateEntity,
			onDuplicateBatch: callbacksRef.current.onDuplicateBatch,
			icons,
			objects,
			getViewportBounds,
		});
	}, [
		spaceVisuals,
		icons.length,
		objects.length,
		spaceTemplates,
		spaceAvailability,
		groupColors,
		spacePortraitData,
		selectedSpaceId,
		selectedSpaceIds,
		entityLabelSelectionKey,
		mapOrientation,
		renderKey,
		getViewportBounds,
		isEditMode,
		previewVersion,
		onPositionChange,
		onGroupPositionChange,
	]);

	// ─── Render Objects ─────────────────────────────────────────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		if (!layersRef.current) return;

		renderObjectsLayer({
			layers: layersRef.current,
			objects,
			objectTemplates,
			selectedVisualId,
			selectedVisualIds,
			hoveredVisualId,
			isEditMode,
			isEditModeRef,
			callbacksRef,
		});
	}, [
		objects,
		objectTemplates,
		selectedVisualId,
		selectedVisualIds,
		hoveredVisualId,
		renderKey,
		isEditMode,
		previewVersion,
	]);

	// ─── Render Labels (standalone text annotations) ────────────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		if (!layersRef.current) return;

		renderLabelsLayer({
			layers: layersRef.current,
			labels,
			selectedVisualId,
			selectedVisualIds,
			hoveredVisualId,
			isEditMode,
			callbacksRef,
			mapOrientation,
		});
	}, [
		labels,
		selectedVisualId,
		selectedVisualIds,
		hoveredVisualId,
		renderKey,
		isEditMode,
		previewVersion,
		mapOrientation,
	]);

	// ─── Render Icons ───────────────────────────────────────────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		if (!layersRef.current) return;

		renderIconsLayer({
			layers: layersRef.current,
			icons,
			iconTemplates,
			selectedVisualId,
			selectedVisualIds,
			hoveredVisualId,
			isEditMode,
			isEditModeRef,
			callbacksRef,
			mapOrientation,
		});
	}, [
		icons,
		iconTemplates,
		selectedVisualId,
		selectedVisualIds,
		hoveredVisualId,
		entityLabelSelectionKey,
		renderKey,
		isEditMode,
		previewVersion,
		mapOrientation,
	]);

	// ─── Entity sun shadows ─────────────────────────────────────────────
	// Refresh inputs + redraw whenever entity data changes (creation,
	// deletion, position saves, floor switches). The sun tick redraws via
	// useDynamicShadows; drag end redraws via canvas-interaction. Never
	// runs per frame.
	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		const layers = layersRef.current;
		if (!layers?.entityShadows) return;
		setEntityShadowLayer(layers.entityShadows);
		setEntityShadowInputs({
			entities: buildShadowEntities(spaceVisuals, icons, objects),
			foundation: foundation ?? null,
			mapOrientation,
		});
		updateEntityShadows();
	}, [spaceVisuals, icons, objects, foundation, mapOrientation, renderKey, previewVersion]);

	// ─── Render Drawing Preview (Pen Tool) ─────────────────────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey forces re-render when PixiJS is ready
	useEffect(() => {
		if (!layersRef.current) return;
		renderDrawingPreviewLayer(layersRef.current, isDrawingSection, drawingPoints);
	}, [isDrawingSection, drawingPoints, renderKey]);

	// ─── Update Icon Label Selection ────────────────────────────────────

	useEffect(() => {
		updateSelectedIconForLabel(selectedVisualId, icons);
	}, [selectedVisualId, icons]);

	// ─── Render Bounding Box ──────────────────────────────────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: subscribes to external store; layersRef/viewportRef are stable refs
	useEffect(() => {
		const layers = layersRef.current;
		const viewport = viewportRef.current;
		if (!layers?.boundingBox || !viewport) return;

		// Subscribe to bounding box state from admin canvas store
		const unsubscribe = useAdminCanvasStore.subscribe((state) => {
			const { boundingBox } = state;
			const vp = viewportRef.current;

			if (!isEditMode || !boundingBox || !vp) {
				layers.boundingBox.visible = false;
				return;
			}

			layers.boundingBox.visible = true;
			const scale = vp.scale.x || 1;
			renderBoundingBox(layers.boundingBox, boundingBox, scale);
		});

		// Run immediately with current state
		const vp = viewportRef.current;
		const { boundingBox } = useAdminCanvasStore.getState();
		if (isEditMode && boundingBox && vp) {
			layers.boundingBox.visible = true;
			const scale = vp.scale.x || 1;
			renderBoundingBox(layers.boundingBox, boundingBox, scale);
		} else {
			layers.boundingBox.visible = false;
		}

		return () => {
			unsubscribe();
		};
	}, [isEditMode, renderKey]);

	// ─── Recalculate Bounding Box on Content Changes ────────────────
	// When admin mode is active, recalculate the bounding box from current
	// content bounds. Always re-fits (both grows and shrinks) so the
	// bounding box stays tight to actual content.

	// biome-ignore lint/correctness/useExhaustiveDependencies: only recalc on meaningful content changes
	useEffect(() => {
		if (!isEditMode) return;

		const { autoDetectBoundingBox } = useAdminCanvasStore.getState();

		// Compute raw content bounds (without padding — store action adds its own)
		const contentBounds = calculateContentBounds(
			doorFoundation,
			sections,
			spaceVisuals,
			icons,
			objects,
			spaceTemplates,
			iconTemplates,
			objectTemplates,
			backgroundImage,
		);

		if (!contentBounds) return;

		// Only recalculate if the viewport is ready (PixiJS app has mounted)
		if (!viewportRef.current) return;

		// Always recalculate from scratch — force=true so it both grows and shrinks
		autoDetectBoundingBox(contentBounds, true);
	}, [
		isEditMode,
		// Re-run when content data changes
		doorFoundation,
		sections,
		spaceVisuals,
		icons,
		objects,
		backgroundImage,
	]);

	// ─── Snap Guides Setup ────────────────────────────────────────────

	// Set the snap guides container reference for the drag handler
	// biome-ignore lint/correctness/useExhaustiveDependencies: layersRef is a stable ref
	useEffect(() => {
		const layers = layersRef.current;
		if (!layers?.snapGuides) return;

		if (isEditMode) {
			setSnapGuidesContainer(layers.snapGuides);
		} else {
			setSnapGuidesContainer(null);
			layers.snapGuides.visible = false;
		}

		return () => {
			setSnapGuidesContainer(null);
			destroySnapGuides();
		};
	}, [isEditMode, renderKey]);

	// Pieces the alignment guides can align to (spaces, icons, objects)
	useEffect(() => {
		if (!isEditMode) {
			setSnapItems([]);
			return;
		}

		const items: SnapPiece[] = [];
		for (const visual of spaceVisuals) {
			const size = entitySize(visual.spaceId, visual, spaceTemplates.get(visual.templateId));
			items.push({
				id: visual.spaceId,
				x: visual.x,
				y: visual.y,
				rotation: visual.rotation,
				...size,
			});
		}
		for (const icon of icons) {
			const size = entitySize(icon.id, icon, iconTemplates.get(icon.templateId));
			items.push({ id: icon.id, x: icon.x, y: icon.y, rotation: 0, ...size });
		}
		for (const obj of objects) {
			const size = entitySize(obj.id, obj, objectTemplates.get(obj.templateId));
			items.push({ id: obj.id, x: obj.x, y: obj.y, rotation: obj.rotation, ...size });
		}

		setSnapItems(items);
	}, [isEditMode, spaceVisuals, spaceTemplates, icons, iconTemplates, objects, objectTemplates]);
}
