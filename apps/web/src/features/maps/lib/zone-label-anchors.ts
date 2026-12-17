/**
 * Zone labels that follow an icon of the same name (the rule and the maths
 * are map-core `anchorZoneLabels`). Applied to the data on its way to the
 * canvas: the zone's label moves under the icon and drops its type line, and
 * the icon's own name is not drawn.
 */

import {
	type EditableSection,
	type IconForAnchor,
	type ZoneForAnchor,
	type ZoneLabelAnchor,
	anchorZoneLabels,
	zoneLabelNameSize,
	zoneNameLines,
} from "@app/map-core";
import type { IconInstance, SectionWithSpace } from "../types";

export type ZoneLabelAnchors = Map<string, ZoneLabelAnchor>;

const NO_ANCHORS: ZoneLabelAnchors = new Map();

/**
 * `orientation` is the map's view rotation. Icons stay upright on screen, so
 * map-core turns "under the icon" back into map coordinates.
 */
export function findZoneLabelAnchors(
	zones: ZoneForAnchor[],
	icons: IconInstance[],
	iconHeight: (icon: IconInstance) => number,
	orientation = 0,
): ZoneLabelAnchors {
	if (zones.length === 0 || icons.length === 0) return NO_ANCHORS;
	const candidates: IconForAnchor[] = icons.map((icon) => ({
		id: icon.id,
		name: icon.name,
		x: icon.x,
		y: icon.y,
		height: iconHeight(icon),
	}));
	const anchors = anchorZoneLabels(zones, candidates, orientation);
	if (anchors.size === 0) return NO_ANCHORS;
	return anchors;
}

export function storedZonesForAnchor(sections: SectionWithSpace[]): ZoneForAnchor[] {
	const zones: ZoneForAnchor[] = [];
	for (const section of sections) {
		if (section.type !== "space-area") continue;
		const name = section.space?.label ?? section.name;
		if (!name || !section.polygon_coordinates) continue;
		zones.push({
			id: section.section_id,
			name,
			polygon: section.polygon_coordinates.map(([x, y]) => ({ x, y })),
			capacity: section.space?.is_reservable !== false ? section.space_capacity : undefined,
			nameLines: zoneNameLines(name, section.space?.label_lines),
			nameFontSize: zoneLabelNameSize(section.label),
		});
	}
	return zones;
}

export function draftZonesForAnchor(sections: Iterable<EditableSection>): ZoneForAnchor[] {
	const zones: ZoneForAnchor[] = [];
	for (const section of sections) {
		if (section.sectionType !== "space-area") continue;
		const name = section.spaceLabel ?? section.name;
		const ring = section.rings[0];
		if (!name || !ring) continue;
		zones.push({
			id: section.id,
			name,
			polygon: ring,
			capacity: section.spaceTypeCategory !== "aoi" ? section.spaceCapacity : undefined,
			nameLines: zoneNameLines(name, section.spaceLabelLines),
			nameFontSize: zoneLabelNameSize(section.label),
		});
	}
	return zones;
}

/** Icons with the name hidden on those that stand for a zone. */
export function hideAnchoredIconNames(
	icons: IconInstance[],
	anchors: ZoneLabelAnchors,
): IconInstance[] {
	if (anchors.size === 0) return icons;
	const anchored = new Set<string>();
	for (const anchor of anchors.values()) anchored.add(anchor.iconId);
	return icons.map((icon) => (anchored.has(icon.id) ? { ...icon, showLabel: false } : icon));
}

export function anchorStoredSections(
	sections: SectionWithSpace[],
	anchors: ZoneLabelAnchors,
): SectionWithSpace[] {
	if (anchors.size === 0) return sections;
	return sections.map((section) => {
		const anchor = anchors.get(section.section_id);
		if (!anchor) return section;
		return {
			...section,
			space_type_name: undefined,
			labelUnderIconSize: anchor.iconSize,
			label: {
				fontSize: section.label?.fontSize ?? 16,
				...section.label,
				x: anchor.x,
				y: anchor.y,
				positionOverride: true,
			},
		};
	});
}

export function anchorDraftSections(
	sections: EditableSection[],
	anchors: ZoneLabelAnchors,
): EditableSection[] {
	if (anchors.size === 0) return sections;
	return sections.map((section) => {
		const anchor = anchors.get(section.id);
		if (!anchor) return section;
		return {
			...section,
			spaceTypeName: undefined,
			labelUnderIconSize: anchor.iconSize,
			label: {
				fontSize: section.label?.fontSize ?? 16,
				...section.label,
				x: anchor.x,
				y: anchor.y,
				positionOverride: true,
			},
		};
	});
}
