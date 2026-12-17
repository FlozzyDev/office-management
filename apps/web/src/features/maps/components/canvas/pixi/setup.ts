/**
 * PixiJS Application Setup
 * Initializes the PixiJS application with all required layers
 */

import * as PIXI from "pixi.js";
import { initStarfield } from "./renderers/starfield";

/** Daytime canvas clear color — warm cream, the cozy default. */
export const BACKGROUND_COLOR_DAY = 0xe9e2cd;
/** Nighttime canvas clear color — a warm dark grey (sits in the same
 *  family as the gray-950 palette token, slightly warm-shifted so it
 *  doesn't read as a cold corporate black). `useDynamicShadows` lerps
 *  between this and the daytime cream on the same `nightFactor` that
 *  drives the moonlit overlay, so outside the building dims down to
 *  "lights out" in sync with the interior wash. */
export const BACKGROUND_COLOR_NIGHT = 0x252220;

const BACKGROUND_COLOR = BACKGROUND_COLOR_DAY;

/**
 * Layer references for updating content
 */
export interface PixiLayers {
	/** Background floorplan image (reference tracing layer) */
	backgroundImage: PIXI.Container;
	floor: PIXI.Container;
	/** Exterior-wall drop shadow on the cream background (live mode only). */
	exteriorShadows: PIXI.Container;
	/** Sun-driven cast shadows (live mode only). Sits ABOVE sections,
	 *  objects, AND spaces — so wall shadows fall ACROSS desks and
	 *  decorative items the way they would on a real floor. Still below
	 *  walls / doors / windows / icons, since those are either the things
	 *  casting the shadows or floating annotations. */
	dynamicShadows: PIXI.Container;
	/** Moonlit blue tint applied over the building footprint when the office
	 *  is closed (live mode outside working hours, or dev override scrolled
	 *  to off-hours). Sits above icons so the whole interior reads as "night". */
	nightOverlay: PIXI.Container;
	walls: PIXI.Container;
	sections: PIXI.Container;
	/** Draws the zone labels of the sections layer above the furniture and
	 *  walls. The labels stay children of their sections. */
	zoneLabels: PIXI.RenderLayer;
	/** Subtle sun-driven per-entity drop shadows (desks/objects/icons) —
	 *  under the entities so they read as cast on the floor. Same
	 *  live-mode/override gate + twilight fade as dynamicShadows. */
	entityShadows: PIXI.Container;
	/** Wall-color filler polygons (drawn from Walls → Filler). Sits above
	 *  walls / sections / spaces / objects so it paints over gaps as the
	 *  user intends. Doors / windows / icons stay above it so functional
	 *  annotations remain visible. */
	fillers: PIXI.Container;
	doors: PIXI.Container;
	/** Double-door lines and, while editing, opening outlines. Above doors. */
	doorDetails: PIXI.Container;
	/** Stairs, drawn from map-core shapes. Above zones, below counters and furniture. */
	stairs: PIXI.Container;
	/** Counters, cabinets and panels, drawn from map-core shapes. Just under the furniture. */
	rects: PIXI.Container;
	/** Outline and handles of the selected counter or stair, and the counter being drawn. */
	drawnEdit: PIXI.Container;
	spaces: PIXI.Container;
	objects: PIXI.Container;
	icons: PIXI.Container;
	/** Standalone text labels (annotations). Sits above icons so text is never
	 *  occluded by map content; below the night overlay + selection overlay. */
	labels: PIXI.Container;
	/** Windows placed along walls (live + admin). Sits above walls, below doors. */
	windows: PIXI.Container;
	/** Foundation edit visuals (editable vertices/edges) — above walls, below overlay */
	foundationEdit: PIXI.Container;
	/** Section vertex handles (admin edit mode) — above all visual content so handles are never occluded by walls/doors/icons */
	sectionEdit: PIXI.Container;
	overlay: PIXI.Container;
	/** Pen tool pending path preview (dashed line from active vertex to cursor) */
	pendingPath: PIXI.Container;
	/** Hover footprint preview shown when an icon/object/space template is pending placement */
	placementPreview: PIXI.Container;
	/** Hover footprint preview shown when the door tool is over a valid wall */
	doorPreview: PIXI.Container;
	/** Hover footprint preview shown when the Label tool is active */
	labelPreview: PIXI.Container;
	/** Drag-preview rectangle shown while placing a window */
	windowPreview: PIXI.Container;
	/** Snap alignment guides shown during drag operations in admin mode */
	snapGuides: PIXI.Container;
	/** Bounding box dashed border (admin mode, visual-only) */
	boundingBox: PIXI.Container;
}

/**
 * Initialize PixiJS application with layer structure.
 * The viewport container handles pan/zoom; layer order is the
 * `viewport.addChild` sequence at the end of this function.
 */
