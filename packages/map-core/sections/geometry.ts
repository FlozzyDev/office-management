/**
 * Shared Section Geometry Functions
 * Pure geometry utilities used by the map viewer + editor.
 */

import type { SectionVertex } from "./types";

/**
 * Generate a random 7-character ID
 */
export function generateId(): string {
	return Math.random().toString(36).substring(2, 9);
}

/**
 * Euclidean distance between two points
 */
export function distance(a: { x: number; y: number }, b: { x: number; y: number }): number {
	return Math.sqrt((a.x - b.x) ** 2 + (a.y - b.y) ** 2);
}

/**
 * Distance from a point to a line segment
 */
export function pointToSegmentDistance(
	point: { x: number; y: number },
	segStart: { x: number; y: number },
	segEnd: { x: number; y: number },
): { distance: number; closest: { x: number; y: number } } {
	const dx = segEnd.x - segStart.x;
	const dy = segEnd.y - segStart.y;
	const lengthSq = dx * dx + dy * dy;

	if (lengthSq === 0) {
		return { distance: distance(point, segStart), closest: segStart };
	}

	let t = ((point.x - segStart.x) * dx + (point.y - segStart.y) * dy) / lengthSq;
	t = Math.max(0, Math.min(1, t));

	const closest = {
		x: segStart.x + t * dx,
		y: segStart.y + t * dy,
	};

	return { distance: distance(point, closest), closest };
}

/**
 * Ray-casting point-in-polygon test
 */
export function pointInPolygon(
	point: { x: number; y: number },
	polygon: Array<{ x: number; y: number }>,
): boolean {
	let inside = false;
	for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
		const xi = polygon[i].x;
		const yi = polygon[i].y;
		const xj = polygon[j].x;
		const yj = polygon[j].y;

		if (yi > point.y !== yj > point.y && point.x < ((xj - xi) * (point.y - yi)) / (yj - yi) + xi) {
			inside = !inside;
		}
	}
	return inside;
}

/**
 * Calculate centroid from vertices.
 *
 * Vertex average — fast and stable, but can land off-center for polygons
 * with unevenly-distributed vertices. Used as the flood-fill seed point in
 * fill detection and as the fallback for `calculateGeometricCentroid` on
 * degenerate polygons.
 *
 * Accepts any `{x, y}` array (not just `SectionVertex[]`) so the same
 * function can serve both id-bearing edit-mode rings and the lightweight
 * vertex arrays parsed from a viewer-mode `boundary_path` SVG string.
 */
export function calculateCentroidFromVertices(
	vertices: ReadonlyArray<{ x: number; y: number }>,
): [number, number] {
	if (vertices.length === 0) return [0, 0];
	let sumX = 0;
	let sumY = 0;
	for (const v of vertices) {
		sumX += v.x;
		sumY += v.y;
	}
	return [sumX / vertices.length, sumY / vertices.length];
}

/**
 * Area-weighted geometric centroid (shoelace).
 *
 * Returns the visual center of the polygon — the point you would intuitively
 * call "the middle." This is the right thing for label placement, since the
 * vertex average from `calculateCentroidFromVertices` is biased toward edges
 * with more vertices and can land off-center on long thin or unevenly-sampled
 * polygons.
 *
 * For degenerate polygons (zero or near-zero signed area), falls back to the
 * vertex average so callers always get a finite point inside (or near) the
 * polygon.
 *
 * Accepts any `{x, y}` array — both id-bearing `SectionVertex[]` from the
 * edit-mode rings and the lightweight vertex arrays parsed from a viewer
 * `boundary_path` SVG. Both modes share this single source of truth so
 * section labels render at the exact same pixel without an override.
 */
export function calculateGeometricCentroid(
	vertices: ReadonlyArray<{ x: number; y: number }>,
): [number, number] {
	const n = vertices.length;
	if (n === 0) return [0, 0];
	if (n < 3) return calculateCentroidFromVertices(vertices);

	let signedArea = 0;
	let cx = 0;
	let cy = 0;
	for (let i = 0; i < n; i++) {
		const a = vertices[i];
		const b = vertices[(i + 1) % n];
		const cross = a.x * b.y - b.x * a.y;
		signedArea += cross;
		cx += (a.x + b.x) * cross;
		cy += (a.y + b.y) * cross;
	}
	signedArea *= 0.5;

	if (Math.abs(signedArea) < 1e-6) {
		return calculateCentroidFromVertices(vertices);
	}

	const factor = 1 / (6 * signedArea);
	return [cx * factor, cy * factor];
}

