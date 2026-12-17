/**
 * Admin Canvas Store
 * Zustand store for the active tool, snapping, layer visibility/locking, edit mode management,
 * and bounding box management in Map Viewer admin mode.
 * Separate from section-edit-store to keep concerns isolated.
 */

import type { SpaceTypeCategory, TraceBounds } from "@/lib/api";
import { create } from "zustand";
import { ALL_STATIC_LAYERS, type LayerId, getStaticLayerId } from "./layer-utils";
import { useSelectionStore } from "./selection-store";

// Re-export layer types for consumers
export type { LayerId, StaticLayerId } from "./layer-utils";
export {
	isLayerVisible,
	isLayerLocked,
	getStaticLayerId,
	getParentLayerId,
	getAncestors,
	ALL_STATIC_LAYERS,
} from "./layer-utils";

// ── Types ──────────────────────────────────────────────────────────────

/** All canvas tools — one active at a time */
export type CanvasTool =
	| "select"
	| "pan"
	| "pen"
	| "fill"
	| "door"
	| "window"
	| "label"
	/** Draws a counter or places a stair, whichever Design tab is active. */
	| "shape";

export interface PendingTemplateDrop {
	type: "space" | "icon" | "object";
	templateId: string;
	/** Template size in map pixels. */
	width: number;
	height: number;
	/** Template art for the floating placement ghost: raw SVG markup, a
	 *  base64 data URI, or an https URL (custom uploads). Optional — the
	 *  ghost degrades to the outline-only preview without it. */
	svgData?: string;
	/** Icon tint hex captured from the palette's default-color picker at
	 *  arm time — stamped onto the created FloorIcon at placement. */
	color?: string;
	/** Object finish captured from the palette card's theme choice at arm
	 *  time — stamped onto the created FloorObject at placement. */
	theme?: import("@/lib/api").FloorObjectTheme;
}

// ── Defaults ───────────────────────────────────────────────────────────

const DEFAULT_LAYER_VISIBILITY: Record<string, boolean> = {
	walls: true,
	doors: true,
	floor: true,
	floorplan: true,
	areas: true,
	spaces: true,
	icons: true,
	objects: true,
};

const DEFAULT_LAYER_LOCKED: Record<string, boolean> = {
	walls: false,
	doors: false,
	floor: true,
	floorplan: true,
	areas: false,
	spaces: false,
	icons: false,
	objects: false,
};

/** Padding added around content when auto-detecting bounding box */
const BOUNDING_BOX_PADDING = 48;

/** Reach of the wall-midpoint snap for doors and windows, in map pixels. */
const WALL_MIDPOINT_REACH = 8;

/** Midpoint snap reach for a door or window being placed: zero with snap off. */
export function getWallMidpointReach(): number {
	return useAdminCanvasStore.getState().snapEnabled ? WALL_MIDPOINT_REACH : 0;
}

// ── Store ──────────────────────────────────────────────────────────────

interface AdminCanvasState {
	// Active tool — single source of truth, one at a time
	activeTool: CanvasTool;
	setActiveTool: (tool: CanvasTool) => void;

	// Spacebar pan override — temporarily shows pan, restores previous tool on release
	isSpacePanning: boolean;
	_toolBeforeSpace: CanvasTool | null;
	startSpacePan: () => void;
	endSpacePan: () => void;

	// Pending creation state (space area linking — data only, not tool state).
	// Carries the space type's id + category; display strings are resolved
	// from the live SpaceType at create time.
	pendingSpaceArea: { spaceTypeId: string; category: SpaceTypeCategory } | null;
	setPendingSpaceArea: (spaceTypeId: string, category: SpaceTypeCategory) => void;
	clearPendingSpaceArea: () => void;

	// Pending template for click-to-place (set by function panel / resource palette)
	pendingTemplate: PendingTemplateDrop | null;
	setPendingTemplate: (data: PendingTemplateDrop | null) => void;

	// Default tint for newly placed icons (session-level; the icon palette's
	// "Default Color" picker writes here; grey = the authored icon base)
	iconDefaultColor: string;
	setIconDefaultColor: (hex: string) => void;

