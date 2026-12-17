/**
 * Module-level clipboard for wall-filler sections.
 *
 * Wall fillers don't fit the existing template-based clipboard (icons /
 * objects / spaces) because each filler is a polygon, not a template-instance
 * at a single (x,y). This standalone clipboard captures the ring geometry
 * relative to the polygon's centroid; paste re-anchors the centroid at the
 * cursor and rebuilds a fresh EditableSection.
 */

import type { EditableSection } from "@app/map-core";
import {
	calculateGeometricCentroid,
	calculatePolygonAreaFromVertices,
	generateId,
} from "@app/map-core";

interface FillerClipboardEntry {
	/** Ring vertices relative to the centroid of the copied filler. */
	rings: { x: number; y: number }[][];
}

let clipped: FillerClipboardEntry | null = null;

export function copyFillerToClipboard(section: EditableSection): void {
	if (section.sectionType !== "wall-filler") return;
	const outer = section.rings[0];
	if (!outer || outer.length < 3) return;

	const [cx, cy] = calculateGeometricCentroid(outer);
	clipped = {
		rings: section.rings.map((ring) => ring.map((v) => ({ x: v.x - cx, y: v.y - cy }))),
	};
}

export function hasFillerInClipboard(): boolean {
	return clipped !== null;
}

/**
 * Build a fresh EditableSection from the clipped filler anchored at the
 * given world position. Returns null when the clipboard is empty.
 */
export function buildFillerFromClipboard(anchor: { x: number; y: number }): EditableSection | null {
	if (!clipped) return null;
	const rings = clipped.rings.map((ring) =>
		ring.map((v) => ({ id: generateId(), x: v.x + anchor.x, y: v.y + anchor.y })),
	);
	const outer = rings[0];
	if (!outer || outer.length < 3) return null;
	const [cx, cy] = calculateGeometricCentroid(outer);
	return {
		id: `section_${generateId()}`,
		rings,
		sectionType: "wall-filler",
		source: "drawn",
		centroid: [cx, cy],
		area: calculatePolygonAreaFromVertices(outer),
	};
}

/**
 * Duplicate an EditableSection (a wall-filler) at a translated position.
 * Used by Alt-drag clone to produce a sibling filler in one step.
 */
export function cloneFillerWithOffset(
	section: EditableSection,
	dx: number,
	dy: number,
): EditableSection | null {
	if (section.sectionType !== "wall-filler") return null;
	const outer = section.rings[0];
	if (!outer || outer.length < 3) return null;

	const rings = section.rings.map((ring) =>
		ring.map((v) => ({ id: generateId(), x: v.x + dx, y: v.y + dy })),
	);
	const cloneOuter = rings[0];
	const [cx, cy] = calculateGeometricCentroid(cloneOuter);
	return {
		id: `section_${generateId()}`,
		rings,
		sectionType: "wall-filler",
		source: "drawn",
		centroid: [cx, cy],
		area: calculatePolygonAreaFromVertices(cloneOuter),
	};
}