/**
 * Calculate area of a polygon from vertices using the shoelace formula
 */
export function calculatePolygonAreaFromVertices(vertices: SectionVertex[]): number {
	if (vertices.length < 3) return 0;
	let area = 0;
	const n = vertices.length;
	for (let i = 0; i < n; i++) {
		const j = (i + 1) % n;
		area += vertices[i].x * vertices[j].y;
		area -= vertices[j].x * vertices[i].y;
	}
	return Math.abs(area / 2);
}

/**
 * Calculate total section area (outer ring - sum of hole areas)
 */
export function calculateSectionArea(rings: SectionVertex[][]): number {
	if (rings.length === 0) return 0;
	let area = calculatePolygonAreaFromVertices(rings[0]);
	for (let i = 1; i < rings.length; i++) {
		area -= calculatePolygonAreaFromVertices(rings[i]);
	}
	return area;
}

/**
 * Get polygon width at a given Y coordinate by horizontal ray-casting.
 * Sorts intersections into entry/exit pairs and returns the widest
 * contiguous interior segment (handles L-shapes and concave polygons).
 */
export function getPolygonWidthAtY(vertices: Array<{ x: number; y: number }>, y: number): number {
	const intersections: number[] = [];
	for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
		const yi = vertices[i].y;
		const yj = vertices[j].y;
		if ((yi <= y && yj > y) || (yj <= y && yi > y)) {
			const t = (y - yi) / (yj - yi);
			intersections.push(vertices[i].x + t * (vertices[j].x - vertices[i].x));
		}
	}
	if (intersections.length < 2) return 0;
	intersections.sort((a, b) => a - b);
	let best = 0;
	for (let i = 0; i + 1 < intersections.length; i += 2) {
		const w = intersections[i + 1] - intersections[i];
		if (w > best) best = w;
	}
	return best;
}

/**
 * Get polygon height at a given X coordinate by vertical ray-casting.
 * Sorts intersections into entry/exit pairs and returns the tallest
 * contiguous interior segment (handles L-shapes and concave polygons).
 */
export function getPolygonHeightAtX(vertices: Array<{ x: number; y: number }>, x: number): number {
	const intersections: number[] = [];
	for (let i = 0, j = vertices.length - 1; i < vertices.length; j = i++) {
		const xi = vertices[i].x;
		const xj = vertices[j].x;
		if ((xi <= x && xj > x) || (xj <= x && xi > x)) {
			const t = (x - xi) / (xj - xi);
			intersections.push(vertices[i].y + t * (vertices[j].y - vertices[i].y));
		}
	}
	if (intersections.length < 2) return 0;
	intersections.sort((a, b) => a - b);
	let best = 0;
	for (let i = 0; i + 1 < intersections.length; i += 2) {
		const h = intersections[i + 1] - intersections[i];
		if (h > best) best = h;
	}
	return best;
}

/**
 * Convert flat points array [x1,y1,x2,y2,...] to {x,y}[] objects.
 * Used for viewer-mode boundary_path data → polygon vertices.
 */
export function flatPointsToVertices(points: number[]): Array<{ x: number; y: number }> {
	const vertices: Array<{ x: number; y: number }> = [];
	for (let i = 0; i < points.length - 1; i += 2) {
		vertices.push({ x: points[i], y: points[i + 1] });
	}
	return vertices;
}

/**
 * Parse a section's persisted `boundary_path` SVG path string into a flat
 * `[x0, y0, x1, y1, …]` array. Intentionally simple — pulls every coordinate
 * pair and ignores command letters, which is sufficient because section
 * boundary paths are always closed polygons with absolute coordinates.
 */
export function parsePathToPoints(pathData: string): number[] {
	const points: number[] = [];
	const coordRegex = /(-?\d+\.?\d*)[,\s]+(-?\d+\.?\d*)/g;
	let match = coordRegex.exec(pathData);
	while (match !== null) {
		points.push(Number.parseFloat(match[1]));
		points.push(Number.parseFloat(match[2]));
		match = coordRegex.exec(pathData);
	}
	return points;
}
