/**
 * Shared Section Types
 * Used by the map viewer + editor for section rendering and editing.
 */

import type { SpaceTypeCategory } from "../types";

/**
 * Visible radius of a section vertex handle in world coordinates.
 * Single source of truth for both rendering (`renderSectionVertices`) and
 * geometry cleanup (`mergeOverlappingHandleVertices`) — when two vertex
 * handles are within this distance of each other, they visually overlap.
 */
export const SECTION_VERTEX_HANDLE_RADIUS = 9;

/**
 * Section types for classification - aligned with TraceSectionType from core-domain.
 *
 * - `space-area`: polygon linked to a Space (Meeting Room / Office / Area of Interest)
 * - `wall-filler`: decorative wall-color polygon (Walls → Filler tab). Not linked to a
 *   Space, not interactive in viewer mode; renders above the wall layer to mask gaps.
 */
export type SectionType = "space-area" | "wall-filler";

/**
 * Section vertex - polygon point with ID for consistent editing behavior
 */
export interface SectionVertex {
	id: string;
	x: number;
	y: number;
}

/**
 * Section label - position and styling for section labels
 * Labels are draggable at absolute canvas coordinates.
 */
export interface SectionLabel {
	x: number;
	y: number;
	/** Size of the name in pixels; in force only with `sizeOverride`. */
	fontSize: number;
	/** When true, the name is drawn at `fontSize` instead of being fitted to the zone */
	sizeOverride?: boolean;
	rotation?: number;
	/** When true, use the stored x/y position instead of dynamic placement */
	positionOverride?: boolean;
	/** Draw a filled pill behind the label text for legibility. */
	hasBackground?: boolean;
	/** Pill background color (hex, admin preset palette). */
	backgroundColor?: string;
}

/**
 * Editable section - decoupled from any renderer node union type.
 * Used by both the section edit store and the Map Viewer.
 *
 * Supports multi-ring polygons for holes (donut shapes):
 * - rings[0] = outer boundary
 * - rings[1+] = holes (inner boundaries)
 */
export interface EditableSection {
	id: string;
	rings: SectionVertex[][];
	fill?: string;
	sectionType: SectionType;
	source: "detected" | "drawn";
	name?: string;
	description?: string;
	spaceId?: string;
	spaceLabel?: string;
	/** The linked space's `label_lines`: the name as drawn, when it runs over several lines */
	spaceLabelLines?: string[];
	/** Display-only — never use for logic; key off spaceTypeCategory instead */
	spaceTypeName?: string;
	/** Stable category of the linked space's type — drives colors and tab sync */
	spaceTypeCategory?: SpaceTypeCategory;
	spaceCapacity?: number;
	label?: SectionLabel;
	/** Size of the icon the label hangs under; set on the way to the canvas, never stored. */
	labelUnderIconSize?: number;
	imageUrl?: string;
	area?: number;
	centroid?: [number, number];
}

/**
 * Persisted section shape (`TraceSection` in the API client / Trace document).
 * Structural mirror so map-core stays free of app imports.
 */
export interface TraceSectionData {
	section_id: string;
	type: SectionType;
	polygon_coordinates: [number, number][];
	rings?: [number, number][][];
	boundary_path?: string;
	linked_space_id?: string;
	name?: string;
	label?: SectionLabel;
	description?: string;
	image_url?: string;
	/** Denormalized space type name for label display */
	space_type_name?: string;
	/** Denormalized space capacity for label display */
	space_capacity?: number;
	created_at?: string;
}
