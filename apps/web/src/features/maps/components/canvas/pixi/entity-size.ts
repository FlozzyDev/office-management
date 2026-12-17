/**
 * Size of placed desks, objects and icons on the canvas.
 *
 * `entitySize` is the one size rule for the renderers and for every side
 * path (snap items, alignment, marquee, double-click, hover, bounds): an
 * unsaved resize, else the stored position size, else the template size.
 *
 * Unsaved resizes live here, keyed by entity id, until Save writes them to
 * the layout position as `width` / `height`.
 */

import {
	FALLBACK_FOOTPRINT,
	type FootprintPosition,
	type FootprintTemplate,
	type Size,
	resolveFootprint,
} from "@app/map-core";

const sizeOverrides = new Map<string, Size>();

export function entitySize(
	id: string,
	position: FootprintPosition | null | undefined,
	template: FootprintTemplate | null | undefined,
): Size {
	return sizeOverrides.get(id) ?? resolveFootprint(position, template ?? FALLBACK_FOOTPRINT);
}

export function setSizeOverride(id: string, size: Size): void {
	sizeOverrides.set(id, { width: size.width, height: size.height });
}

export function getAllSizeOverrides(): Map<string, Size> {
	return new Map(sizeOverrides);
}

export function clearAllSizeOverrides(): void {
	sizeOverrides.clear();
	resizingIds.clear();
}

// ── Resize gesture state ────────────────────────────────────────────────

const resizingIds = new Set<string>();

/** Ids being resized by a handle drag: their containers must not be recreated. */
export function beginResize(ids: Iterable<string>): void {
	for (const id of ids) resizingIds.add(id);
}

export function endResize(): void {
	resizingIds.clear();
}

export function isResizing(id: string): boolean {
	return resizingIds.has(id);
}

// ── Callbacks ───────────────────────────────────────────────────────────

let onSizeChange: ((id: string, size: Size) => void) | undefined;
let onSizePreview: ((id: string, size: Size) => void) | undefined;

/** Called once per resized entity when a handle drag ends. */
export function setSizeChangeCallback(callback?: (id: string, size: Size) => void): void {
	onSizeChange = callback;
}

export function fireSizeChange(id: string, size: Size): void {
	onSizeChange?.(id, size);
}

/** Called on every resize frame so an open edit panel can follow the handle. */
export function setSizePreviewCallback(callback?: (id: string, size: Size) => void): void {
	onSizePreview = callback;
}

export function fireSizePreview(id: string, size: Size): void {
	onSizePreview?.(id, size);
}
