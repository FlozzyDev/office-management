/**
 * Where the wall pen lands for a pointer position. The preview line and the
 * click both resolve through this, so a click commits what the preview showed.
 *
 * Order: an existing vertex under the pointer, then the drawing snap (45°
 * from the active vertex unless Shift, alignment with other vertices), then
 * an existing wall under the snapped point.
 */

import type { DrawGuide, FoundationNode, MapMetrics } from "@app/map-core";
import { snapDrawnVertex } from "../../lib/draw-snap";
import { hitTestFoundationEdges, hitTestFoundationVertices } from "./foundation-hit-testing";

export interface WallPenTarget {
	x: number;
	y: number;
	/** Existing vertex the click connects to. */
	vertexId?: string;
	/** Existing wall the click splits. */
	edgeId?: string;
	guides: DrawGuide[];
}

export function resolveWallPenTarget(
	pointer: { x: number; y: number },
	foundation: FoundationNode | null | undefined,
	activeVertexId: string | null,
	scale: number,
	freeAngle: boolean,
	metrics: MapMetrics,
): WallPenTarget {
	const vertices = foundation?.vertices ?? [];
	if (foundation) {
		const vertexId = hitTestFoundationVertices(pointer, foundation, scale);
		const vertex = vertexId ? vertices.find((v) => v.id === vertexId) : undefined;
		if (vertex) return { x: vertex.x, y: vertex.y, vertexId: vertex.id, guides: [] };
	}

	const active = activeVertexId ? vertices.find((v) => v.id === activeVertexId) : undefined;
	const snapped = snapDrawnVertex(
		pointer,
		active ?? null,
		vertices.filter((v) => v.id !== activeVertexId),
		scale,
		freeAngle,
	);

	if (foundation) {
		const edgeHit = hitTestFoundationEdges(snapped, foundation, scale, metrics);
		if (edgeHit) {
			return {
				x: Math.round(edgeHit.closest.x),
				y: Math.round(edgeHit.closest.y),
				edgeId: edgeHit.edgeId,
				guides: [],
			};
		}
	}
	return snapped;
}
