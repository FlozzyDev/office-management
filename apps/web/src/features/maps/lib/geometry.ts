/**
 * Geometry Utilities for Maps Feature
 * Functions needed by maps hooks (useSectionFillTool, etc.)
 */

import type { Point } from "@app/map-core";

export function generateId(): string {
	return Math.random().toString(36).substring(2, 9);
}

/**
 * Inset (shrink) a polygon by a given amount.
 * Moves each edge inward by the specified distance and computes new vertices
 * at the intersection of consecutive offset edges.
 */
export function insetPolygon<T extends { x: number; y: number }>(
	vertices: T[],
	amount: number,
): T[] {
	if (vertices.length < 3 || amount === 0) {
		return vertices;
	}

	const n = vertices.length;

	// Determine polygon winding order using signed area (shoelace formula)
	let signedArea = 0;
	for (let i = 0; i < n; i++) {
		const curr = vertices[i];
		const next = vertices[(i + 1) % n];
		signedArea += curr.x * next.y - next.x * curr.y;
	}
	const isClockwise = signedArea > 0;

	// Calculate inward normals for each edge
	const normals: Point[] = [];
	for (let i = 0; i < n; i++) {
		const curr = vertices[i];
		const next = vertices[(i + 1) % n];

		const dx = next.x - curr.x;
		const dy = next.y - curr.y;
		const len = Math.sqrt(dx * dx + dy * dy);

		if (len === 0) {
			normals.push(normals.length > 0 ? normals[normals.length - 1] : { x: 0, y: 0 });
		} else {
			if (isClockwise) {
				normals.push({
					x: -dy / len,
					y: dx / len,
				});
			} else {
				normals.push({
					x: dy / len,
					y: -dx / len,
				});
			}
		}
	}

	// Calculate offset edges and find their intersections
	const result: T[] = [];

	for (let i = 0; i < n; i++) {
		const prevIdx = (i - 1 + n) % n;

		const p1: Point = {
			x: vertices[prevIdx].x + normals[prevIdx].x * amount,
			y: vertices[prevIdx].y + normals[prevIdx].y * amount,
		};
		const p2: Point = {
			x: vertices[i].x + normals[prevIdx].x * amount,
			y: vertices[i].y + normals[prevIdx].y * amount,
		};

		const p3: Point = {
			x: vertices[i].x + normals[i].x * amount,
			y: vertices[i].y + normals[i].y * amount,
		};
		const p4: Point = {
			x: vertices[(i + 1) % n].x + normals[i].x * amount,
			y: vertices[(i + 1) % n].y + normals[i].y * amount,
		};

		const intersection = lineIntersection(p1, p2, p3, p4);

		if (intersection) {
			result.push({
				...vertices[i],
				x: intersection.x,
				y: intersection.y,
			});
		} else {
			result.push({
				...vertices[i],
				x: p2.x,
				y: p2.y,
			});
		}
	}

	return result;
}

/**
 * Find intersection point of two lines defined by points (p1,p2) and (p3,p4)
 * Returns null if lines are parallel
 */
function lineIntersection(p1: Point, p2: Point, p3: Point, p4: Point): Point | null {
	const d1x = p2.x - p1.x;
	const d1y = p2.y - p1.y;
	const d2x = p4.x - p3.x;
	const d2y = p4.y - p3.y;

	const denom = d1x * d2y - d1y * d2x;

	if (Math.abs(denom) < 1e-10) {
		return null;
	}

	const t = ((p3.x - p1.x) * d2y - (p3.y - p1.y) * d2x) / denom;

	return {
		x: p1.x + t * d1x,
		y: p1.y + t * d1y,
	};
}

/**
 * Simplify a polygon by removing collinear points.
 */
export function simplifyPolygon<T extends { x: number; y: number }>(
	vertices: T[],
	tolerance = 0.01,
): T[] {
	if (vertices.length < 4) {
		return vertices;
	}

	const result: T[] = [];
	const n = vertices.length;

	for (let i = 0; i < n; i++) {
		const prev = vertices[(i - 1 + n) % n];
		const curr = vertices[i];
		const next = vertices[(i + 1) % n];

		const v1x = prev.x - curr.x;
		const v1y = prev.y - curr.y;
		const v2x = next.x - curr.x;
		const v2y = next.y - curr.y;

		const len1 = Math.sqrt(v1x * v1x + v1y * v1y);
		const len2 = Math.sqrt(v2x * v2x + v2y * v2y);

		if (len1 < 0.001 || len2 < 0.001) {
			continue;
		}

		const cross = v1x * v2y - v1y * v2x;
		const sinAngle = Math.abs(cross) / (len1 * len2);

		if (sinAngle > tolerance) {
			result.push(curr);
		}
	}

	if (result.length < 3) {
		return vertices;
	}

	return result;
}

