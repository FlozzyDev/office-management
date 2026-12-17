/**
 * Wall-Filler Polygon Rendering for PixiJS
 *
 * Decorative polygons drawn from Walls → Filler. Filler sits above the wall
 * layer and is painted in the foundation strokeColor so it visually patches
 * gaps in the wall network.
 *
 * Modes:
 * - Viewer: non-interactive solid polygons (from TraceSection data).
 * - Admin: interactive — selectable, draggable, with a selection ring. Reads
 *   from EditableSection (working copy in section-edit-store) so previews
 *   render before save.
 *
 * Drag pattern: pointermove translates the per-filler container's `.position`
 * directly (no React, no store, no re-render — same trick spaces use during
 * drag). On pointerup we commit the delta via the caller's onDragEnd, which
 * applies it to the section-edit-store with a single history entry, then
 * resets the container position to (0,0) so the freshly-translated rings line
 * up with the rendered output.
 */

import type { TraceSection } from "@/lib/api";
import type { EditableSection } from "@app/map-core";
import { useAdminCanvasStore } from "@/features/maps/store/admin-canvas-store";
import * as PIXI from "pixi.js";
import { clearContainer } from "../utils/clear-container";

// ── Render state ───────────────────────────────────────────────────────────

let currentSelectedFillerId: string | null = null;

export function setFillerSelection(selectedId: string | null): void {
	currentSelectedFillerId = selectedId;
}

// ── Cache ──────────────────────────────────────────────────────────────────

interface FillerEntry {
	container: PIXI.Container;
	polygonGraphics: PIXI.Graphics;
	ringGraphics: PIXI.Graphics;
	geometryHash: string;
	/** Section id this entry was last rendered for. */
	currentId: string;
	/** Latest "base" fill color (wall color, or selected blue). Stored so the
	 *  hover handler can lighten without re-querying the section state. */
	currentBaseColor: number;
	/** Latest rings reference — the hover redraw repaints from this without
	 *  going back through the section store. Cheap share with section.rings. */
	currentRings: { x: number; y: number }[][];
	/** Transient hover state — survives geometry-hash redraws by being
	 *  re-applied at the end of the update branch. */
	isHovered: boolean;
}

const fillerCache = new Map<string, FillerEntry>();

// ── Helpers ────────────────────────────────────────────────────────────────

function hexStringToNumber(hex: string): number {
	const cleaned = hex.replace("#", "");
	const n = Number.parseInt(cleaned, 16);
	return Number.isNaN(n) ? 0xcfc2ab : n;
}

/**
 * Fill + stroke colors used when the filler is the active selection
 * (admin mode only). Warm light blue swap from the wall color so the user
 * gets an immediate "this is selected" cue without losing polygon edges.
 * Hand-picked to sit in the COZY1.0 warm-blue family (blue-500 = #5B7FA6).
 */
const SELECTED_FILL_COLOR = 0xb5d4e8;
const SELECTED_RING_COLOR = 0x5b7fa6;

/** How much to lighten the polygon fill on hover (0 = no change, 1 = white). */
const HOVER_LIGHTEN_AMOUNT = 0.25;

/**
 * Lighten a packed RGB color toward white by `amount` ∈ [0, 1].
 * Used in lieu of alpha changes so the polygon stays fully opaque on hover.
 */
function lightenHex(hex: number, amount: number): number {
	const r = (hex >> 16) & 0xff;
	const g = (hex >> 8) & 0xff;
	const b = hex & 0xff;
	const nr = Math.min(255, Math.round(r + (255 - r) * amount));
	const ng = Math.min(255, Math.round(g + (255 - g) * amount));
	const nb = Math.min(255, Math.round(b + (255 - b) * amount));
	return (nr << 16) | (ng << 8) | nb;
}

function ringToFlatPoints(ring: { x: number; y: number }[]): number[] {
	const out: number[] = [];
	for (const v of ring) out.push(v.x, v.y);
	return out;
}

function buildGeometryHash(
	rings: { x: number; y: number }[][],
	fillColor: number,
	isSelected: boolean,
): string {
	const ringParts: string[] = [];
	for (const ring of rings) {
		const coords: string[] = [];
		for (const v of ring) coords.push(`${v.x.toFixed(2)},${v.y.toFixed(2)}`);
		ringParts.push(coords.join(";"));
	}
	return `${ringParts.join("|")}|${fillColor.toString(16)}|${isSelected ? "1" : "0"}`;
}

