/**
 * Alignment guides for the builder.
 *
 * Finds the nearest centre or edge alignment between a moving box and the
 * other pieces, and draws the cyan dashed guide lines.
 */

import * as PIXI from "pixi.js";
import { drawDashedLine } from "../utils/dashed-line";

// ── Guide Styling ─────────────────────────────────────────────────────────

const GUIDE_COLOR = 0x00bcd4; // cyan-500
/** Base line width in SCREEN px — divided by viewport scale at render time. */
const GUIDE_WIDTH = 1.5;
const GUIDE_ALPHA = 0.8;
const DASH_LENGTH = 8;
const GAP_LENGTH = 4;

// ── Snap Threshold ────────────────────────────────────────────────────────

/** Distance in world coordinates within which items are considered aligned */
const SNAP_THRESHOLD = 5;

// ── Types ─────────────────────────────────────────────────────────────────

interface AlignmentGuide {
	type: "horizontal" | "vertical";
	position: number;
	start: number;
	end: number;
}

/** Axis-aligned box around a piece (top-left origin), rotation included. */
export interface SnapItem {
	id: string;
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface SnapResult {
	guides: AlignmentGuide[];
	snappedX: number | null;
	snappedY: number | null;
}

// ── Module State ──────────────────────────────────────────────────────────

/** Cached graphics object — reused across frames to reduce allocation */
let cachedGraphics: PIXI.Graphics | null = null;

/**
 * Per-drag candidate snapshot. Built at drag START from the base snapItems
 * with (a) each item's position replaced by its unsaved drag override when
 * one exists (the base list only knows SAVED layout positions — aligning
 * against a moved-but-unsaved desk would otherwise target its old spot),
 * and (b) the primary + every group-drag sibling excluded.
 * Null outside a drag.
 */
let activeSnapCandidates: SnapItem[] | null = null;

export function setActiveSnapCandidates(candidates: SnapItem[] | null): void {
	activeSnapCandidates = candidates;
}

export function getActiveSnapCandidates(): SnapItem[] | null {
	return activeSnapCandidates;
}

// ── Calculate Snap Guides ─────────────────────────────────────────────────

interface AxisBox {
	start: number;
	size: number;
	crossStart: number;
	crossEnd: number;
}

interface AxisSnap {
	/** Snapped start (left or top) of the dragged box. */
	start: number;
	/** Where the guide line sits on this axis. */
	position: number;
	crossStart: number;
	crossEnd: number;
}

/**
 * Nearest alignment on one axis: centre to centre, or any edge of the
 * dragged box to any edge of another box.
 */
function nearestAxisSnap(dragged: AxisBox, others: AxisBox[], threshold: number): AxisSnap | null {
	let best = null as AxisSnap | null;
	let bestDistance = threshold;
	const consider = (other: AxisBox, draggedAnchor: number, target: number) => {
		const distance = Math.abs(dragged.start + draggedAnchor - target);
		if (distance >= bestDistance) return;
		bestDistance = distance;
		best = {
			start: target - draggedAnchor,
			position: target,
			crossStart: Math.min(dragged.crossStart, other.crossStart),
			crossEnd: Math.max(dragged.crossEnd, other.crossEnd),
		};
	};
	for (const other of others) {
		consider(other, dragged.size / 2, other.start + other.size / 2);
		for (const draggedEdge of [0, dragged.size]) {
			consider(other, draggedEdge, other.start);
			consider(other, draggedEdge, other.start + other.size);
		}
	}
	return best;
}

/**
 * Alignment guides for a dragged box against the other boxes: per axis, the
 * nearest centre or edge match within `threshold`. Returns the guides to
 * draw and the snapped top-left, null on an axis with no match.
 */
export function calculateSnapGuides(
	draggedItem: SnapItem,
	otherItems: SnapItem[],
	threshold = SNAP_THRESHOLD,
): SnapResult {
	const others = otherItems.filter((item) => item.id !== draggedItem.id);
	const xBox = (i: SnapItem): AxisBox => ({
		start: i.x,
		size: i.width,
		crossStart: i.y,
		crossEnd: i.y + i.height,
	});
	const yBox = (i: SnapItem): AxisBox => ({
		start: i.y,
		size: i.height,
		crossStart: i.x,
		crossEnd: i.x + i.width,
	});

	const snapX = nearestAxisSnap(xBox(draggedItem), others.map(xBox), threshold);
	const snapY = nearestAxisSnap(yBox(draggedItem), others.map(yBox), threshold);

	const guides: AlignmentGuide[] = [];
	if (snapX) {
		guides.push({
			type: "vertical",
			position: snapX.position,
			start: snapX.crossStart,
			end: snapX.crossEnd,
		});
	}
	if (snapY) {
		guides.push({
			type: "horizontal",
			position: snapY.position,
			start: snapY.crossStart,
			end: snapY.crossEnd,
		});
	}
	return { guides, snappedX: snapX?.start ?? null, snappedY: snapY?.start ?? null };
}

// ── Render Snap Guides ────────────────────────────────────────────────────

/**
 * Render alignment guides on the snap guides container.
 * Called during drag to show alignment lines.
 */
export function renderSnapGuides(
	container: PIXI.Container,
	guides: AlignmentGuide[],
	viewportScale = 1,
): void {
	// Reuse or create the graphics object
	if (!cachedGraphics) {
		cachedGraphics = new PIXI.Graphics();
		cachedGraphics.label = "snap_guides";
		cachedGraphics.eventMode = "none";
		container.addChild(cachedGraphics);
	}

	cachedGraphics.clear();

	if (guides.length === 0) {
		cachedGraphics.visible = false;
		return;
	}

	cachedGraphics.visible = true;

	for (const guide of guides) {
		if (guide.type === "horizontal") {
			drawDashedLine(
				cachedGraphics,
				guide.start,
				guide.position,
				guide.end,
				guide.position,
				DASH_LENGTH,
				GAP_LENGTH,
			);
		} else {
			drawDashedLine(
				cachedGraphics,
				guide.position,
				guide.start,
				guide.position,
				guide.end,
				DASH_LENGTH,
				GAP_LENGTH,
			);
		}
	}

	cachedGraphics.stroke({
		// Zoom-compensated so the line reads ~1.5 screen px at any zoom —
		// at fit zoom (scale < 1) a fixed 1 world px line was sub-pixel faint.
		width: GUIDE_WIDTH / Math.max(viewportScale, 0.01),
		color: GUIDE_COLOR,
		alpha: GUIDE_ALPHA,
	});
}

/**
 * Clear all snap guides from the container.
 * Called on pointer up when drag ends.
 */
export function clearSnapGuides(): void {
	if (cachedGraphics) {
		cachedGraphics.clear();
		cachedGraphics.visible = false;
	}
}

/**
 * Destroy the cached graphics and reset module state.
 * Called on unmount to prevent GPU memory leaks.
 */
export function destroySnapGuides(): void {
	if (cachedGraphics) {
		cachedGraphics.destroy({ children: true });
		cachedGraphics = null;
	}
}
