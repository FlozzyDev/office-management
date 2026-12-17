/**
 * Foundation Hit Testing for Map Viewer
 *
 * Detects vertex and edge hits for foundation editing in admin mode.
 * Reuses geometry utilities from the shared sections library.
 *
 * Foundation vertex/edge hit-testing for admin mode
 * using the Map Viewer's FoundationNode type.
 */

import type { FoundationNode, MapMetrics } from "@app/map-core";
import { distance, pointToSegmentDistance } from "@app/map-core";

// ── Helpers ─────────────────────────────────────────────────────────────────

/**
 * Fixed vertex handle radius — wall thickness is no longer user-configurable
 * so the hit radius doesn't need to track it. Matches the rendering radius
 * in foundation-edit.ts and renderers/foundation.ts.
 */
const VERTEX_RADIUS = 8;

// ── Hit Test Functions ──────────────────────────────────────────────────────

/**
 * Hit test foundation vertices.
 * Returns the closest vertex ID within hit radius, or null.
 *
 * Hit radius: max(VERTEX_RADIUS * 1.5, 10) / scale
 */
export function hitTestFoundationVertices(
	pos: { x: number; y: number },
	foundation: FoundationNode,
	scale: number,
): string | null {
	const hitRadius = Math.max(VERTEX_RADIUS * 1.5, 10) / scale;

	// Iterate in reverse so top-most (last drawn) vertices are tested first
	for (let i = foundation.vertices.length - 1; i >= 0; i--) {
		const vertex = foundation.vertices[i];
		if (distance(pos, { x: vertex.x, y: vertex.y }) < hitRadius) {
			return vertex.id;
		}
	}
	return null;
}

/**
 * Hit test foundation edges.
 * Returns edge ID and closest point if hit, null otherwise.
 *
 * Edge hit threshold uses the larger (exterior) wall thickness so the hit
 * area is generous regardless of which edge type is being clicked.
 * Edge hits exclude vertex areas (don't count if too close to endpoints).
 */
export function hitTestFoundationEdges(
	pos: { x: number; y: number },
	foundation: FoundationNode,
	scale: number,
	metrics: MapMetrics,
): { edgeId: string; closest: { x: number; y: number } } | null {
	const hitThreshold = Math.max(metrics.wallThickness.exterior * 0.5, 10) / scale;
	const nodeHitRadius = Math.max(VERTEX_RADIUS * 1.5, 10) / scale;

	// Build vertex lookup
	const vertexMap = new Map<string, { x: number; y: number }>();
	for (const v of foundation.vertices) {
		vertexMap.set(v.id, { x: v.x, y: v.y });
	}

	// Iterate in reverse so top-most edges are tested first
	for (let i = foundation.edges.length - 1; i >= 0; i--) {
		const edge = foundation.edges[i];
		const from = vertexMap.get(edge.from);
		const to = vertexMap.get(edge.to);
		if (!from || !to) continue;

		const result = pointToSegmentDistance(pos, from, to);
		if (result.distance < hitThreshold) {
			// Don't count if too close to endpoints (vertex area)
			const distToFrom = distance(pos, from);
			const distToTo = distance(pos, to);
			if (distToFrom < nodeHitRadius || distToTo < nodeHitRadius) continue;
			return { edgeId: edge.id, closest: result.closest };
		}
	}
	return null;
}

/**
 * Find all foundation vertices within a rectangle (for marquee selection).
 * Returns vertex IDs that fall inside the rectangle bounds.
 */
export function findFoundationVerticesInRect(
	foundation: FoundationNode,
	rect: { x: number; y: number; width: number; height: number },
): string[] {
	const result: string[] = [];
	const minX = Math.min(rect.x, rect.x + rect.width);
	const maxX = Math.max(rect.x, rect.x + rect.width);
	const minY = Math.min(rect.y, rect.y + rect.height);
	const maxY = Math.max(rect.y, rect.y + rect.height);

	for (const vertex of foundation.vertices) {
		if (vertex.x >= minX && vertex.x <= maxX && vertex.y >= minY && vertex.y <= maxY) {
			result.push(vertex.id);
		}
	}

	return result;
}
