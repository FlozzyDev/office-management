/**
 * Pending Path Renderer for Map Viewer
 *
 * Renders a dashed preview line from the active foundation vertex to the
 * cursor position when the wall pen is active. The line's color and weight
 * follow the active wall drawing mode — dark walnut + thick for exterior,
 * sage + thin for interior — matching the per-mode pen cursors and the
 * ActiveToolPill, so the armed wall type is visible mid-draw.
 *
 * Also renders the click-to-close cue: when the cursor is within vertex hit
 * range of an existing vertex, the preview endpoint snaps to that vertex and
 * an amber ring highlights it — "clicking here connects" (and, on the chain's
 * starting point, "clicking here closes the shape").
 *
 * The endpoint is held to 45-degree steps from the active vertex (Shift
 * frees the angle) and lines up with other vertices, with a guide line.
 * Uses module-level state for RAF-driven updates (no React re-renders).
 */

import * as PIXI from "pixi.js";
import { useAdminCanvasStore } from "../../../../store/admin-canvas-store";
import { useFoundationEditStore } from "../../../../store/foundation-edit-store";
import { resolveWallPenTarget } from "../../wall-pen-target";
import { getFloorMetrics } from "../floor-metrics";
import { clearContainer } from "../utils/clear-container";
import { drawDashedLine } from "../utils/dashed-line";
import { addDrawGuides } from "./draw-guides";
import { getDraft } from "../../../../store/map-draft-store";

interface Point {
	x: number;
	y: number;
}

/** Per-mode preview styling — mirrors the wall pen cursors + ActiveToolPill. */
const EXTERIOR_PREVIEW_COLOR = 0x7a5c3e;
const INTERIOR_PREVIEW_COLOR = 0x5c9069;
const PREVIEW_LINE_ALPHA = 1.0;
const PREVIEW_DASH_LENGTH = 6;
const PREVIEW_GAP_LENGTH = 4;

/** Snap-cue ring color — warm amber (attention, not danger). */
const SNAP_RING_COLOR = 0xdaa14a;

// ── Module-level state for RAF-driven updates ────────────────────────────────

let currentActiveVertex: Point | null = null;
let currentCursorPos: Point | null = null;
let currentFreeAngle = false;

/**
 * Update the pending path state (called from PixiMapCanvas on pointermove / keydown)
 */
export function setPendingPathState(
	activeVertex: Point | null,
	cursorPos: Point | null,
	freeAngle: boolean,
): void {
	currentActiveVertex = activeVertex;
	currentCursorPos = cursorPos;
	currentFreeAngle = freeAngle;
}

/**
 * Render the pending path preview into the given container.
 * Reads from module-level state set via setPendingPathState().
 */
export function renderPendingPath(container: PIXI.Container): void {
	clearContainer(container);

	if (!currentActiveVertex || !currentCursorPos) return;

	const previewGraphics = new PIXI.Graphics();
	previewGraphics.label = "pending_path_preview";

	// The same target a click would commit: an existing vertex, else the
	// drawing snap, else an existing wall under the snapped point. The
	// pendingPath layer is a direct viewport child, so its parent's scale is
	// the zoom.
	const foundationState = useFoundationEditStore.getState();
	const activeId = foundationState.vertexSelection.activeId;
	const scale = container.parent?.scale.x ?? 1;
	const target = resolveWallPenTarget(
		currentCursorPos,
		getDraft().foundation,
		activeId,
		scale,
		currentFreeAngle,
		getFloorMetrics(),
	);
	const targetX = target.x;
	const targetY = target.y;
	const snapVertex = target.vertexId && target.vertexId !== activeId ? target : null;

	addDrawGuides(container, target.guides, target, scale);

	// Draw dashed line from active vertex to cursor/constrained target
	drawDashedLine(
		previewGraphics,
		currentActiveVertex.x,
		currentActiveVertex.y,
		targetX,
		targetY,
		PREVIEW_DASH_LENGTH,
		PREVIEW_GAP_LENGTH,
	);

	// Color + weight follow the active wall type so the mode is visible
	// mid-draw (exterior walls render ~2x the thickness of interior ones).
	const { wallDrawingMode } = useAdminCanvasStore.getState();
	const isInterior = wallDrawingMode === "interior";
	previewGraphics.stroke({
		width: isInterior ? 3 : 6,
		color: isInterior ? INTERIOR_PREVIEW_COLOR : EXTERIOR_PREVIEW_COLOR,
		alpha: PREVIEW_LINE_ALPHA,
	});

	// Amber ring on the snap target — "clicking here connects".
	if (snapVertex) {
		previewGraphics
			.circle(snapVertex.x, snapVertex.y, 12 / scale)
			.stroke({ width: 3 / scale, color: SNAP_RING_COLOR, alpha: 0.9 });
	}

	container.addChild(previewGraphics);
}
