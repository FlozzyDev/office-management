/**
 * Canvas Rendering Orchestration
 *
 * Functions that orchestrate all rendering effects for the PixiJS map canvas.
 * Each function wraps the calls to individual renderers (walls, sections, spaces, icons, objects, doors)
 * and manages renderer state (admin mode, selection IDs, duplicate callbacks).
 */

import type { FoundationNode, MapMetrics, WindowInstance } from "@app/map-core";
import { setSizeChangeCallback } from "./entity-size";
import type { IconTemplate, ObjectTemplate, SpaceVisualObject, TraceSection } from "@/lib/api";
import type { EditableSection } from "@app/map-core";
import type { AABB } from "@/lib/spatial-index";
import type * as PIXI from "pixi.js";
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
} from "../../../types";
import { renderDoors } from "./renderers/doors";
import { renderWindows } from "./renderers/windows";
import { renderDrawingPreview, setDrawingPreviewState } from "./renderers/drawing-preview";
import { renderFloorFill } from "./renderers/floor-polygon";
import { renderWalls } from "./renderers/foundation";
import {
	renderIcons,
	setIconAdminModeState,
	setIconDuplicateBatchCallback,
	setIconDuplicateCallback,
	setGroupPositionChangeCallback as setIconGroupPositionChangeCallback,
	setSelectedIconId,
	setSelectedIconIds,
} from "./renderers/icons";
import {
	renderObjects,
	setObjectAdminModeState,
	setObjectDuplicateBatchCallback,
	setObjectDuplicateCallback,
	setObjectGroupPositionChangeCallback,
	setSelectedObjectIds,
} from "./renderers/objects";
import {
	type FillerCallbacks,
	renderFillersAdmin,
	renderFillersViewer,
	setFillerSelection,
} from "./renderers/fillers";
import {
	renderLabels,
	setLabelAdminModeState,
	setLabelGroupPositionChangeCallback,
	setSelectedLabelIds,
} from "./renderers/labels";
import { renderSections, setSectionAdminState } from "./renderers/sections";
import { renderSectionSelectionOverlay } from "./renderers/section-selection-overlay";
import {
	renderSpaceVisuals,
	setAdminModeState,
	setGroupDotHoverCallback,
	setGroupPositionChangeCallback,
	setSelectedSpaceIds,
	setSpaceDuplicateBatchCallback,
	setSpaceDuplicateCallback,
} from "./renderers/spaces";
import type { PixiLayers } from "./setup";
import type { SpacePortraitData } from "./utils/portrait-renderer";

/** Callbacks ref shape used by rendering functions */
export interface RenderCallbacks {
	onSelectSection: (sectionId: string | null) => void;
	onSelectSpace: (spaceId: string | null, addToSelection?: boolean) => void;
	onSelectVisual: (poiId: string | null, addToSelection?: boolean) => void;
	onHoverVisual: (poiId: string | null) => void;
	onHoverSpace: (spaceId: string | null, mousePosition: { x: number; y: number } | null) => void;
	/** Group-dot dwell hover (≥1s on the colored group tag) */
	onHoverGroupDot?: (
		spaceId: string | null,
		mousePosition: { x: number; y: number } | null,
	) => void;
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
	onDoorHover?: (doorId: string | null) => void;
	onDoorSelect?: (doorId: string) => void;
}

// ─── Walls ────────────────────────────────────────────────────────────────────

export function renderWallsLayer(
	layers: PixiLayers,
	foundation: FoundationNode | null | undefined,
	floorIdentity: string,
	doors: DoorInstance[],
	metrics: MapMetrics,
	floorPolygon?: Array<{ x: number; y: number }> | null,
	wallDrawingMode?: "exterior" | "interior" | null,
): void {
	if (!layers.walls || !foundation) {
		return;
	}
	renderWalls(layers.walls, foundation, {
		doors,
		metrics,
		floorIdentity,
		floorPolygon,
		wallDrawingMode,
	});
}

// ─── Floor Fill ───────────────────────────────────────────────────────────────

export function renderFloorLayer(
	layers: PixiLayers,
	floorPolygon: Array<{ x: number; y: number }> | null | undefined,
	floorTextureKey?: string | null,
): void {
	if (!layers.floor) {
		return;
	}
	renderFloorFill(layers.floor, floorPolygon ?? null, floorTextureKey);
}

// ─── Sections ─────────────────────────────────────────────────────────────────

const NO_AVAILABILITY = new Map<string, SpaceAvailabilityStatus>();