/**
 * Collapse consecutive vertices that are within a given distance threshold.
 */
export function collapseNearbyVertices<T extends { x: number; y: number }>(
	vertices: T[],
	threshold = 3,
): T[] {
	if (vertices.length < 4) {
		return vertices;
	}

	const result: T[] = [vertices[0]];

	for (let i = 1; i < vertices.length; i++) {
		const prev = result[result.length - 1];
		const curr = vertices[i];
		const dist = Math.sqrt((curr.x - prev.x) ** 2 + (curr.y - prev.y) ** 2);

		if (dist < threshold) {
			result[result.length - 1] = {
				...prev,
				x: (prev.x + curr.x) / 2,
				y: (prev.y + curr.y) / 2,
			};
		} else {
			result.push(curr);
		}
	}

	// Check wrap-around: last vertex vs first vertex
	if (result.length > 3) {
		const first = result[0];
		const last = result[result.length - 1];
		const dist = Math.sqrt((last.x - first.x) ** 2 + (last.y - first.y) ** 2);

		if (dist < threshold) {
			result[0] = {
				...first,
				x: (first.x + last.x) / 2,
				y: (first.y + last.y) / 2,
			};
			result.pop();
		}
	}

	if (result.length < 3) {
		return vertices;
	}

	return result;
}

/**
 * Merge consecutive vertex pairs whose handles would visually overlap.
 *
 * Unlike `collapseNearbyVertices` (which targets sub-pixel rasterization
 * jitter and averages close pairs), this pass targets visibly-touching
 * vertex handles and resolves each merge by **keeping the vertex furthest
 * from the polygon centroid**, which preserves the polygon's silhouette
 * instead of pulling corners inward.
 *
 * Use after the inset/collapse pipeline in the fill tool to clean up the
 * "double vertex in the top-left corner" artifact produced by the boundary
 * tracer's wrap-around point.
 *
 * @param vertices  Polygon ring (open — first vertex is not duplicated at the end)
 * @param threshold World-space distance below which two vertices are considered overlapping.
 *                  Pass the section vertex handle radius (visually touching) or 2× the
 *                  radius (any visual overlap).
 */
export function mergeOverlappingHandleVertices<T extends { x: number; y: number }>(
	vertices: T[],
	threshold: number,
): T[] {
	if (vertices.length < 4) {
		return vertices;
	}

	// Polygon centroid (uniform vertex average — good enough for "furthest from center" tie-break)
	let cx = 0;
	let cy = 0;
	for (const v of vertices) {
		cx += v.x;
		cy += v.y;
	}
	cx /= vertices.length;
	cy /= vertices.length;

	const distSqFromCenter = (v: { x: number; y: number }): number => {
		const dx = v.x - cx;
		const dy = v.y - cy;
		return dx * dx + dy * dy;
	};

	const thresholdSq = threshold * threshold;
	const result: T[] = [vertices[0]];

	// Walk consecutive pairs, keeping whichever vertex is furthest from centroid
	for (let i = 1; i < vertices.length; i++) {
		const prev = result[result.length - 1];
		const curr = vertices[i];
		const dx = curr.x - prev.x;
		const dy = curr.y - prev.y;
		if (dx * dx + dy * dy < thresholdSq) {
			// Replace prev with whichever of (prev, curr) is further from the centroid
			if (distSqFromCenter(curr) > distSqFromCenter(prev)) {
				result[result.length - 1] = curr;
			}
			// else: keep prev as-is
		} else {
			result.push(curr);
		}
	}

	// Wrap-around: compare last result vertex against the first.
	// This is the case that catches the boundary tracer's "trace closes back on itself"
	// artifact, which is almost always near the polygon's top-left corner.
	if (result.length > 3) {
		const first = result[0];
		const last = result[result.length - 1];
		const dx = last.x - first.x;
		const dy = last.y - first.y;
		if (dx * dx + dy * dy < thresholdSq) {
			if (distSqFromCenter(last) > distSqFromCenter(first)) {
				result[0] = last;
			}
			result.pop();
		}
	}

	if (result.length < 3) {
		return vertices;
	}

	return result;
}

export function pointInPolygon(
	point: { x: number; y: number },
	polygon: { x: number; y: number }[],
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