	// Snapping: alignment guides for pieces, vertex alignment while drawing,
	// the wall-midpoint snap for doors and windows
	snapEnabled: boolean;
	setSnapEnabled: (enabled: boolean) => void;

	// Layer visibility (Record<string, boolean> for static + dynamic layer IDs)
	layerVisibility: Record<string, boolean>;
	toggleLayerVisibility: (layer: LayerId) => void;
	/** Reset all layer visibility to defaults (everything visible). */
	resetLayerVisibility: () => void;

	// Layer locking
	layerLocked: Record<string, boolean>;
	toggleLayerLocked: (layer: LayerId) => void;

	// Edit mode management
	activeEditLayer: LayerId | null;
	savedLayerLocks: Record<string, boolean> | null;
	/**
	 * Enter edit mode for a layer. Saves current lock state, locks everything
	 * except the target layer and its ancestors.
	 * If the same layer is already active, toggles off (calls exitEditMode).
	 */
	enterEditMode: (layerId: LayerId) => void;
	/**
	 * Exit the current edit mode. Restores saved lock state and closes
	 * any open detail panels (floor/floorplan).
	 */
	exitEditMode: () => void;
	/**
	 * Ensure a dynamic layer entry exists in visibility/locked maps.
	 * Lazy-initializes with visible=true, locked=false.
	 */
	ensureDynamicLayer: (layerId: LayerId) => void;

	// Floor detail panel (floor appearance only)
	isFloorPanelOpen: boolean;
	setFloorPanelOpen: (open: boolean) => void;

	// Floorplan detail panel (background image)
	isFloorplanPanelOpen: boolean;
	setFloorplanPanelOpen: (open: boolean) => void;

	// Bounding box — live working copy during admin mode
	boundingBox: TraceBounds | null;
	/** Set bounding box (e.g., from trace.bounds on admin mode enter) */
	setBoundingBox: (bounds: TraceBounds | null) => void;
	/**
	 * Auto-detect bounding box from content bounds.
	 * Adds BOUNDING_BOX_PADDING around content.
	 * @param contentBounds - Computed content bounds (from calculateContentBounds)
	 * @param force - If true, overwrite existing bounding box
	 * @returns true if bounding box was set/updated
	 */
	autoDetectBoundingBox: (
		contentBounds: { x: number; y: number; width: number; height: number },
		force?: boolean,
	) => boolean;
	/**
	 * Auto-expand bounding box if content exceeds current bounds.
	 * Only grows, never shrinks.
	 */
	autoExpandBoundingBox: (contentBounds: {
		x: number;
		y: number;
		width: number;
		height: number;
	}) => void;

	// Wall drawing mode (exterior/interior edge type for new edges)
	wallDrawingMode: "exterior" | "interior";
	setWallDrawingMode: (mode: "exterior" | "interior") => void;

	// Reset (call when exiting admin mode)
	reset: () => void;
}