export function renderSectionsLayer(
	layers: PixiLayers,
	sections: SectionWithSpace[],
	spaceAvailability: Map<string, SpaceAvailabilityStatus>,
	spaceScheduleInfo: Map<string, SpaceScheduleInfo>,
	spacePortraitData: Map<string, SpacePortraitData>,
	selectedSectionId: string | null,
	selectedSpaceId: string | null,
	callbacksRef: React.RefObject<RenderCallbacks>,
	mapOrientation: MapOrientation,
	foundationStrokeColor: string,
	isEditMode = false,
	editableSections?: EditableSection[],
	editingSectionId: string | null = null,
	selectedVertexIds: Set<string> = new Set(),
): void {
	if (!layers.sections) return;

	// Update section admin state BEFORE rendering (includes vertex editing state)
	setSectionAdminState(
		isEditMode,
		selectedSectionId,
		editingSectionId,
		selectedVertexIds,
		selectedSpaceId,
	);

	const sectionSelectHandler = (_sectionId: string | null, linkedSpaceId: string | null) => {
		// Areas are always backed by a linked Space (Meeting Room / Office /
		// Area of Interest). Clicking an area — admin or viewer — selects that
		// Space and opens its detail panel. Areas have no standalone selection.
		if (linkedSpaceId) {
			callbacksRef.current.onSelectSpace(linkedSpaceId);
			callbacksRef.current.onSelectSection(null);
			callbacksRef.current.onSelectVisual(null);
		}
	};

	const sectionHoverHandler = (
		spaceId: string | null,
		mousePosition: { x: number; y: number } | null,
	) => {
		// In admin mode, hover-tooltips are off — the SpaceHoverTooltip is gated
		// on !isEditMode anyway, but skipping the callback here keeps the hover
		// state from churning while editing.
		if (isEditMode) return;
		callbacksRef.current.onHoverSpace(spaceId, mousePosition);
	};

	// The builder shows a zone in its category colour, not its booking state.
	renderSections(
		layers.sections,
		sections,
		isEditMode ? NO_AVAILABILITY : spaceAvailability,
		spaceScheduleInfo,
		spacePortraitData,
		selectedSectionId,
		selectedSpaceId,
		sectionSelectHandler,
		sectionHoverHandler,
		mapOrientation,
		foundationStrokeColor,
		editableSections,
		layers.sectionEdit,
	);
}

// ─── Wall Fillers ─────────────────────────────────────────────────────────────

export function renderFillersLayer(
	layers: PixiLayers,
	traceSections: TraceSection[],
	editableSections: EditableSection[] | undefined,
	selectedFillerId: string | null,
	fillColor: string,
	isEditMode: boolean,
	callbacks: FillerCallbacks,
): void {
	if (!layers.fillers) return;
	setFillerSelection(selectedFillerId);
	if (isEditMode && editableSections) {
		renderFillersAdmin(layers.fillers, editableSections, fillColor, callbacks);
	} else {
		renderFillersViewer(layers.fillers, traceSections, fillColor);
	}
}

// ─── Section selection overlay (bold ring above walls) ───────────────────────

export function renderSelectionOverlayLayer(
	layers: PixiLayers,
	sections: SectionWithSpace[],
	spaceAvailability: Map<string, SpaceAvailabilityStatus>,
	selectedSpaceId: string | null,
	isEditMode: boolean,
	editableSections?: EditableSection[],
): void {
	if (!layers.overlay) return;
	renderSectionSelectionOverlay(
		layers.overlay,
		sections,
		spaceAvailability,
		selectedSpaceId,
		isEditMode,
		editableSections,
	);
}

// ─── Windows ──────────────────────────────────────────────────────────────────

export function renderWindowsLayer(
	layers: PixiLayers,
	windows: WindowInstance[],
	metrics: MapMetrics,
	selectedWindowId?: string | null,
	isWindowEditMode = false,
	onWindowHover?: (windowId: string | null) => void,
	onWindowSelect?: (windowId: string) => void,
	isWindowToolActive = false,
): void {
	if (!layers.windows) return;
	renderWindows(
		layers.windows,
		windows,
		metrics,
		selectedWindowId,
		isWindowEditMode,
		onWindowHover,
		onWindowSelect,
		isWindowToolActive,
	);
}

// ─── Doors ────────────────────────────────────────────────────────────────────

export function renderDoorsLayer(
	layers: PixiLayers,
	doors: DoorInstance[],
	doorColor: string,
	metrics: MapMetrics,
	wallStrokeColor: string,
	foundation: FoundationNode | null,
	selectedDoorId?: string | null,
	isDoorEditMode = false,
	onDoorHover?: (doorId: string | null) => void,
	onDoorSelect?: (doorId: string) => void,
	isDoorToolActive = false,
): void {
	if (!layers.doors) return;
	renderDoors(
		layers.doors,
		doors,
		doorColor,
		metrics,
		wallStrokeColor,
		foundation,
		selectedDoorId,
		isDoorEditMode,
		onDoorHover,
		onDoorSelect,
		isDoorToolActive,
	);
}

