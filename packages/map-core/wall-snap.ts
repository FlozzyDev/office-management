/**
 * Wall Snap Utility
 * Projects a point onto the nearest foundation wall edge and places doors
 * and windows along it.
 */

/**
 * Structural input shape — accepts both the runtime `FoundationNode`
 * and the persisted `TraceFoundation` (the latter is used during door
 * hydration in `getDoorsFromTrace` before a full FoundationNode exists).
 * Both expose the same `{vertices, edges}` substructure.
 */
export interface SnapFoundationLike {
	vertices: ReadonlyArray<{ id: string; x: number; y: number }>;
	edges: ReadonlyArray<{
		id: string;
		from: string;
		to: string;
		type?: "exterior" | "interior";
	}>;
}

export interface WallSnapResult {
	/** Snapped X position (on the wall) */
	x: number;
	/** Snapped Y position (on the wall) */
	y: number;
	/** Distance from the original point to the snap point */
	distance: number;
	/** Start vertex of the wall segment */
	segFrom: { x: number; y: number };
	/** End vertex of the wall segment */
	segTo: { x: number; y: number };
	/** Wall angle in radians (for rendering alignment) */
	wallAngle: number;
	/** 0-1 parameter along the segment */
	t: number;
	/** Edge type of the matched wall segment */
	edgeType: "exterior" | "interior";
}

/**
 * Snap a point to the nearest foundation wall edge.
 *
 * @param point - World position to snap
 * @param foundation - Foundation node with vertices and edges
 * @param threshold - Maximum perpendicular distance to consider (default 20px)
 * @returns Snap result or null if no wall is within threshold
 */
export function snapToNearestWall(
	point: { x: number; y: number },
	foundation: SnapFoundationLike,
	threshold = 20,
): WallSnapResult | null {
	const vertexMap = new Map<string, { x: number; y: number }>();
	for (const v of foundation.vertices) {
		vertexMap.set(v.id, { x: v.x, y: v.y });
	}

	let best: WallSnapResult | null = null;

	for (const edge of foundation.edges) {
		const fromV = vertexMap.get(edge.from);
		const toV = vertexMap.get(edge.to);
		if (!fromV || !toV) continue;

		const dx = toV.x - fromV.x;
		const dy = toV.y - fromV.y;
		const lengthSq = dx * dx + dy * dy;
		if (lengthSq === 0) continue;

		// Project point onto the edge line, clamped to [0, 1]
		const t = Math.max(
			0,
			Math.min(1, ((point.x - fromV.x) * dx + (point.y - fromV.y) * dy) / lengthSq),
		);

		const projX = fromV.x + t * dx;
		const projY = fromV.y + t * dy;
		const dist = Math.sqrt((point.x - projX) ** 2 + (point.y - projY) ** 2);

		if (dist < threshold && (!best || dist < best.distance)) {
			best = {
				x: projX,
				y: projY,
				distance: dist,
				segFrom: { x: fromV.x, y: fromV.y },
				segTo: { x: toV.x, y: toV.y },
				wallAngle: Math.atan2(dy, dx),
				t,
				edgeType: edge.type ?? "exterior",
			};
		}
	}

	return best;
}

/** Where a door or window centre lands on a wall. */
export interface WallPlacement {
	x: number;
	y: number;
	/** True when the centre was pulled onto the wall's midpoint. */
	atMidpoint: boolean;
}

/**
 * Place a door or window centre along the wall it was snapped to.
 *
 * The centre is free along the wall in whole pixels, kept `halfLength`
 * inside both ends, and pulled onto the wall's midpoint when within
 * `midpointTolerance` of it. A wall shorter than the piece centres it.
 */
export function placeOnWall(
	snap: WallSnapResult,
	halfLength: number,
	midpointTolerance = 0,
): WallPlacement {
	const dx = snap.segTo.x - snap.segFrom.x;
	const dy = snap.segTo.y - snap.segFrom.y;
	const wallLength = Math.hypot(dx, dy);
	if (wallLength === 0) return { x: snap.x, y: snap.y, atMidpoint: false };

	const mid = wallLength / 2;
	const raw = snap.t * wallLength;
	let along: number;
	let atMidpoint = false;
	if (wallLength <= halfLength * 2 || Math.abs(raw - mid) <= midpointTolerance) {
		along = mid;
		atMidpoint = true;
	} else {
		along = Math.max(halfLength, Math.min(wallLength - halfLength, Math.round(raw)));
	}

	return {
		x: snap.segFrom.x + (along / wallLength) * dx,
		y: snap.segFrom.y + (along / wallLength) * dy,
		atMidpoint,
	};
}
