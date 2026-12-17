/**
 * Foundation Types
 * Types for foundation (walls), doors, windows, sections, and related structures.
 */

import type { SectionType } from "../sections/types";
import type { Point } from "../types";

export type { SectionType };
export type { Point };

// ── Vector Network (SVG export / path tracing) ─────────────────────────────

export interface PathNode {
	id: string;
	position: Point;
	cornerRadius?: number;
}

export interface Edge {
	id: string;
	from: string;
	to: string;
}

export interface VectorNetwork {
	nodes: PathNode[];
	edges: Edge[];
	strokeColor: string;
	strokeWidth: number;
}

// ── Foundation ──────────────────────────────────────────────────────────────

/**
 * Base vertex type - shared structure for all editable polygon vertices
 */
export interface Vertex {
	id: string;
	x: number;
	y: number;
}

/**
 * Foundation vertex - extends base with corner radius for wall junctions
 */
export interface FoundationVertex extends Vertex {
	/** Optional corner radius for rounded corners */
	cornerRadius?: number;
}

export interface FoundationEdge {
	id: string;
	from: string;
	to: string;
	/** Wall type — exterior (building boundary) or interior (room dividers) */
	type: "exterior" | "interior";
}

/**
 * Foundation node - the wall network (singleton, id is always "foundation")
 *
 * Contains vertices and edges representing wall junctions and connections.
 * Wall thickness is not stored on the foundation: it is one pair per floor
 * (`MapMetrics.wallThickness`). The per-edge `type` picks which of the two
 * applies.
 */
export interface FoundationNode {
	type: "foundation";
	/** Always "foundation" - singleton in the nodes Map */
	id: string;
	/** Wall junction points */
	vertices: FoundationVertex[];
	/** Connections between vertices (walls) */
	edges: FoundationEdge[];
	/** Wall stroke color — applies to all walls regardless of type */
	strokeColor: string;
}

// ── Doors ───────────────────────────────────────────────────────────────────

/**
 * Door instance - runtime representation of a door placed on the map.
 *
 * `wallType` is stamped on placement and re-verified on every move so the
 * door's rendered thickness always matches the wall it sits on (see
 * `MapMetrics.wallThickness`).
 */
export interface DoorInstance {
	/** Unique identifier for this door */
	id: string;
	/** Absolute X position on the map */
	x: number;
	/** Absolute Y position on the map */
	y: number;
	/** Type of wall this door is anchored to. Drives door thickness. */
	wallType: "exterior" | "interior";
	/** Drawn length in pixels. Absent = the default door length. */
	length?: number;
	/** Two leaves instead of one. */
	double?: boolean;
	/** "door", or "opening" for a gap with no leaf. */
	kind?: "door" | "opening";
}

/**
 * Window instance — runtime representation of a window placed along a wall.
 *
 * Stored as two endpoints because windows have a user-defined length set via
 * drag (unlike doors, which are point-anchored with a fixed length). The
 * segment (x1, y1) → (x2, y2) defines the window's length and orientation;
 * the renderer draws a rectangle along this segment whose perpendicular
 * thickness is 3/4 of the wall's thickness (centered on the wall centerline).
 */
export interface WindowInstance {
	/** Unique identifier for this window */
	id: string;
	/** Anchor endpoint X */
	x1: number;
	/** Anchor endpoint Y */
	y1: number;
	/** Far endpoint X */
	x2: number;
	/** Far endpoint Y */
	y2: number;
	/** Type of wall this window is anchored to. Drives window thickness. */
	wallType: "exterior" | "interior";
}

// ── Sections ────────────────────────────────────────────────────────────────

/**
 * Section vertex - polygon point with ID for consistent editing behavior
 */
export type SectionVertex = Vertex;

/**
 * Section label - position and styling for Space Section Visual labels
 * Labels are draggable nodes at absolute canvas coordinates.
 */
export interface SectionLabel {
	/** X position in absolute canvas coordinates */
	x: number;
	/** Y position in absolute canvas coordinates */
	y: number;
	/** Font size in pixels */
	fontSize: number;
	/** Rotation in degrees (optional) */
	rotation?: number;
}

/**
 * Section node - a polygon region on the map
 * Created either by flood-fill detection or freehand drawing
 *
 * Supports multi-ring polygons for holes (donut shapes):
 * - rings[0] = outer boundary (counter-clockwise)
 * - rings[1+] = holes (clockwise winding)
 */
export interface SectionNode {
	type: "section";
	id: string;
	/**
	 * Multi-ring polygon vertices.
	 * - rings[0] = outer boundary
	 * - rings[1+] = holes (inner boundaries)
	 */
	rings: SectionVertex[][];
	/** Fill color (undefined for Fill sections - derive from foundation stroke color) */
	fill?: string;
	/** Optional stroke color */
	stroke?: string;
	/** Section classification */
	sectionType: SectionType;
	/** How this section was created */
	source: "detected" | "drawn";
	/** Optional custom name */
	name?: string;
	/** If this section IS a reservable Space (for Space Section Visual types) */
	spaceId?: string;
	/** Space label text for display (e.g., "D-001", "MR-001") - only when spaceId is set */
	spaceLabel?: string;
	/** Space type name for display (e.g., "Meeting Room") - only when spaceId is set */
	spaceTypeName?: string;
	/** Space capacity for display - only when spaceId is set */
	spaceCapacity?: number;
	/** Label position and styling for linked Space Section Visuals */
	label?: SectionLabel;
	/** Auto-placed icon ID based on section type */
	iconId?: string;
	/** Computed area (for display) */
	area?: number;
	/** Computed centroid (for label placement) */
	centroid?: [number, number];
}

// ── Detection ───────────────────────────────────────────────────────────────

export interface DetectedSection {
	id: number;
	area: number;
	centroid: Point;
	boundaryPath: string;
	/** Editable boundary vertices - populated from boundaryPath for editing */
	boundaryVertices?: Point[];
	/** Section classification type */
	sectionType: SectionType;
	/** Optional custom name for the section */
	name?: string;
	/** Linked Space document ID (for Reservable Space, Meeting Space, Facilities) */
	linked_space_id?: string;
	/** Linked Space name (for display) */
	linked_space_name?: string;
}

/**
 * Background section - manually traced fill polygon
 */
export interface BackgroundSection {
	id: string; // UUID
	boundaryVertices: Point[]; // Polygon vertices
	boundaryPath: string; // SVG path data
	fillColor: string; // Solid fill color (default: #E5E7EB)
	name?: string; // Optional custom name
}

// ── Detection Settings ──────────────────────────────────────────────────────

export interface DetectionSettings {
	gridResolution: number;
	minSectionSize: number;
	strokeWidth: number;
}

// ── Alignment ───────────────────────────────────────────────────────────────

/**
 * Alignment direction for vertex/node alignment
 */
export type AlignDirection = "left" | "right" | "top" | "bottom" | "centerH" | "centerV";

// ── Type Guards ─────────────────────────────────────────────────────────────

// ── Constants ───────────────────────────────────────────────────────────────

export { DEFAULT_WALL_COLOR } from "../constants";