// ─── Spaces ───────────────────────────────────────────────────────────────────

export function renderSpacesLayer(params: {
	layers: PixiLayers;
	viewport: PIXI.Container;
	spaceVisuals: SpaceVisualInstance[];
	spaceTemplates: Map<string, SpaceVisualObject>;
	spaceAvailability: Map<string, SpaceAvailabilityStatus>;
	groupColors: Map<string, string>;
	spacePortraitData: Map<string, SpacePortraitData>;
	selectedSpaceId: string | null;
	selectedSpaceIds: string[];
	callbacksRef: React.RefObject<RenderCallbacks>;
	mapOrientation: MapOrientation;
	isEditMode: boolean;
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
	icons: IconInstance[];
	objects: ObjectInstance[];
	getViewportBounds: () => AABB | null;
}): void {
	const { layers, viewport } = params;
	if (!layers.spaces || !viewport) return;

	// Update admin mode state BEFORE rendering - handlers read this at runtime
	setAdminModeState(params.isEditMode, params.onPositionChange);
	setIconAdminModeState(params.isEditMode);
	setObjectAdminModeState(params.isEditMode, params.onPositionChange);
	// Update selected space IDs for multi-select support
	setSelectedSpaceIds(params.selectedSpaceIds);
	setSizeChangeCallback(params.callbacksRef.current.onSizeChange);
	// Set group position change callback for multi-select drag
	setGroupPositionChangeCallback(params.callbacksRef.current.onGroupPositionChange);
	// Group-dot dwell hover → React tooltip
	setGroupDotHoverCallback(params.callbacksRef.current.onHoverGroupDot);
	// Set duplicate callbacks for Alt+drag functionality
	if (params.isEditMode && params.onDuplicateEntity) {
		setSpaceDuplicateCallback(params.onDuplicateEntity);
		setIconDuplicateCallback(params.onDuplicateEntity);
		setObjectDuplicateCallback(params.onDuplicateEntity);
	} else {
		setSpaceDuplicateCallback(undefined);
		setIconDuplicateCallback(undefined);
		setObjectDuplicateCallback(undefined);
	}
	// Batch duplicate callback (multi-select Alt+drag / paste)
	if (params.isEditMode && params.onDuplicateBatch) {
		setSpaceDuplicateBatchCallback(params.onDuplicateBatch);
		setIconDuplicateBatchCallback(params.onDuplicateBatch);
		setObjectDuplicateBatchCallback(params.onDuplicateBatch);
	} else {
		setSpaceDuplicateBatchCallback(undefined);
		setIconDuplicateBatchCallback(undefined);
		setObjectDuplicateBatchCallback(undefined);
	}

	// Get viewport bounds for culling
	// Culling is performed inside renderSpaceVisuals() per-container
	const viewportBounds = params.getViewportBounds();

	renderSpaceVisuals(
		layers.spaces,
		params.spaceVisuals,
		params.spaceTemplates,
		params.spaceAvailability,
		params.groupColors,
		params.spacePortraitData,
		params.selectedSpaceId,
		params.selectedSpaceIds,
		(spaceId, addToSelection) => {
			params.callbacksRef.current.onSelectSpace(spaceId, addToSelection);
			if (!addToSelection) {
				// Only clear section/poi when not multi-selecting
				params.callbacksRef.current.onSelectSection(null);
				params.callbacksRef.current.onSelectVisual(null);
			}
		},
		(spaceId, globalX, globalY) => {
			if (spaceId && globalX !== undefined && globalY !== undefined) {
				params.callbacksRef.current.onHoverSpace(spaceId, {
					x: globalX,
					y: globalY,
				});
			} else {
				params.callbacksRef.current.onHoverSpace(null, null);
			}
		},
		params.mapOrientation,
		params.isEditMode,
		params.callbacksRef.current.onPositionChange,
		viewportBounds,
	);
}

// ─── Objects ──────────────────────────────────────────────────────────────────

