import type {
	MapCommitInput,
	MapCommitIssue,
	MapCommitStep,
	MapCommitSummary,
} from "@app/core-domain";
import { fetchApi } from "./client";
import type { Space, Trace } from "./places";
import type { ObjectTemplate } from "./types";

// Space Visual Objects API (Space object templates)
export const spaceVisualObjectsApi = {
	list: () => fetchApi<SpaceVisualObject[]>("/api/space-visual-objects"),
};

// Icon Templates API (POI icons - restrooms, elevators, etc.)
export const iconTemplatesApi = {
	list: () => fetchApi<IconTemplate[]>("/api/icon-templates"),
};

// Object Templates API (POI objects - furniture, equipment, etc.)
export const objectTemplatesApi = {
	list: () => fetchApi<ObjectTemplate[]>("/api/object-templates"),
};

// ============================================================================
// Layout System API (Layouts, FloorIcons, FloorObjects)
// ============================================================================

/** Position data for resources on a layout */
export interface LayoutPosition {
	x: number;
	y: number;
	rotation?: number;
	scale?: number;
	/** Size in map pixels; absent = the template's size */
	width?: number;
	height?: number;
	/** Mirrored left to right before rotation */
	flip?: boolean;
	/** Manual label drag: world-pixel offset from the desk's center. */
	labelOffset?: { dx: number; dy: number };
	/** Per-layout flag: draw a pill behind the label text for legibility. */
	labelHasBackground?: boolean;
	/** Pill background color (hex, admin preset palette). */
	labelBackgroundColor?: string;
	/** Label font size in world px (icon labels). */
	labelFontSize?: number;
	/** Max label width in world px before word-wrap. */
	labelMaxWidth?: number;
}

/** Layout for a floor - manages positions and visibility of resources */
export interface Layout {
	_id: string;
	name: string;
	floor_id: string;
	is_default: boolean;
	positions: Record<string, LayoutPosition>;
	visibility: Record<string, boolean>;
	created_at?: string;
	updated_at?: string;
}

export const layoutsApi = {
	/** Get the default layout for a floor (creates if doesn't exist) */
	getDefaultForFloor: (floorId: string) =>
		fetchApi<Layout>(`/api/layouts/by-floor/${floorId}/default`),
};

/** Floor icon instance - placed on a floor from an IconTemplate */
export type IconSizeTier = "item" | "room" | "large";

export interface FloorIcon {
	_id: string;
	floor_id: string;
	template_id: string;
	name: string;
	description?: string;
	/** Show the name as an on-canvas label. Absent = renderer default (visible). */
	show_label?: boolean;
	/** Flat tint hex snapshotted at placement. Absent = authored grey. */
	color?: string;
	size_tier?: IconSizeTier;
	created_at?: string;
	updated_at?: string;
}

export const floorIconsApi = {
	/** Get all floor icons for a floor */
	listByFloor: (floorId: string) => fetchApi<FloorIcon[]>(`/api/floor-icons/by-floor/${floorId}`),
};

/** Object finish/theme id (see @app/core-domain object-themes) */
export type FloorObjectTheme = "grey" | "oak" | "walnut" | "cream" | "pewter";

/** Floor object instance - placed on a floor from an ObjectTemplate */
export interface FloorObject {
	_id: string;
	floor_id: string;
	template_id: string;
	name: string;
	description?: string;
	/** Finish snapshotted at placement. Absent = grey (authored base). */
	theme?: FloorObjectTheme;
	/** Space that makes this object bookable */
	linked_space_id?: string;
	created_at?: string;
	updated_at?: string;
}

export const floorObjectsApi = {
	/** Get all floor objects for a floor */
	listByFloor: (floorId: string) =>
		fetchApi<FloorObject[]>(`/api/floor-objects/by-floor/${floorId}`),
};

/** Standalone text label placed directly on a floor. Position lives in Layout.positions. */
export interface FloorLabel {
	_id: string;
	floor_id: string;
	text: string;
	fontSize?: number;
	color?: string;
	hasBackground?: boolean;
	backgroundColor?: string;
	maxWidth?: number;
	created_at?: string;
	updated_at?: string;
}

export const floorLabelsApi = {
	/** Get all floor labels for a floor */
	listByFloor: (floorId: string) => fetchApi<FloorLabel[]>(`/api/floor-labels/by-floor/${floorId}`),
};

// ============================================================================
// Whole-floor map API (the Map Builder's load and save)
// ============================================================================

/** Everything stored for one floor. */
export interface FloorMap {
	floor_id: string;
	/** Null for a floor nothing has been drawn on */
	trace: Trace | null;
	/** Positions of the floor's default layout, keyed by record id */
	positions: Record<string, LayoutPosition>;
	/** Every space of the floor, placed or not */
	spaces: Space[];
	objects: FloorObject[];
	icons: FloorIcon[];
	labels: FloorLabel[];
}