export const useAdminCanvasStore = create<AdminCanvasState>((set, get) => ({
	// Active tool — single source of truth
	activeTool: "select" as CanvasTool,
	setActiveTool: (tool) => {
		set({
			activeTool: tool,
			pendingSpaceArea: tool === "pen" || tool === "fill" ? get().pendingSpaceArea : null,
			pendingTemplate: null,
			isSpacePanning: false,
			_toolBeforeSpace: null,
		});
	},

	// Spacebar pan override
	isSpacePanning: false,
	_toolBeforeSpace: null,
	startSpacePan: () => {
		const { activeTool, isSpacePanning } = get();
		if (isSpacePanning) return;
		set({
			isSpacePanning: true,
			_toolBeforeSpace: activeTool,
			activeTool: "pan" as CanvasTool,
		});
	},
	endSpacePan: () => {
		const { _toolBeforeSpace, isSpacePanning } = get();
		if (!isSpacePanning) return;
		const restored = (_toolBeforeSpace ?? "select") as CanvasTool;
		set({
			isSpacePanning: false,
			activeTool: restored,
			_toolBeforeSpace: null,
		});
	},

	// Pending creation state (data only)
	pendingSpaceArea: null,
	setPendingSpaceArea: (spaceTypeId, category) => {
		set({ pendingSpaceArea: { spaceTypeId, category } });
	},
	clearPendingSpaceArea: () => set({ pendingSpaceArea: null }),

	// Default icon tint (see lib/icon-colors.ts — grey is the authored base)
	iconDefaultColor: "#8A8578",
	setIconDefaultColor: (hex) => set({ iconDefaultColor: hex }),

	// Pending template
	pendingTemplate: null,
	setPendingTemplate: (data) => {
		set({ pendingTemplate: data });
		// Mutual exclusion: queuing a picker template clears any map selection
		if (data) {
			const selectionStore = useSelectionStore.getState();
			if (selectionStore.selection.type !== "none") {
				selectionStore.clearSelection();
			}
		}
	},

	// Snapping
	snapEnabled: true,
	setSnapEnabled: (enabled) => set({ snapEnabled: enabled }),

	// Layer visibility
	layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
	toggleLayerVisibility: (layer) => {
		const { layerVisibility } = get();
		set({
			layerVisibility: {
				...layerVisibility,
				[layer]: !(layerVisibility[layer] ?? true),
			},
		});
	},
	resetLayerVisibility: () => {
		set({ layerVisibility: { ...DEFAULT_LAYER_VISIBILITY } });
	},

	// Layer locking
	layerLocked: { ...DEFAULT_LAYER_LOCKED },
	toggleLayerLocked: (layer) => {
		const { layerLocked } = get();
		set({
			layerLocked: {
				...layerLocked,
				[layer]: !(layerLocked[layer] ?? false),
			},
		});
	},

	// Edit mode
	activeEditLayer: null,
	savedLayerLocks: null,

	enterEditMode: (layerId) => {
		const state = get();

		// Toggle off if same layer
		if (state.activeEditLayer === layerId) {
			get().exitEditMode();
			return;
		}

		// Save current lock state (only if not already saved from a previous mode)
		const savedLocks = state.savedLayerLocks ?? { ...state.layerLocked };

		// Lock EVERYTHING, then unlock ONLY the target layer
		const newLocked: Record<string, boolean> = {};
		for (const layer of ALL_STATIC_LAYERS) {
			newLocked[layer] = true;
		}

		// Unlock the target layer (static ID for static layers, or both static + dynamic)
		const staticId = getStaticLayerId(layerId);
		newLocked[staticId] = false;
		if (layerId.includes(":")) {
			newLocked[layerId] = false;
		}

		set({
			activeEditLayer: layerId,
			savedLayerLocks: savedLocks,
			layerLocked: newLocked,
			// Open corresponding detail panel
			isFloorPanelOpen: layerId === "floor",
			isFloorplanPanelOpen: layerId === "floorplan",
		});
	},

	exitEditMode: () => {
		const state = get();
		if (!state.activeEditLayer) return;

		const restored = state.savedLayerLocks ?? { ...DEFAULT_LAYER_LOCKED };

		set({
			activeEditLayer: null,
			savedLayerLocks: null,
			layerLocked: restored,
			isFloorPanelOpen: false,
			isFloorplanPanelOpen: false,
			wallDrawingMode: "exterior",
		});
	},

	ensureDynamicLayer: (layerId) => {
		const { layerVisibility, layerLocked } = get();
		if (layerVisibility[layerId] === undefined) {
			set({
				layerVisibility: { ...layerVisibility, [layerId]: true },
				layerLocked: { ...layerLocked, [layerId]: false },
			});
		}
	},

	// Floor detail panel
	isFloorPanelOpen: false,
	setFloorPanelOpen: (open) => set({ isFloorPanelOpen: open }),

	// Floorplan detail panel
	isFloorplanPanelOpen: false,
	setFloorplanPanelOpen: (open) => set({ isFloorplanPanelOpen: open }),

	// Bounding box
	boundingBox: null,

	setBoundingBox: (bounds) => set({ boundingBox: bounds }),

	autoDetectBoundingBox: (contentBounds, force) => {
		const { boundingBox } = get();

		// Don't overwrite existing unless forced
		if (!force && boundingBox) return false;

		const { x, y, width, height } = contentBounds;
		if (width <= 0 || height <= 0) return false;

		const rawX = x - BOUNDING_BOX_PADDING;
		const rawY = y - BOUNDING_BOX_PADDING;
		const rawW = width + BOUNDING_BOX_PADDING * 2;
		const rawH = height + BOUNDING_BOX_PADDING * 2;

		const left = Math.floor(rawX);
		const top = Math.floor(rawY);
		const newBounds: TraceBounds = {
			x: left,
			y: top,
			width: Math.ceil(rawX + rawW) - left,
			height: Math.ceil(rawY + rawH) - top,
		};

		// Check if bounds actually changed meaningfully
		if (
			boundingBox &&
			Math.abs(boundingBox.x - newBounds.x) < 1 &&
			Math.abs(boundingBox.y - newBounds.y) < 1 &&
			Math.abs(boundingBox.width - newBounds.width) < 1 &&
			Math.abs(boundingBox.height - newBounds.height) < 1
		) {
			return false;
		}

		set({ boundingBox: newBounds });
		return true;
	},

	autoExpandBoundingBox: (contentBounds) => {
		const { boundingBox } = get();

		if (!boundingBox) {
			// No bounding box yet — auto-detect instead
			get().autoDetectBoundingBox(contentBounds);
			return;
		}

		const { x, y, width, height } = contentBounds;
		if (width <= 0 || height <= 0) return;

		// Content bounds with padding
		const needMinX = x - BOUNDING_BOX_PADDING;
		const needMinY = y - BOUNDING_BOX_PADDING;
		const needMaxX = x + width + BOUNDING_BOX_PADDING;
		const needMaxY = y + height + BOUNDING_BOX_PADDING;

		// Current bounding box edges
		const curMinX = boundingBox.x;
		const curMinY = boundingBox.y;
		const curMaxX = boundingBox.x + boundingBox.width;
		const curMaxY = boundingBox.y + boundingBox.height;

		// Only expand, never shrink
		let newMinX = Math.min(curMinX, needMinX);
		let newMinY = Math.min(curMinY, needMinY);
		let newMaxX = Math.max(curMaxX, needMaxX);
		let newMaxY = Math.max(curMaxY, needMaxY);

		newMinX = Math.floor(newMinX);
		newMinY = Math.floor(newMinY);
		newMaxX = Math.ceil(newMaxX);
		newMaxY = Math.ceil(newMaxY);

		// Check if any expansion is needed
		if (
			Math.abs(newMinX - curMinX) < 1 &&
			Math.abs(newMinY - curMinY) < 1 &&
			Math.abs(newMaxX - curMaxX) < 1 &&
			Math.abs(newMaxY - curMaxY) < 1
		) {
			return;
		}

		set({
			boundingBox: {
				x: newMinX,
				y: newMinY,
				width: newMaxX - newMinX,
				height: newMaxY - newMinY,
			},
		});
	},

	// Wall drawing mode
	wallDrawingMode: "exterior" as const,
	setWallDrawingMode: (mode) => set({ wallDrawingMode: mode }),

	// Reset
	reset: () => {
		set({
			activeTool: "select" as CanvasTool,
			isSpacePanning: false,
			_toolBeforeSpace: null,
			pendingSpaceArea: null,
			pendingTemplate: null,
			snapEnabled: true,
			layerVisibility: { ...DEFAULT_LAYER_VISIBILITY },
			layerLocked: { ...DEFAULT_LAYER_LOCKED },
			activeEditLayer: null,
			savedLayerLocks: null,
			isFloorPanelOpen: false,
			isFloorplanPanelOpen: false,
			boundingBox: null,
			wallDrawingMode: "exterior",
		});
	},
}));