function drawFillerGraphics(
	graphics: PIXI.Graphics,
	rings: { x: number; y: number }[][],
	fillColor: number,
): void {
	graphics.clear();
	const outer = rings[0];
	if (!outer || outer.length < 3) return;

	graphics.poly(ringToFlatPoints(outer));
	graphics.fill({ color: fillColor, alpha: 1 });

	// Holes — punch with cut(). Walls/sections sit below the filler layer, so
	// a punched hole reveals them, which is the intent for donut fillers.
	for (let i = 1; i < rings.length; i++) {
		const hole = rings[i];
		if (hole.length >= 3) {
			graphics.poly(ringToFlatPoints(hole));
			graphics.cut();
		}
	}
}

function drawSelectionRing(
	graphics: PIXI.Graphics,
	rings: { x: number; y: number }[][],
	visible: boolean,
): void {
	graphics.clear();
	if (!visible) return;
	const outer = rings[0];
	if (!outer || outer.length < 3) return;

	graphics.poly(ringToFlatPoints(outer));
	graphics.stroke({ color: SELECTED_RING_COLOR, width: 2.5, alpha: 1 });
}

// ── Admin drag plumbing ─────────────────────────────────────────────────────

interface FillerDragSession {
	id: string;
	startMouseX: number;
	startMouseY: number;
	lastDx: number;
	lastDy: number;
	worldScale: number;
	moved: boolean;
	container: PIXI.Container;
	isAltClone: boolean;
	onDragEnd: (id: string, dx: number, dy: number, alt: boolean) => void;
}

let activeDrag: FillerDragSession | null = null;

function handleDragPointerMove(e: PointerEvent): void {
	if (!activeDrag) return;
	const dxScreen = e.clientX - activeDrag.startMouseX;
	const dyScreen = e.clientY - activeDrag.startMouseY;

	// Tiny dead-zone to distinguish click from drag.
	if (!activeDrag.moved && Math.hypot(dxScreen, dyScreen) < 3) return;
	activeDrag.moved = true;

	const dxWorld = dxScreen / activeDrag.worldScale;
	const dyWorld = dyScreen / activeDrag.worldScale;

	activeDrag.lastDx = dxWorld;
	activeDrag.lastDy = dyWorld;
	// Direct PIXI position update — no React, no store, no re-render.
	activeDrag.container.position.set(dxWorld, dyWorld);
}

function handleDragPointerUp(_e: PointerEvent): void {
	if (!activeDrag) return;
	const { id, lastDx, lastDy, moved, container, isAltClone, onDragEnd } = activeDrag;
	activeDrag = null;
	window.removeEventListener("pointermove", handleDragPointerMove);
	window.removeEventListener("pointerup", handleDragPointerUp);

	// Always reset the original's transient transform. For non-alt drags the
	// store now holds the translated polygon; for alt-drags a clone is created
	// at the dragged offset so the original snaps back to its base position.
	container.position.set(0, 0);

	if (moved && (lastDx !== 0 || lastDy !== 0)) {
		onDragEnd(id, lastDx, lastDy, isAltClone);
	}
}

interface StartFillerDragParams {
	id: string;
	container: PIXI.Container;
	mouseX: number;
	mouseY: number;
	worldScale: number;
	isAltClone: boolean;
	onDragEnd: (id: string, dx: number, dy: number, alt: boolean) => void;
}

function startFillerDrag(params: StartFillerDragParams): void {
	// Defensive: tear down any prior session before starting a new one.
	if (activeDrag) {
		window.removeEventListener("pointermove", handleDragPointerMove);
		window.removeEventListener("pointerup", handleDragPointerUp);
		activeDrag.container.position.set(0, 0);
		activeDrag = null;
	}
	activeDrag = {
		id: params.id,
		startMouseX: params.mouseX,
		startMouseY: params.mouseY,
		lastDx: 0,
		lastDy: 0,
		worldScale: params.worldScale,
		moved: false,
		container: params.container,
		isAltClone: params.isAltClone,
		onDragEnd: params.onDragEnd,
	};
	window.addEventListener("pointermove", handleDragPointerMove);
	window.addEventListener("pointerup", handleDragPointerUp);
}

