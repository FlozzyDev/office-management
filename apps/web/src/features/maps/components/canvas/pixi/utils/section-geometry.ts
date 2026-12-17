/**
 * Section Geometry Helpers
 *
 * Pure functions that convert between the section's two on-disk geometry
 * representations and the flat `[x0, y0, x1, y1, ...]` arrays PIXI's
 * `Graphics.poly()` consumes.
 *
 * - `ringToPoints` — takes a vertex ring (admin mode's EditableSection.rings)
 * - `parsePathToPoints` — parses the SVG-ish `boundary_path` string the
 *   viewer mode reads off the persisted TraceSection
 *
 * Lives outside `renderers/sections.ts` so any renderer that needs to draw
 * a section's outline (e.g. the selection-ring overlay) can import these
 * without depending on the renderer's internals.
 */

/**
 * Convert a vertex ring `[{x, y}, ...]` to a flat `[x0, y0, x1, y1, ...]`
 * array suitable for `PIXI.Graphics.poly()`.
 */
export function ringToPoints(ring: Array<{ x: number; y: number }>): number[] {
	const points: number[] = [];
	for (const v of ring) {
		points.push(v.x, v.y);
	}
	return points;
}

export { parsePathToPoints } from "@app/map-core";
