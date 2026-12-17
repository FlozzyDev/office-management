/**
 * Types for maps feature
 * Updated for Trace/Space-based schema
 */

import type {
	FloorIcon,
	FloorLabel,
	FloorObject,
	IconTemplate,
	ObjectTemplate,
	Space,
	SpaceTypeCategory,
	SpaceVisualObject,
	Trace,
	TraceSection,
} from "@/lib/api";
import type { SectionType } from "@app/map-core";
import { type LayoutPositionData, iconLabelFontSize } from "@app/map-core";

export type {
	Trace,
	TraceSection,
	Space,
	IconTemplate,
	ObjectTemplate,
	SpaceVisualObject,
	FloorIcon,
	FloorObject,
	FloorLabel,
};

export type { SectionType };

/**
 * Global map orientation for viewing
 * Allows users to view the map from different cardinal directions
 * - 0: North up (default)
 * - 90: East up
 * - 180: South up
 * - 270: West up
 */
export type MapOrientation = 0 | 90 | 180 | 270;

/** View mode for the map viewer */
export type MapViewMode = "live" | "schedule";

/**
 * Default visibility for icon name labels when the icon has no explicit
 * `show_label` value. Single flip point for the product default.
 */
export const ICON_LABEL_DEFAULT_VISIBLE = true;

/**
 * Object families (ObjectTemplate.type) that render ON TOP of sibling
 * objects — e.g. a Sink placed on a counter. Drives container zIndex in
 * the objects renderer (the objects layer has sortableChildren enabled in
 * pixi/setup.ts, which also raises hit priority) and the overlay-first
 * pass in the double-click AABB walk (useCanvasInteraction).
 */
export const OVERLAY_OBJECT_TYPES: ReadonlySet<string> = new Set(["sink"]);

/** Whether a template belongs to an overlay family (see OVERLAY_OBJECT_TYPES). */
export function isOverlayObjectTemplate(template: { type?: string } | undefined): boolean {
	return !!template?.type && OVERLAY_OBJECT_TYPES.has(template.type);
}

/**
 * Parsed icon instance for maps viewer
 */
export interface IconInstance {
	id: string;
	templateId: string;
	name: string;
	x: number;
	y: number;
	description?: string;
	width?: number;
	height?: number;
	/** World-px offset of the name label from the icon center (per-layout) */
	labelOffset?: { dx: number; dy: number };
	/** Whether the name label renders on canvas (see ICON_LABEL_DEFAULT_VISIBLE) */
	showLabel?: boolean;
	/** Flat glyph tint (hex) from FloorIcon.color; absent = authored grey */
	color?: string;
	/** Draw a pill behind the name label (per-layout) */
	labelHasBackground?: boolean;
	/** Pill background color (hex, admin preset palette; per-layout) */
	labelBackgroundColor?: string;
	/** Label font size in world px (per-layout; renderer default when absent) */
	labelFontSize?: number;
	/** Max label width in world px before word-wrap (per-layout) */
	labelMaxWidth?: number;
}

/**
 * Parsed object instance for maps viewer
 */
export interface ObjectInstance {
	id: string;
	templateId: string;
	name: string;
	x: number;
	y: number;
	rotation: number;
	width?: number;
	height?: number;
	/** Mirrored left to right before rotation */
	flip?: boolean;
	description?: string;
	/** Finish/theme id from FloorObject.theme; absent = grey base */
	theme?: import("@/lib/api").FloorObjectTheme;
	/** The space that makes the object bookable */
	linkedSpaceId?: string;
}

/**
 * Parsed standalone text-label instance for maps viewer.
 * Freeform placement — position comes straight from Layout.positions.
 */
export interface LabelInstance {
	id: string;
	x: number;
	y: number;
	text: string;
	/** Logical font size in px. Renderer applies a default when absent. */
	fontSize?: number;
	/** Hex color string. Renderer applies a default when absent. */
	color?: string;
	/** Draw a soft pill behind the text (legibility over busy floors). */
	hasBackground?: boolean;
	/** Pill background color (hex, admin preset palette). */
	backgroundColor?: string;
	/** Max width in world px before word-wrap. */
	maxWidth?: number;
	/** Reserved for future rotation support (no UI yet). */
	rotation?: number;
}

/**
 * Place interface (simplified for map viewing)
 */
export interface Place {
	_id: string;
	name: string;
	type: "Site" | "Building" | "Floor";
	parent_id?: string | null;
}

/**
 * Section with linked Space details (for display).
 * `space_type_category` is derived from the live SpaceType at read time —
 * it drives colors; `space_type_name` (on TraceSection) is display-only.
 */
export interface SectionWithSpace extends TraceSection {
	space?: Space;
	space_type_category?: SpaceTypeCategory;
	/** Size of the icon the label hangs under; set on the way to the canvas, never stored. */
	labelUnderIconSize?: number;
}

/**
 * Place hierarchy item for breadcrumb
 */
export interface PlaceHierarchyItem {
	_id: string;
	name: string;
	type: string;
}

export type PlaceHierarchy = PlaceHierarchyItem[];

/**
 * Section + availability palette. Both live in `@app/map-core`; re-exported here because every maps
 * call site imports them from this module.
 */
export {
	SECTION_TYPE_COLORS,
	getSectionTypeColors,
	AVAILABILITY_COLORS,
} from "@app/map-core";

