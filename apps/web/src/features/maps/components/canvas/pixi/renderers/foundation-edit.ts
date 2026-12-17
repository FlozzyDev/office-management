/**
 * Foundation edit HANDLES — the only thing edit mode adds to the walls.
 *
 * Wall bodies are never drawn here. They come from the walls layer
 * (`renderers/foundation.ts` `renderWalls`, geometry from map-core) in every
 * mode, so edit mode and view mode walls are identical by construction. This
 * file used to stroke every edge on its own with butt caps and stamp an
 * axis-aligned square on each shared vertex to hide the corner gap — those
 * squares were the "square nodes" only visible in edit mode, and the per-edge
 * strokes never mitered (2026-10-01).
 */

import type { FoundationNode } from "@app/map-core";
import * as PIXI from "pixi.js";
import { clearContainer } from "../utils/clear-container";

// ── Colors ────────────────────────────────────────────────────────────────────

const SELECTED_COLOR = 0x5c9069; // sage green
const DEFAULT_COLOR = 0xffffff;
const MERGE_TARGET_COLOR = 0x3e8a7e; // teal
const MERGE_TARGET_RING_COLOR = 0x3e8a7e; // teal for outer ring
const VERTEX_BORDER_COLOR = 0x8a8680;

/** Vertex handles are a fixed size — wall thickness is a constant, so the
 * handle radius has no reason to track it. */
const HANDLE_RADIUS = 8;
const STROKE_WIDTH = 1;

// ── Public API ────────────────────────────────────────────────────────────────

/**
 * Render the vertex handles for foundation edit mode, batched into three
 * Graphics objects (default, selected, merge target) instead of one per
 * vertex. No eventMode — the builder uses its own hit testing.
 */
export function renderFoundationEditing(
	container: PIXI.Container,
	foundation: FoundationNode,
	options: {
		selectedVertexIds: Set<string>;
		activeVertexId: string | null;
		mergeTargetVertexId: string | null;
	},
): void {
	clearContainer(container);

	if (!foundation.vertices || foundation.vertices.length === 0) return;

	const defaultGraphics = new PIXI.Graphics();
	defaultGraphics.label = "foundation_edit_vertices_default";
	const selectedGraphics = new PIXI.Graphics();
	selectedGraphics.label = "foundation_edit_vertices_selected";
	const mergeGraphics = new PIXI.Graphics();
	mergeGraphics.label = "foundation_edit_vertices_merge";

	for (const vertex of foundation.vertices) {
		const isMergeTarget = vertex.id === options.mergeTargetVertexId;
		const isSelected =
			options.selectedVertexIds.has(vertex.id) || vertex.id === options.activeVertexId;

		if (isMergeTarget) {
			// Outer ring marks the merge target, then the handle itself
			mergeGraphics.circle(vertex.x, vertex.y, HANDLE_RADIUS + 4);
			mergeGraphics.stroke({ width: 2, color: MERGE_TARGET_RING_COLOR, alpha: 0.7 });
			mergeGraphics.circle(vertex.x, vertex.y, HANDLE_RADIUS);
			mergeGraphics.fill({ color: MERGE_TARGET_COLOR });
			mergeGraphics.stroke({ width: STROKE_WIDTH, color: VERTEX_BORDER_COLOR });
		} else if (isSelected) {
			selectedGraphics.circle(vertex.x, vertex.y, HANDLE_RADIUS);
			selectedGraphics.fill({ color: SELECTED_COLOR });
			selectedGraphics.stroke({ width: STROKE_WIDTH, color: VERTEX_BORDER_COLOR });
		} else {
			defaultGraphics.circle(vertex.x, vertex.y, HANDLE_RADIUS);
			defaultGraphics.fill({ color: DEFAULT_COLOR });
			defaultGraphics.stroke({ width: STROKE_WIDTH, color: VERTEX_BORDER_COLOR });
		}
	}

	container.addChild(defaultGraphics);
	container.addChild(selectedGraphics);
	container.addChild(mergeGraphics);
}
