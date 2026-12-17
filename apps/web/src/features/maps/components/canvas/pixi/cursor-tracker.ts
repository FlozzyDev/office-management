/**
 * Module-level latest cursor world position.
 *
 * Updated by the canvas interaction layer on every pointermove (and by
 * dragover for HTML drag previews) so non-canvas code (e.g. the Ctrl+V
 * paste handler) can read where the cursor is at firing time without
 * threading refs through hook boundaries.
 *
 * Returns null if the cursor hasn't been over the canvas yet, or has left
 * the canvas. Callers should fall back to a sane default in that case.
 */

let latest: { x: number; y: number } | null = null;

export function setLatestCursorWorldPos(pos: { x: number; y: number } | null): void {
	latest = pos;
}

export function getLatestCursorWorldPos(): { x: number; y: number } | null {
	return latest;
}
