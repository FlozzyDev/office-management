/**
 * Edge Hit Testing Utility
 *
 * Tests if a world-space point is near a foundation edge.
 * Uses the point-to-segment distance math.
 */

import type { FoundationNode } from "@app/map-core";

/** Hit test threshold — max perpendicular distance in world pixels.
 * Wider than half the thickest wall so clicks anywhere on the visible
 * wall hit the edge. */
const EDGE_HIT_THRESHOLD = 25;

/**
 * Find the nearest foundation edge to a point.
 * Returns the edge ID if within threshold, or null.
 */
export function hitTestEdge(
	worldPos: { x: number; y: number },
	foundation: FoundationNode,
	threshold = EDGE_HIT_THRESHOLD,
): string | null {
	const vertexMap = new Map<string, { x: number; y: number }>();
	for (const v of foundation.vertices) {
		vertexMap.set(v.id, { x: v.x, y: v.y });
	}

	let bestEdgeId: string | null = null;
	let bestDist = threshold;

	for (const edge of foundation.edges) {
		const from = vertexMap.get(edge.from);
		const to = vertexMap.get(edge.to);
		if (!from || !to) continue;

		const dx = to.x - from.x;
		const dy = to.y - from.y;
		const lenSq = dx * dx + dy * dy;

		if (lenSq === 0) {
			// Degenerate edge (both ends at same point)
			const dist = Math.sqrt((worldPos.x - from.x) ** 2 + (worldPos.y - from.y) ** 2);
			if (dist < bestDist) {
				bestDist = dist;
				bestEdgeId = edge.id;
			}
			continue;
		}

		// Project point onto line segment, clamped to [0, 1]
		const t = Math.max(
			0,
			Math.min(1, ((worldPos.x - from.x) * dx + (worldPos.y - from.y) * dy) / lenSq),
		);

		const projX = from.x + t * dx;
		const projY = from.y + t * dy;
		const dist = Math.sqrt((worldPos.x - projX) ** 2 + (worldPos.y - projY) ** 2);

		if (dist < bestDist) {
			bestDist = dist;
			bestEdgeId = edge.id;
		}
	}

	return bestEdgeId;
}
