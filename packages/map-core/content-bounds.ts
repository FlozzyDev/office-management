/**
 * Content bounds (AABB) for camera fitting and the bounding-box store.
 */

import {
	FALLBACK_FOOTPRINT,
	type FootprintPosition,
	type FootprintTemplate,
	resolveFootprint,
} from "./footprint";
import type { SpaceVisualInstance } from "./types";

/** Icon instance fields the bounds walk reads (center anchored). */
export interface BoundsIconLike extends FootprintPosition {
	templateId: string;
	x: number;
	y: number;
}

/** Object instance fields the bounds walk reads (center anchored). */
export interface BoundsObjectLike extends FootprintPosition {
	templateId: string;
	x: number;
	y: number;
}

/** Section fields the bounds walk reads. */
export interface BoundsSectionLike {
	polygon_coordinates?: ReadonlyArray<readonly [number, number]>;
}

export interface BoundsBackgroundImage {
	transform: { x: number; y: number; scale: number };
	naturalWidth: number | null;
	naturalHeight: number | null;
	visible: boolean;
}

/**
 * Calculate comprehensive content bounds (an AABB) from ALL map elements:
 * - Foundation vertices (walls)
 * - Sections (polygon coordinates)
 * - Space visuals (x, y positions with size)
 * - Icons (x, y positions with size)
 * - Objects (x, y positions with size)
 *
 * Exterior-walls-first: once the foundation has ≥3 vertices the background
 * image stops contributing, so hiding the floorplan (or having one larger
 * than the building) can never shift the box.
 */
export function calculateContentBounds(
	foundation: { vertices: Array<{ x: number; y: number }> } | null | undefined,
	sections: ReadonlyArray<BoundsSectionLike>,
	spaceVisuals: ReadonlyArray<SpaceVisualInstance>,
	icons: ReadonlyArray<BoundsIconLike>,
	objects: ReadonlyArray<BoundsObjectLike>,
	spaceTemplates: ReadonlyMap<string, FootprintTemplate>,
	iconTemplates: ReadonlyMap<string, FootprintTemplate>,
	objectTemplates: ReadonlyMap<string, FootprintTemplate>,
	backgroundImage?: BoundsBackgroundImage | null,
): { x: number; y: number; width: number; height: number } | null {
	let minX = Number.POSITIVE_INFINITY;
	let minY = Number.POSITIVE_INFINITY;
	let maxX = Number.NEGATIVE_INFINITY;
	let maxY = Number.NEGATIVE_INFINITY;

	let hasContent = false;

	// 1. Include foundation vertex bounds (walls)
	if (foundation?.vertices?.length) {
		for (const v of foundation.vertices) {
			hasContent = true;
			minX = Math.min(minX, v.x);
			minY = Math.min(minY, v.y);
			maxX = Math.max(maxX, v.x);
			maxY = Math.max(maxY, v.y);
		}
	}

	// 2. Include section bounds
	for (const section of sections) {
		if (section.polygon_coordinates) {
			for (const [x, y] of section.polygon_coordinates) {
				hasContent = true;
				minX = Math.min(minX, x);
				minY = Math.min(minY, y);
				maxX = Math.max(maxX, x);
				maxY = Math.max(maxY, y);
			}
		}
	}

	// 3. Include space visual bounds (center-anchored, need to add half size)
	for (const visual of spaceVisuals) {
		const template = spaceTemplates.get(visual.templateId);
		const { width, height } = resolveFootprint(visual, template ?? FALLBACK_FOOTPRINT);
		const halfW = width / 2;
		const halfH = height / 2;

		hasContent = true;
		minX = Math.min(minX, visual.x - halfW);
		minY = Math.min(minY, visual.y - halfH);
		maxX = Math.max(maxX, visual.x + halfW);
		maxY = Math.max(maxY, visual.y + halfH);
	}

	// 4. Include icon bounds
	for (const icon of icons) {
		const template = iconTemplates.get(icon.templateId);
		const { width, height } = resolveFootprint(icon, template ?? FALLBACK_FOOTPRINT);

		hasContent = true;
		minX = Math.min(minX, icon.x - width / 2);
		minY = Math.min(minY, icon.y - height / 2);
		maxX = Math.max(maxX, icon.x + width / 2);
		maxY = Math.max(maxY, icon.y + height / 2);
	}

	// 5. Include object bounds (center-anchored)
	for (const obj of objects) {
		const template = objectTemplates.get(obj.templateId);
		const { width, height } = resolveFootprint(obj, template ?? FALLBACK_FOOTPRINT);
		const halfW = width / 2;
		const halfH = height / 2;

		hasContent = true;
		minX = Math.min(minX, obj.x - halfW);
		minY = Math.min(minY, obj.y - halfH);
		maxX = Math.max(maxX, obj.x + halfW);
		maxY = Math.max(maxY, obj.y + halfH);
	}

	// 6. Include background image bounds (top-left anchored)
	//
	// Only contribute when no exterior walls exist yet — once foundation
	// vertices are drawn, the walls are the canonical extent, so toggling
	// the floorplan's visibility (or having a floorplan that's larger than
	// the building) doesn't shift the bounding box. `visible` is intentionally
	// NOT checked: bounds are a structural property of the map, independent
	// of the user's hide/show toggle.
	const hasExteriorWalls = (foundation?.vertices?.length ?? 0) >= 3;
	if (
		!hasExteriorWalls &&
		backgroundImage?.naturalWidth != null &&
		backgroundImage.naturalHeight != null &&
		backgroundImage.naturalWidth > 0 &&
		backgroundImage.naturalHeight > 0
	) {
		const { x, y, scale } = backgroundImage.transform;
		const imgW = backgroundImage.naturalWidth * scale;
		const imgH = backgroundImage.naturalHeight * scale;

		hasContent = true;
		minX = Math.min(minX, x);
		minY = Math.min(minY, y);
		maxX = Math.max(maxX, x + imgW);
		maxY = Math.max(maxY, y + imgH);
	}

	// Return null if no content found
	if (!hasContent) {
		return null;
	}

	// Return raw bounds — padding is applied by the bounding box store
	return {
		x: minX,
		y: minY,
		width: maxX - minX,
		height: maxY - minY,
	};
}
