/**
 * Path Tracing Utilities for Maps Feature
 * Algorithms for tracing continuous paths through an edge network
 */

import type { Edge, PathNode, VectorNetwork } from "@app/map-core";

/**
 * Build adjacency map for the network
 */
export function buildAdjacencyMap(edges: Edge[]): Map<string, string[]> {
	const adjacency = new Map<string, string[]>();

	for (const edge of edges) {
		if (!adjacency.has(edge.from)) adjacency.set(edge.from, []);
		if (!adjacency.has(edge.to)) adjacency.set(edge.to, []);
		adjacency.get(edge.from)?.push(edge.to);
		adjacency.get(edge.to)?.push(edge.from);
	}

	return adjacency;
}

/**
 * Exterior boundary validation result
 */
export interface ExteriorValidation {
	valid: boolean;
	boundary?: PathNode[];
	reason?: string;
	problemNodeIds?: string[];
	partialBoundary?: PathNode[];
}

/**
 * Find the exterior boundary with diagnostics
 */
function findExteriorBoundaryWithDiagnostics(network: VectorNetwork): {
	boundary: PathNode[] | null;
	failureReason?: string;
	problemNodeIds?: string[];
	partialBoundary?: PathNode[];
} {
	if (network.nodes.length < 3 || network.edges.length < 3) {
		return {
			boundary: null,
			failureReason: "Need at least 3 nodes and 3 edges",
		};
	}

	const adjacency = buildAdjacencyMap(network.edges);

	let startNode = network.nodes[0];
	for (const node of network.nodes) {
		if (
			node.position.x < startNode.position.x ||
			(node.position.x === startNode.position.x && node.position.y < startNode.position.y)
		) {
			startNode = node;
		}
	}

	const startNeighbors = adjacency.get(startNode.id);
	if (!startNeighbors || startNeighbors.length === 0) {
		return {
			boundary: null,
			failureReason: "Leftmost node is disconnected",
			problemNodeIds: [startNode.id],
		};
	}

	const boundary: PathNode[] = [startNode];
	let current = startNode;
	let prevAngle = Math.PI / 2;
	const visitedEdges = new Set<string>();

	while (true) {
		const neighbors = adjacency.get(current.id) || [];
		if (neighbors.length === 0) {
			return {
				boundary: null,
				failureReason: "Dead end at node - no connections",
				problemNodeIds: [current.id],
				partialBoundary: boundary,
			};
		}

		let bestNeighbor: PathNode | null = null;
		let bestTurnAngle = Number.NEGATIVE_INFINITY;

		for (const neighborId of neighbors) {
			const neighbor = network.nodes.find((n) => n.id === neighborId);
			if (!neighbor) continue;

			const angle = Math.atan2(
				neighbor.position.y - current.position.y,
				neighbor.position.x - current.position.x,
			);

			let turnAngle = angle - (prevAngle + Math.PI);

			while (turnAngle < 0) turnAngle += 2 * Math.PI;
			while (turnAngle >= 2 * Math.PI) turnAngle -= 2 * Math.PI;

			if (turnAngle > bestTurnAngle) {
				bestTurnAngle = turnAngle;
				bestNeighbor = neighbor;
			}
		}

		if (!bestNeighbor) {
			return {
				boundary: null,
				failureReason: "Could not find next node in traversal",
				problemNodeIds: [current.id],
				partialBoundary: boundary,
			};
		}

		if (bestNeighbor.id === startNode.id && boundary.length >= 3) {
			return { boundary };
		}

		const edgeKey = `${current.id}-${bestNeighbor.id}`;
		if (visitedEdges.has(edgeKey)) {
			const loopStartIndex = boundary.findIndex((n) => n.id === bestNeighbor.id);
			const loopNodes =
				loopStartIndex >= 0
					? boundary.slice(loopStartIndex).map((n) => n.id)
					: [current.id, bestNeighbor.id];

			return {
				boundary: null,
				failureReason:
					"Traversal got stuck in a loop without returning to start. The exterior boundary may have a gap.",
				problemNodeIds: loopNodes,
				partialBoundary: boundary,
			};
		}
		visitedEdges.add(edgeKey);

		boundary.push(bestNeighbor);
		prevAngle = Math.atan2(
			bestNeighbor.position.y - current.position.y,
			bestNeighbor.position.x - current.position.x,
		);
		current = bestNeighbor;

		if (boundary.length > network.nodes.length * 2) {
			return {
				boundary: null,
				failureReason: `Traversal exceeded safety limit (${network.nodes.length * 2} steps)`,
				problemNodeIds: [current.id, startNode.id],
				partialBoundary: boundary,
			};
		}
	}
}

/**
 * Validate that the network has a closed exterior boundary
 */
export function validateExteriorClosure(network: VectorNetwork): ExteriorValidation {
	if (network.nodes.length < 3) {
		return {
			valid: false,
			reason: "Need at least 3 nodes to form a closed shape",
		};
	}

	if (network.edges.length < 3) {
		return {
			valid: false,
			reason: "Need at least 3 edges to form a closed shape",
		};
	}

	const result = findExteriorBoundaryWithDiagnostics(network);

	if (!result.boundary) {
		return {
			valid: false,
			reason: result.failureReason || "Could not trace a closed exterior boundary",
			problemNodeIds: result.problemNodeIds,
			partialBoundary: result.partialBoundary,
		};
	}

	return {
		valid: true,
		boundary: result.boundary,
	};
}