// ── Public render API ───────────────────────────────────────────────────────

export interface FillerCallbacks {
	onSelect: (fillerId: string) => void;
	/** Fired at the end of a non-zero drag. When `alt` is true, the caller
	 *  should clone the original at offset (dx,dy) instead of moving it. */
	onDragEnd: (fillerId: string, dx: number, dy: number, alt: boolean) => void;
	getWorldScale: () => number;
}

/**
 * Render all wall-filler sections from EditableSection working copies (admin).
 * Includes hit-testable polygons, selection ring, and drag.
 *
 * Cache discipline: at the top of every frame we walk the parent's actual
 * children list (the source of truth PIXI paints from) and prune any filler
 * whose id is no longer in the live editable set. The fillerCache is kept
 * strictly in sync with the parent — entries are dropped together with their
 * containers. The currently-dragged filler is preserved across frames so the
 * in-flight pointer session doesn't lose its container mid-gesture.
 */
export function renderFillersAdmin(
	container: PIXI.Container,
	editableSections: EditableSection[],
	fillColorHex: string,
	callbacks: FillerCallbacks,
): void {
	const fillerSections = editableSections.filter(
		(s) => s.sectionType === "wall-filler" && s.rings[0] && s.rings[0].length >= 3,
	);
	const fillColor = hexStringToNumber(fillColorHex);
	const liveIds = new Set(fillerSections.map((s) => s.id));
	const draggingId = activeDrag?.id ?? null;

	// Step 1 — Authoritative cleanup: walk the parent's children directly.
	//
	// Two scenarios this loop covers:
	//
	//  (a) The user just deleted a filler — its cache entry needs to be
	//      destroyed and the container removed from the parent.
	//
	//  (b) The user transitioned viewer → admin. The viewer path
	//      (renderFillersViewer) paints raw, unlabelled Graphics directly
	//      into the parent. Those are NOT in `fillerCache` — relying on the
	//      cache alone would leave them painted forever (the symptom: a
	//      deleted-then-saved filler only disappears once the post-save
	//      viewer pass clearContainers everything). Anything that ISN'T a
	//      labelled `filler_*` container is a viewer leftover and must go.
	//
	// The currently-dragged filler is preserved across frames so the
	// in-flight pointer session doesn't lose its container mid-gesture.
	for (let i = container.children.length - 1; i >= 0; i--) {
		const child = container.children[i] as PIXI.Container;
		const label = typeof child.label === "string" ? child.label : "";
		if (!label.startsWith("filler_")) {
			// Viewer-mode leftover (or any other stray) — purge.
			container.removeChildAt(i);
			child.destroy({ children: true });
			continue;
		}
		const id = label.substring("filler_".length);
		if (liveIds.has(id) || id === draggingId) continue;
		container.removeChildAt(i);
		const cached = fillerCache.get(id);
		if (cached) {
			cached.container.destroy({ children: true });
			fillerCache.delete(id);
		} else {
			child.destroy({ children: true });
		}
	}

	// Belt-and-braces: also drop cache entries that aren't live and aren't
	// parented (e.g. orphans from a prior render).
	for (const [id, entry] of fillerCache) {
		if (!liveIds.has(id) && id !== draggingId) {
			entry.container.parent?.removeChild(entry.container);
			entry.container.destroy({ children: true });
			fillerCache.delete(id);
		}
	}

	for (const section of fillerSections) {
		const isSelected = currentSelectedFillerId === section.id;
		// Selected fillers paint in the warm light blue instead of the wall
		// color so the user gets an unmistakable "selected" signal. The
		// geometryHash includes isSelected, so toggling selection invalidates
		// the cached draw and forces a redraw with the swapped color.
		const effectiveFillColor = isSelected ? SELECTED_FILL_COLOR : fillColor;
		const geometryHash = buildGeometryHash(section.rings, effectiveFillColor, isSelected);

		let entry = fillerCache.get(section.id);
		if (!entry) {
			const c = new PIXI.Container();
			c.label = `filler_${section.id}`;
			c.eventMode = "passive";

			const polygonGraphics = new PIXI.Graphics();
			polygonGraphics.label = "fillerPolygon";
			polygonGraphics.eventMode = "static";
			polygonGraphics.cursor = "pointer";
			drawFillerGraphics(polygonGraphics, section.rings, effectiveFillColor);

			const ringGraphics = new PIXI.Graphics();
			ringGraphics.label = "fillerSelectRing";
			ringGraphics.eventMode = "none";
			drawSelectionRing(ringGraphics, section.rings, isSelected);

			c.addChild(polygonGraphics);
			c.addChild(ringGraphics);

			entry = {
				container: c,
				polygonGraphics,
				ringGraphics,
				geometryHash,
				currentId: section.id,
				currentBaseColor: effectiveFillColor,
				currentRings: section.rings,
				isHovered: false,
			};
			fillerCache.set(section.id, entry);
			attachFillerHandlers(entry, callbacks);
		} else {
			entry.currentId = section.id;
			entry.currentBaseColor = effectiveFillColor;
			entry.currentRings = section.rings;
			if (entry.geometryHash !== geometryHash) {
				const fillToPaint = entry.isHovered
					? lightenHex(effectiveFillColor, HOVER_LIGHTEN_AMOUNT)
					: effectiveFillColor;
				drawFillerGraphics(entry.polygonGraphics, section.rings, fillToPaint);
				drawSelectionRing(entry.ringGraphics, section.rings, isSelected);
				entry.geometryHash = geometryHash;
			}
		}

		container.addChild(entry.container);
	}
}