export function renderObjectsLayer(params: {
	layers: PixiLayers;
	objects: ObjectInstance[];
	objectTemplates: Map<string, ObjectTemplate>;
	selectedVisualId: string | null;
	selectedVisualIds: string[];
	hoveredVisualId: string | null;
	isEditMode: boolean;
	isEditModeRef: React.RefObject<boolean>;
	callbacksRef: React.RefObject<RenderCallbacks>;
}): void {
	if (!params.layers.objects) return;

	// Update admin mode state BEFORE rendering - handlers read this at runtime
	setObjectAdminModeState(params.isEditMode, params.callbacksRef.current.onPositionChange);
	// Update selected IDs for multi-select support
	setSelectedObjectIds(params.selectedVisualIds);
	// Set group position change callback
	setObjectGroupPositionChangeCallback(params.callbacksRef.current.onGroupPositionChange);
	setSizeChangeCallback(params.callbacksRef.current.onSizeChange);

	renderObjects(
		params.layers.objects,
		params.objects,
		params.objectTemplates,
		params.selectedVisualId,
		params.hoveredVisualId,
		(poiId, addToSelection) => {
			params.callbacksRef.current.onSelectVisual(poiId, addToSelection);
		},
		(poiId) => {
			params.callbacksRef.current.onHoverVisual(poiId);
		},
		params.isEditMode,
		params.callbacksRef.current.onPositionChange,
		params.selectedVisualIds,
	);
}

// ─── Icons ────────────────────────────────────────────────────────────────────

export function renderIconsLayer(params: {
	layers: PixiLayers;
	icons: IconInstance[];
	iconTemplates: Map<string, IconTemplate>;
	selectedVisualId: string | null;
	selectedVisualIds: string[];
	hoveredVisualId: string | null;
	isEditMode: boolean;
	isEditModeRef: React.RefObject<boolean>;
	callbacksRef: React.RefObject<RenderCallbacks>;
	mapOrientation: MapOrientation;
}): void {
	if (!params.layers.icons) return;

	// Update admin mode state BEFORE rendering - handlers read this at runtime
	setIconAdminModeState(params.isEditMode);
	// Update selected IDs for multi-select support
	setSelectedIconIds(params.selectedVisualIds);
	// Set group position change callback
	setIconGroupPositionChangeCallback(params.callbacksRef.current.onGroupPositionChange);
	setSizeChangeCallback(params.callbacksRef.current.onSizeChange);

	renderIcons(
		params.layers.icons,
		params.icons,
		params.iconTemplates,
		params.selectedVisualId,
		params.hoveredVisualId,
		(poiId, addToSelection) => {
			params.callbacksRef.current.onSelectVisual(poiId, addToSelection);
		},
		(poiId) => {
			params.callbacksRef.current.onHoverVisual(poiId);
		},
		params.isEditMode,
		params.callbacksRef.current.onPositionChange,
		params.selectedVisualIds,
		params.mapOrientation,
	);
}

// ─── Labels (standalone text annotations) ──────────────────────────────────────

export function renderLabelsLayer(params: {
	layers: PixiLayers;
	labels: LabelInstance[];
	selectedVisualId: string | null;
	selectedVisualIds: string[];
	hoveredVisualId: string | null;
	isEditMode: boolean;
	callbacksRef: React.RefObject<RenderCallbacks>;
	mapOrientation: MapOrientation;
}): void {
	if (!params.layers.labels) return;

	// Update admin mode + selection state BEFORE rendering — handlers read at runtime.
	setLabelAdminModeState(params.isEditMode, params.callbacksRef.current.onPositionChange);
	setSelectedLabelIds(params.selectedVisualIds);
	setLabelGroupPositionChangeCallback(params.callbacksRef.current.onGroupPositionChange);

	renderLabels(
		params.layers.labels,
		params.labels,
		params.selectedVisualId,
		params.selectedVisualIds,
		params.hoveredVisualId,
		(labelId, addToSelection) => {
			params.callbacksRef.current.onSelectVisual(labelId, addToSelection);
		},
		(labelId) => {
			params.callbacksRef.current.onHoverVisual(labelId);
		},
		params.mapOrientation,
	);
}

// ─── Drawing Preview (Pen Tool) ───────────────────────────────────────────────

export function renderDrawingPreviewLayer(
	layers: PixiLayers,
	isDrawingSection: boolean,
	drawingPoints?: [number, number][],
): void {
	if (!layers.overlay) return;

	if (isDrawingSection && drawingPoints && drawingPoints.length > 0) {
		setDrawingPreviewState(drawingPoints, null, true);
		renderDrawingPreview(layers.overlay);
	} else {
		// Clear overlay when not drawing
		setDrawingPreviewState([], null, false);
		renderDrawingPreview(layers.overlay);
	}
}

// ─── Icon Selection ───────────────────────────────────────────────────────────

/** Update the selected icon ID for label interactivity in admin mode */
export function updateSelectedIconForLabel(
	selectedVisualId: string | null,
	icons: IconInstance[],
): void {
	const isIcon = selectedVisualId ? icons.some((i) => i.id === selectedVisualId) : false;
	setSelectedIconId(isIcon ? selectedVisualId : null);
}
