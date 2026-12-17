/**
 * Shared Section Converters
 * Bidirectional conversion between TraceSection (database) and EditableSection (editor)
 */

import type { SpaceTypeCategory } from "../types";
import { getSectionFillColor } from "./colors";
import { calculateCentroidFromVertices, calculateSectionArea, generateId } from "./geometry";
import type {
	EditableSection,
	SectionLabel,
	SectionType,
	SectionVertex,
	TraceSectionData,
} from "./types";

/**
 * Space info needed for section conversion.
 * Live space data is preferred over stale denormalized values on the trace section.
 */
export interface SpaceInfo {
	_id: string;
	label: string;
	/** The label as drawn on the map, when it runs over several lines */
	labelLines?: string[];
	/** Live capacity from the Space entity (overrides stale section.space_capacity) */
	capacity?: number;
	/** Live space type name (display only) */
	spaceTypeName?: string;
	/** Live space type category (drives fill color + tab sync) */
	spaceTypeCategory?: SpaceTypeCategory;
}

/**
 * Convert vertices to SVG path data
 */
function verticesToPath(vertices: SectionVertex[]): string {
	if (vertices.length === 0) return "";
	const parts = vertices.map((v, i) => `${i === 0 ? "M" : "L"} ${v.x} ${v.y}`);
	return `${parts.join(" ")} Z`;
}

/**
 * Convert TraceSection (database format) to EditableSection (editor format)
 *
 * @param section - The trace section from the database
 * @param spaces - Available spaces for linking (optional)
 */
export function traceSectionToEditable(
	section: TraceSectionData,
	spaces: SpaceInfo[] = [],
): EditableSection {
	// Find linked space — linked_space_id is the single source of truth
	const linkedSpace = section.linked_space_id
		? spaces.find((s) => s._id === section.linked_space_id)
		: undefined;

	// Convert to rings format (multi-ring polygon support)
	let rings: SectionVertex[][];
	if (section.rings && section.rings.length > 0) {
		rings = section.rings.map((ring) => ring.map(([x, y]) => ({ id: generateId(), x, y })));
	} else {
		// Legacy format: convert polygon_coordinates to single outer ring
		const outerRing: SectionVertex[] = section.polygon_coordinates.map(([x, y]) => ({
			id: generateId(),
			x,
			y,
		}));
		rings = [outerRing];
	}

	const outerRing = rings[0] ?? [];
	const centroid = calculateCentroidFromVertices(outerRing);
	const area = calculateSectionArea(rings);

	// Initialize label for space-area sections
	let label: SectionLabel | undefined;
	if (linkedSpace && section.type === "space-area") {
		label = section.label ? { ...section.label } : { x: centroid[0], y: centroid[1], fontSize: 16 };
	}

	return {
		id: `section_${section.section_id}`,
		rings,
		fill: getSectionFillColor(section.type as SectionType, linkedSpace?.spaceTypeCategory),
		sectionType: section.type as SectionType,
		source: "detected",
		name: section.name,
		description: section.description,
		spaceId: linkedSpace?._id,
		spaceLabel: linkedSpace?.label,
		spaceLabelLines: linkedSpace?.labelLines,
		// Always from the Space entity — trace section may have stale denormalized values
		spaceTypeName: linkedSpace?.spaceTypeName,
		spaceTypeCategory: linkedSpace?.spaceTypeCategory,
		spaceCapacity: linkedSpace?.capacity,
		label,
		imageUrl: section.image_url,
		area,
		centroid,
	};
}

/**
 * Convert EditableSection (editor format) to TraceSection (database format)
 *
 * @param section - The editable section from the editor
 */
export function editableToTraceSection(
	section: EditableSection,
): Omit<TraceSectionData, "created_at"> {
	const sectionId = section.id.replace("section_", "");
	const outerRing = section.rings[0] ?? [];

	// Convert outer ring to polygon_coordinates for backwards compatibility
	const polygonCoordinates: [number, number][] = outerRing.map((v) => [v.x, v.y]);

	// Convert all rings to coordinate format
	const rings: [number, number][][] = section.rings.map((ring) =>
		ring.map((v) => [v.x, v.y] as [number, number]),
	);

	return {
		section_id: sectionId,
		type: section.sectionType,
		polygon_coordinates: polygonCoordinates,
		rings: section.rings.length > 1 ? rings : undefined,
		boundary_path: verticesToPath(outerRing),
		linked_space_id: section.spaceId,
		name: section.name?.trim() || undefined,
		description: section.description?.trim() || undefined,
		label: section.label
			? {
					x: section.label.x,
					y: section.label.y,
					fontSize: section.label.fontSize,
					sizeOverride: section.label.sizeOverride,
					rotation: section.label.rotation,
					positionOverride: section.label.positionOverride,
					hasBackground: section.label.hasBackground,
					backgroundColor: section.label.backgroundColor,
				}
			: undefined,
		image_url: section.imageUrl,
		// space_type_name / space_capacity intentionally NOT written back —
		// these are derived from the Space entity at read time, not stored on the trace section.
	};
}