/**
 * Space availability status for map display
 *
 * - available: sage green — space is free and the user can book it
 * - booked: warm amber — reservable but currently reserved
 * - unavailable: terracotta — user doesn't have access to book this space
 * - not_reservable: warm gray — space is not reservable
 */
export type { SpaceAvailabilityStatus } from "@app/map-core";
/**
 * Forward-looking schedule info for a Space on the active date. Surfaces what
 * the polygon fill color can't: "booked all day" for canvas badges, plus
 * current/next reservation pointers for the hover tooltip's "available in X
 * min / free at HH:mm / booked all day" line.
 */
export interface SpaceScheduleInfo {
	/** True when the working-day window is covered end-to-end by reservations. */
	bookedAllDay: boolean;
	/** Reservation active at the active check-time (live=now, schedule=picked). */
	currentReservation: import("@/lib/api").Reservation | null;
	/** Start of the next reservation after the check-time, for "available in X min". */
	nextReservationStart: Date | null;
	/** The next reservation object after the check-time (the one that nextReservationStart belongs to). */
	nextReservation: import("@/lib/api").Reservation | null;
	/** When the current reservation ends, for "free at HH:mm". */
	freeAt: Date | null;
}

/**
 * Space-visual parsing + its data types live in `@app/map-core` —
 * including `parseSpacesWithPosition`. Re-exported
 * here because every maps call site imports them from this module.
 */
export type { SpaceVisualInstance, LayoutPositionData } from "@app/map-core";
export { parseSpacesWithPosition } from "@app/map-core";

/**
 * Parse FloorIcons with layout positions into IconInstance[].
 * Only icons with positions in the layout are rendered.
 */
export function parseFloorIconsWithLayout(
	floorIcons: FloorIcon[],
	layoutPositions?: Record<string, LayoutPositionData>,
): IconInstance[] {
	const result: IconInstance[] = [];
	for (const icon of floorIcons) {
		const layoutPos = layoutPositions?.[icon._id];
		// Only render icons that have a position in the layout
		if (layoutPos) {
			const pos = layoutPos;

			result.push({
				id: icon._id,
				templateId: icon.template_id,
				name: icon.name,
				x: pos.x,
				y: pos.y,
				description: icon.description,
				width: layoutPos.width,
				height: layoutPos.height,
				labelOffset: layoutPos.labelOffset,
				showLabel: icon.show_label ?? ICON_LABEL_DEFAULT_VISIBLE,
				color: icon.color,
				labelHasBackground: layoutPos.labelHasBackground,
				labelBackgroundColor: layoutPos.labelBackgroundColor,
				// With no size of its own the name follows the icon's size.
				labelFontSize:
					layoutPos.labelFontSize ??
					(layoutPos.height ? iconLabelFontSize(layoutPos.height) : undefined),
				labelMaxWidth: layoutPos.labelMaxWidth,
			});
		}
	}
	return result;
}

/**
 * Parse FloorObjects with layout positions into ObjectInstance[].
 * Only objects with positions in the layout are rendered.
 */
export function parseFloorObjectsWithLayout(
	floorObjects: FloorObject[],
	layoutPositions?: Record<string, LayoutPositionData>,
): ObjectInstance[] {
	const result: ObjectInstance[] = [];
	for (const obj of floorObjects) {
		const layoutPos = layoutPositions?.[obj._id];
		// Only render objects that have a position in the layout
		if (layoutPos) {
			const pos = layoutPos;
			result.push({
				id: obj._id,
				templateId: obj.template_id,
				name: obj.name,
				x: pos.x,
				y: pos.y,
				rotation: layoutPos.rotation ?? 0,
				width: layoutPos.width,
				height: layoutPos.height,
				flip: layoutPos.flip,
				description: obj.description,
				theme: obj.theme,
				linkedSpaceId: obj.linked_space_id,
			});
		}
	}
	return result;
}

/**
 * Parse FloorLabels with layout positions into LabelInstance[].
 * Only labels with a position in the layout are rendered. Labels are
 * freeform, so position is the raw x/y from Layout.positions.
 */
export function parseFloorLabelsWithLayout(
	floorLabels: FloorLabel[],
	layoutPositions?: Record<string, LayoutPositionData>,
): LabelInstance[] {
	const result: LabelInstance[] = [];
	for (const label of floorLabels) {
		const layoutPos = layoutPositions?.[label._id];
		if (layoutPos) {
			const pos = layoutPos;
			result.push({
				id: label._id,
				x: pos.x,
				y: pos.y,
				text: label.text,
				fontSize: label.fontSize,
				color: label.color,
				hasBackground: label.hasBackground,
				backgroundColor: label.backgroundColor,
				maxWidth: label.maxWidth,
				rotation: layoutPos.rotation,
			});
		}
	}
	return result;
}

/**
 * Door instance for map viewer rendering
 */
export type { DoorInstance, WindowInstance } from "@app/map-core";

/**
 * Data about the source entity for Alt+drag duplication
 * Contains properties that should be copied to the new entity
 */
export interface DuplicateEntityData {
	templateId: string;
	width?: number;
	height?: number;
	flip?: boolean;
	rotation?: number;
	/** Manual label drag: world-pixel offset from the desk's center. */
	labelOffset?: { dx: number; dy: number };
	/** Icon tint — duplicated icons keep their source's color. */
	color?: string;
	/** Object finish — duplicated objects keep their source's theme. */
	theme?: import("@/lib/api").FloorObjectTheme;
}