export interface SaveFloorMapResponse {
	floor: FloorMap;
	summary: MapCommitSummary;
}

export interface ImportFloorMapResponse {
	floor: FloorMap;
	/** Ids of what the import created, each list in file order */
	ids: { spaces: string[]; objects: string[]; icons: string[] };
	summary: MapCommitSummary;
}

/** `ApiError.getData()` of a 400 from `mapsApi.importFile`: nothing was written. */
export interface MapImportRefusedError {
	error: string;
	details?: string[];
}

/** `ApiError.getData()` of a 400 from `mapsApi.save`: nothing was written. */
export interface MapSaveRefusedError {
	error: { code: "invalid_map"; message: string; details: MapCommitIssue[] };
}

/** `ApiError.getData()` of a 500 from `mapsApi.save`: the steps before `step` were written. */
export interface MapSaveFailedError {
	error: {
		code: "map_save_failed";
		message: string;
		details: { step: MapCommitStep; completedSteps: MapCommitStep[] };
	};
}

export interface SpaceDeletionImpact {
	spaceId: string;
	spaceLabel: string;
	/** Reservations deleting the space would cancel (today or later) */
	activeReservations: number;
	/** Their organizers, Google-synced reservations left out */
	affectedUserIds: string[];
	hasGoogleSync: boolean;
}

export interface FloorDeletionImpact {
	spaces: SpaceDeletionImpact[];
	/** Ids that are not a stored space of the floor (unsaved ones included) */
	notFound: string[];
	totals: {
		spaces: number;
		activeReservations: number;
		affectedUsers: number;
		googleSyncedSpaces: number;
	};
}

export const mapsApi = {
	/** The floor's trace, positions, spaces, objects, icons and labels */
	get: (floorId: string) => fetchApi<FloorMap>(`/api/maps/${floorId}`),

	/**
	 * Save the whole floor. Records missing from the lists are deleted, ids
	 * the floor does not hold are created (24-character lowercase hex).
	 */
	save: (floorId: string, map: MapCommitInput) =>
		fetchApi<SaveFloorMapResponse>(`/api/maps/${floorId}`, { method: "PUT", body: map }),

	/**
	 * Replace the floor with a map.json. Everything the floor held is deleted,
	 * its floor plan picture too, and future bookings on removed spaces are cancelled.
	 */
	importFile: (floorId: string, map: unknown) =>
		fetchApi<ImportFloorMapResponse>(`/api/maps/${floorId}/import`, { method: "POST", body: map }),

	/** What deleting these stored spaces of the floor would cancel */
	deletionImpact: (floorId: string, spaceIds: string[]) =>
		fetchApi<FloorDeletionImpact>(`/api/maps/${floorId}/deletion-impact`, {
			method: "POST",
			body: { space_ids: spaceIds },
		}),
};

export type SpaceVisualCategory = "Desk" | "Cubicle" | "Parking Space" | "Spot";

/** A bookable piece from the library (desk, cubicle, parking space, spot). */
export interface SpaceVisualObject {
	_id: string;
	/** Library manifest id (`family/variant`) */
	key: string;
	/** Display name of this piece ("Wide Desk") */
	name: string;
	family: string;
	family_name: string;
	variant: string;
	/** Palette group */
	category: SpaceVisualCategory;
	/** Position within the family; lowest is the default */
	order: number;
	svg_data: string;
	/** Drawn size in map pixels */
	width: number;
	height: number;
	/** Seat node position in pixels from the piece centre */
	seat_anchor: { x: number; y: number };
	reservable_option: boolean;
	/** Reference to SpaceType this visual is for */
	space_type_id?: string;
	/** Soft-deprecated by the visual-template sync — hidden from palettes,
	 *  still renders for existing placements. */
	deprecated?: boolean;
	created_at?: string;
	updated_at?: string;
}

// Icon Template (POI icons)
export type IconCategory =
	| "Vertical Transportation"
	| "Restrooms"
	| "Office Equipment"
	| "Kitchen & Food"
	| "Technical & Infrastructure"
	| "Support Services"
	| "Storage"
	| "Health & Wellness"
	| "Safety & Emergency"
	| "Specialty Rooms"
	| "Parking & Transport"
	| "Access & Navigation";

export interface IconTemplate {
	_id: string;
	/** Library manifest id (`icon/name`) */
	key: string;
	name: string;
	category: IconCategory;
	svg_data: string;
	/** Position within the category */
	order?: number;
	/** Drawn size in map pixels */
	width: number;
	height: number;
	/** Soft-deprecated by the visual-template sync — hidden from palettes,
	 *  still renders for existing placements. */
	deprecated?: boolean;
	created_at?: string;
	updated_at?: string;
}

// Object Template (POI objects) — types live in types.ts; re-exported here so existing
// `from "@/lib/api"` imports keep resolving.
export type { ObjectCategory, ObjectTemplate } from "./types";
