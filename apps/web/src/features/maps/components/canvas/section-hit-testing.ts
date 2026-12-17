/**
 * Section Hit Testing
 * Detects vertex, edge, and polygon hits for section editing in admin mode.
 * Section vertex/edge hit-testing for admin mode
 */

import type { EditableSection } from "@app/map-core";
import { distance, pointToSegmentDistance } from "@app/map-core";

// ── Hit test result types ────────────────────────────────────────────────────

export interface SectionVertexHitResult {
	type: "vertex";
	sectionId: string;
	vertexId: string;
	ringIndex: number;
}

export interface SectionEdgeHitResult {
	type: "edge";
	sectionId: string;
	startVertexId: string;
	endVertexId: string;
	closest: { x: number; y: number };
	ringIndex: number;
}

export interface SectionBodyHitResult {
	type: "body";
	sectionId: string;
}

export type SectionHitResult =
	| SectionVertexHitResult
	| SectionEdgeHitResult
	| SectionBodyHitResult
	| null;

// ── Hit test functions ───────────────────────────────────────────────────────

/**
 * Hit test section vertices. Returns the closest vertex within hit radius.
 * Hit radius scales with zoom: 10 / scale.
 */
export function hitTestSectionVertices(
	pos: { x: number; y: number },
	section: EditableSection,
	scale: number,
): SectionVertexHitResult | null {
	const hitRadius = 10 / scale;
	let closest: SectionVertexHitResult | null = null;
	let closestDist = hitRadius;

	for (let ringIndex = 0; ringIndex < section.rings.length; ringIndex++) {
		const ring = section.rings[ringIndex];
		for (const vertex of ring) {
			const d = distance(pos, vertex);
			if (d < closestDist) {
				closestDist = d;
				closest = {
					type: "vertex",
					sectionId: section.id,
					vertexId: vertex.id,
					ringIndex,
				};
			}
		}
	}

	return closest;
}

/**
 * Hit test section edges. Returns the closest edge within threshold.
 * Excludes areas within vertex hit radius to prevent overlap.
 * Edge threshold scales with zoom: 10 / scale.
 */
export function hitTestSectionEdges(
	pos: { x: number; y: number },
	section: EditableSection,
	scale: number,
): SectionEdgeHitResult | null {
	const edgeHitThreshold = 10 / scale;
	const vertexHitRadius = 10 / scale;
	let closest: SectionEdgeHitResult | null = null;
	let closestDist = edgeHitThreshold;

	for (let ringIndex = 0; ringIndex < section.rings.length; ringIndex++) {
		const ring = section.rings[ringIndex];
		if (ring.length < 2) continue;

		for (let i = 0; i < ring.length; i++) {
			const v1 = ring[i];
			const v2 = ring[(i + 1) % ring.length];

			// Skip if cursor is within vertex hit radius
			if (distance(pos, v1) < vertexHitRadius || distance(pos, v2) < vertexHitRadius) {
				continue;
			}

			const result = pointToSegmentDistance(pos, v1, v2);
			if (result.distance < closestDist) {
				closestDist = result.distance;
				closest = {
					type: "edge",
					sectionId: section.id,
					startVertexId: v1.id,
					endVertexId: v2.id,
					closest: result.closest,
					ringIndex,
				};
			}
		}
	}

	return closest;
}

/**
 * Find all section vertices within a rectangle (for marquee selection).
 * Returns vertex IDs for all rings (outer + holes).
 */
export function findSectionVerticesInRect(
	section: EditableSection,
	rect: { x: number; y: number; width: number; height: number },
): string[] {
	const result: string[] = [];
	const minX = Math.min(rect.x, rect.x + rect.width);
	const maxX = Math.max(rect.x, rect.x + rect.width);
	const minY = Math.min(rect.y, rect.y + rect.height);
	const maxY = Math.max(rect.y, rect.y + rect.height);

	for (const ring of section.rings) {
		for (const vertex of ring) {
			if (vertex.x >= minX && vertex.x <= maxX && vertex.y >= minY && vertex.y <= maxY) {
				result.push(vertex.id);
			}
		}
	}
	return result;
}

/**
 * Combined hit test: tests vertex first, then edges for the section in edit mode.
 * Returns the highest-priority hit result.
 */
export function hitTestEditingSection(
	pos: { x: number; y: number },
	section: EditableSection,
	scale: number,
): SectionHitResult {
	// Vertices have highest priority
	const vertexHit = hitTestSectionVertices(pos, section, scale);
	if (vertexHit) return vertexHit;

	// Then edges
	const edgeHit = hitTestSectionEdges(pos, section, scale);
	if (edgeHit) return edgeHit;

	return null;
}