function attachFillerHandlers(entry: FillerEntry, callbacks: FillerCallbacks): void {
	entry.polygonGraphics.on("pointerdown", (e: PIXI.FederatedPointerEvent) => {
		if (e.button !== 0) return;
		// Wall layer lock disables filler interaction in tandem with walls.
		if (useAdminCanvasStore.getState().layerLocked.walls) return;
		e.stopPropagation();

		const id = entry.currentId;
		const isAltClone = e.altKey;
		// Alt-drag: do not change selection mid-gesture — onDragEnd will
		// select the freshly-created clone. Plain drag: select normally.
		if (!isAltClone) callbacks.onSelect(id);
		startFillerDrag({
			id,
			container: entry.container,
			mouseX: e.global.x,
			mouseY: e.global.y,
			worldScale: callbacks.getWorldScale(),
			isAltClone,
			onDragEnd: callbacks.onDragEnd,
		});
	});

	entry.polygonGraphics.on("pointerover", () => {
		if (entry.isHovered) return;
		entry.isHovered = true;
		drawFillerGraphics(
			entry.polygonGraphics,
			entry.currentRings,
			lightenHex(entry.currentBaseColor, HOVER_LIGHTEN_AMOUNT),
		);
	});
	entry.polygonGraphics.on("pointerout", () => {
		if (!entry.isHovered) return;
		entry.isHovered = false;
		drawFillerGraphics(entry.polygonGraphics, entry.currentRings, entry.currentBaseColor);
	});
}

/**
 * Render wall-filler sections from raw TraceSection data (viewer mode).
 * No interaction — just paints the polygon in the wall color.
 *
 * Drops the admin-mode `fillerCache` first because `clearContainer` destroys
 * cached containers as part of its sweep; leaving stale entries in the cache
 * would cause the next admin pass to addChild a destroyed container.
 */
export function renderFillersViewer(
	container: PIXI.Container,
	traceSections: TraceSection[],
	fillColorHex: string,
): void {
	const fillColor = hexStringToNumber(fillColorHex);
	if (fillerCache.size > 0) fillerCache.clear();
	clearContainer(container);

	for (const section of traceSections) {
		if (section.type !== "wall-filler") continue;
		const ring =
			section.rings?.[0] ?? section.polygon_coordinates.map(([x, y]) => [x, y] as [number, number]);
		if (!ring || ring.length < 3) continue;

		const g = new PIXI.Graphics();
		g.eventMode = "none";
		const flat: number[] = [];
		for (const [x, y] of ring) flat.push(x, y);
		g.poly(flat);
		g.fill({ color: fillColor, alpha: 1 });
		container.addChild(g);
	}
}