export async function initializePixiApp(container: HTMLElement): Promise<{
	app: PIXI.Application;
	viewport: PIXI.Container;
	layers: PixiLayers;
}> {
	// Prefer WebGPU; Pixi falls back to WebGL automatically when it is
	// unavailable. Diagnostic for the batch-geometry artifacts (2026-10-27):
	// WebGL buffer updates are deferred and only the last one between frames
	// is kept, WebGPU uploads immediately. See project memory
	// "pixi-batch-artifacts".
	const app = new PIXI.Application();
	try {
		await app.init({
			resizeTo: container,
			backgroundColor: BACKGROUND_COLOR,
			antialias: true,
			// Cap resolution at 2 to reduce GPU memory usage on high-DPI displays
			resolution: Math.min(window.devicePixelRatio || 1, 2),
			autoDensity: true,
			preference: "webgpu",
			// No `powerPreference`: Chrome ignores it for WebGPU on Windows and
			// logs a warning every init (crbug.com/369219127).
		});
		console.info(`[PixiJS] renderer: ${app.renderer.name}`);
	} catch (initError) {
		console.error("PixiJS init failed, trying with lower settings:", initError);
		// Fallback with minimal settings
		try {
			await app.init({
				resizeTo: container,
				backgroundColor: BACKGROUND_COLOR,
				antialias: false,
				resolution: 1,
				autoDensity: true,
				preference: "webgl",
			});
		} catch (fallbackError) {
			console.error("PixiJS fallback init also failed:", fallbackError);
			throw new Error(
				"Failed to initialize WebGL renderer. " +
					"GPU resources may be exhausted. " +
					"Please close other browser tabs and refresh, or restart your browser.",
			);
		}
	}

	// Add canvas to container
	container.appendChild(app.canvas as HTMLCanvasElement);

	// Screen-space night sky BELOW the pan/zoom viewport — stars stay put
	// while the map pans/zooms. Driven by useDynamicShadows' nightFactor;
	// invisible and zero-cost during the day.
	app.stage.addChild(initStarfield(app));

	// Create viewport container (for pan/zoom transform)
	const viewport = new PIXI.Container();
	app.stage.addChild(viewport);

	// Create snap guides container (visual-only, hidden by default)
	const snapGuides = new PIXI.Container();
	snapGuides.eventMode = "none";
	snapGuides.visible = false;
	snapGuides.label = "snap-guides";

	// Create bounding box container (admin mode, visual-only, hidden by default)
	const boundingBoxLayer = new PIXI.Container();
	boundingBoxLayer.eventMode = "none";
	boundingBoxLayer.visible = false;
	boundingBoxLayer.label = "bounding-box";

	// Create foundation edit container (hidden by default, visual-only)
	const foundationEdit = new PIXI.Container();
	foundationEdit.eventMode = "none";
	foundationEdit.visible = false;
	foundationEdit.label = "foundation-edit";

	// Create section edit container (vertex handles for the active editing section).
	// Sits above all visual content (walls, doors, icons, overlay) so vertex
	// handles are never occluded. Visual-only — hit-testing is mathematical
	// in useSectionVertexEditing, not via PIXI events.
	const sectionEdit = new PIXI.Container();
	sectionEdit.eventMode = "none";
	sectionEdit.label = "section-edit";

	// Create pending path container for pen tool preview (visual-only)
	const pendingPath = new PIXI.Container();
	pendingPath.eventMode = "none";
	pendingPath.label = "pending-path";

	// Create placement preview container for icon/object/space hover footprint (visual-only)
	const placementPreview = new PIXI.Container();
	placementPreview.eventMode = "none";
	placementPreview.label = "placement-preview";

	// Create door preview container for door-tool wall hover footprint (visual-only)
	const doorPreview = new PIXI.Container();
	doorPreview.eventMode = "none";
	doorPreview.label = "door-preview";

	// Create label preview container for label-tool hover footprint (visual-only)
	const labelPreview = new PIXI.Container();
	labelPreview.eventMode = "none";
	labelPreview.label = "label-preview";

	// Create window preview container for window-tool drag preview (visual-only)
	const windowPreview = new PIXI.Container();
	windowPreview.eventMode = "none";
	windowPreview.label = "window-preview";

	// Create background image container (below everything, interactive in admin floorplan edit mode)
	const backgroundImageLayer = new PIXI.Container();
	backgroundImageLayer.eventMode = "auto";
	backgroundImageLayer.label = "background-image";

	// Create layer containers
	const layers: PixiLayers = {
		backgroundImage: backgroundImageLayer,
		floor: new PIXI.Container(),
		exteriorShadows: new PIXI.Container(),
		dynamicShadows: new PIXI.Container(),
		nightOverlay: new PIXI.Container(),
		walls: new PIXI.Container(),
		sections: new PIXI.Container(),
		zoneLabels: new PIXI.RenderLayer(),
		entityShadows: new PIXI.Container(),
		fillers: new PIXI.Container(),
		windows: new PIXI.Container(),
		doors: new PIXI.Container(),
		doorDetails: new PIXI.Container(),
		stairs: new PIXI.Container(),
		rects: new PIXI.Container(),
		drawnEdit: new PIXI.Container(),
		spaces: new PIXI.Container(),
		objects: new PIXI.Container(),
		icons: new PIXI.Container(),
		labels: new PIXI.Container(),
		foundationEdit,
		sectionEdit,
		overlay: new PIXI.Container(),
		pendingPath,
		placementPreview,
		doorPreview,
		labelPreview,
		windowPreview,
		snapGuides,
		boundingBox: boundingBoxLayer,
	};

	// Objects are z-sorted so OVERLAY objects (e.g. Sink, placed on top of
	// counters) render above their siblings — zIndex is assigned per template
	// in renderers/objects/render.ts. Sorting also makes PIXI hit-test the
	// raised object first, so clicks land on the sink, not the counter.
	layers.objects.sortableChildren = true;

	// Walls, floor, and shadow layers are visual-only — disable pointer
	// events so clicks pass through to interactive layers (spaces, sections)
	// below.
	layers.walls.eventMode = "none";
	layers.floor.eventMode = "none";
	layers.exteriorShadows.eventMode = "none";
	layers.dynamicShadows.eventMode = "none";
	layers.entityShadows.eventMode = "none";
	layers.nightOverlay.eventMode = "none";
	layers.stairs.eventMode = "none";
	layers.rects.eventMode = "none";
	layers.doorDetails.eventMode = "none";
	layers.drawnEdit.eventMode = "none";

	// Add layers in order (bottom to top)
	// Floor fill (background-sections from SVG) at the very bottom
	// Sections above floor, but below spaces and walls
	// Walls on top of sections/spaces so wall edges cover section highlights
	// Doors and icons above walls (doors sit on wall edges, icons overlay everything)
	viewport.addChild(layers.backgroundImage); // Background floorplan image (absolute bottom)
	viewport.addChild(layers.floor); // Floor fill (background polygon)
	viewport.addChild(layers.exteriorShadows); // Building drop-shadow on cream (live mode only)
	viewport.addChild(layers.sections); // Section polygons (areas)
	viewport.addChild(layers.stairs); // Stairs (plain shapes)
	viewport.addChild(layers.rects); // Counters, cabinets, panels (plain shapes), under the furniture
	viewport.addChild(layers.entityShadows); // Per-entity sun shadows, cast on the floor beneath furniture/desks
	viewport.addChild(layers.objects); // Objects (rugs, furniture) — shadows fall ACROSS these
	viewport.addChild(layers.spaces); // Spaces (desks) — shadows fall ACROSS these too
	viewport.addChild(layers.dynamicShadows); // Sun-cast wall shadows, ON TOP of areas/objects/spaces but BELOW walls so the things casting them still pop
	viewport.addChild(layers.walls); // Wall strokes (transparent bg) on top
	viewport.addChild(layers.fillers); // Wall-color filler polygons (mask wall gaps), above walls but below doors/windows
	viewport.addChild(layers.foundationEdit); // Foundation edit visuals (above walls, below doors)
	viewport.addChild(layers.windows); // Windows above walls, below doors (glass on the wall stroke)
	viewport.addChild(layers.doors); // Doors above walls (sit on wall edges)
	viewport.addChild(layers.doorDetails); // Double-door lines and opening outlines
	viewport.addChild(layers.zoneLabels); // Zone labels, drawn here though they live in `sections`
	viewport.addChild(layers.icons); // Icons above everything (text, POI markers)
	viewport.addChild(layers.labels); // Standalone text annotations (above icons)
	viewport.addChild(layers.nightOverlay); // Moonlit blue tint when closed (above all interior visuals)
	viewport.addChild(layers.overlay); // Selection/hover highlights always on top
	viewport.addChild(layers.sectionEdit); // Section vertex handles always above visual content
	viewport.addChild(layers.drawnEdit); // Counter and stair selection handles
	viewport.addChild(layers.pendingPath); // Pen tool pending path preview (above overlay)
	viewport.addChild(layers.placementPreview); // Template placement hover outline (above overlay)
	viewport.addChild(layers.doorPreview); // Door tool wall hover footprint (above overlay)
	viewport.addChild(layers.labelPreview); // Label tool hover footprint (above overlay)
	viewport.addChild(layers.windowPreview); // Window tool drag preview (above overlay)
	viewport.addChild(layers.snapGuides); // Snap alignment guides during drag (above overlay)
	viewport.addChild(layers.boundingBox); // Bounding box dashed border (admin mode)

	return { app, viewport, layers };
}
