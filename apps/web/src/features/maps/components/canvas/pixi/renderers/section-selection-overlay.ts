/**
 * Section Selection Overlay
 *
 * Draws a thick stroke around any section whose linked Space is currently
 * selected. Rendered into `layers.overlay` (above walls, doors, icons) so
 * the selection ring stays visible even when an area sits partially under
 * a wall.
 *
 * Color matches the linked Space's availability stroke (sage / amber /
 * terracotta / warm gray) — consistent with how desk selection rings are
 * colored, so the visual language is shared across all selectable entities.
 *
 * Alpha pulses via the shared `selection-pulse` ticker, so this ring stays
 * in sync with the per-space selection rings instead of running its own
 * timer.
 */

import type { EditableSection } from "@app/map-core";
import * as PIXI from "pixi.js";
import type { SectionWithSpace, SpaceAvailabilityStatus } from "../../../../types";
import { AVAILABILITY_COLORS } from "../../../../types";
import { clearContainer } from "../utils/clear-container";
import { parsePathToPoints, ringToPoints } from "../utils/section-geometry";
import { registerPulseTarget } from "../utils/selection-pulse";

/** Bold stroke that reads clearly through walls and over availability fills. */
const SELECTION_STROKE_WIDTH = 8;

/** Resolve the stroke hex for a given availability status. */
function strokeHexFor(status: SpaceAvailabilityStatus | undefined): number {
	const color = AVAILABILITY_COLORS[status ?? "available"].stroke;
	return Number.parseInt(color.replace("#", ""), 16);
}

export function renderSectionSelectionOverlay(
	layer: PIXI.Container,
	sections: SectionWithSpace[],
	spaceAvailability: Map<string, SpaceAvailabilityStatus>,
	selectedSpaceId: string | null,
	isEditMode: boolean,
	editableSections?: EditableSection[],
): void {
	clearContainer(layer);
	if (!selectedSpaceId) return;

	const strokeColor = strokeHexFor(spaceAvailability.get(selectedSpaceId));

	const graphics = new PIXI.Graphics();
	graphics.label = "sectionSelectionRing";
	graphics.eventMode = "none";

	let drewAny = false;

	if (isEditMode && editableSections) {
		for (const section of editableSections) {
			if (section.spaceId !== selectedSpaceId) continue;
			const outerRing = section.rings[0];
			if (!outerRing || outerRing.length < 3) continue;
			graphics.poly(ringToPoints(outerRing));
			graphics.stroke({ color: strokeColor, width: SELECTION_STROKE_WIDTH, alpha: 1 });
			drewAny = true;
		}
	} else {
		for (const section of sections) {
			if (section.linked_space_id !== selectedSpaceId) continue;
			if (!section.boundary_path) continue;
			const points = parsePathToPoints(section.boundary_path);
			if (points.length < 6) continue;
			graphics.poly(points);
			graphics.stroke({ color: strokeColor, width: SELECTION_STROKE_WIDTH, alpha: 1 });
			drewAny = true;
		}
	}

	if (!drewAny) {
		graphics.destroy();
		return;
	}

	layer.addChild(graphics);
	// Pulse alpha 0.55→1.0 in sync with desk selection rings via the shared ticker.
	registerPulseTarget(graphics);
}
