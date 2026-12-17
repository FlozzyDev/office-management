import { fetchApi } from "./client";
import type { BookingPolicyFields } from "./types";
import { IMAGE_MAX_SIZE, resizeImage } from "@/lib/image";
import { uploadFile } from "./upload-helpers";

// Places API
export const placesApi = {
	list: () => fetchApi<Place[]>("/api/places"),
	listByType: (type: "Site" | "Building" | "Floor") =>
		fetchApi<Place[]>(`/api/places?type=${type}`),
	getById: (id: string) => fetchApi<Place>(`/api/places/${id}`),
	getChildren: (parentId: string) => fetchApi<Place[]>(`/api/places/${parentId}/children`),
	getHierarchy: (id: string) => fetchApi<Place[]>(`/api/places/${id}/hierarchy`),
	create: (data: CreatePlaceRequest) =>
		fetchApi<Place>("/api/places", { method: "POST", body: data }),
	update: (id: string, data: UpdatePlaceRequest) =>
		fetchApi<Place>(`/api/places/${id}`, { method: "PATCH", body: data }),
	delete: (id: string) => fetchApi<{ success: boolean }>(`/api/places/${id}`, { method: "DELETE" }),
	reposition: (id: string, newPosition: number) =>
		fetchApi<Place>(`/api/places/${id}/reposition`, {
			method: "PATCH",
			body: { newPosition },
		}),
	// Image upload/delete
	uploadImage: async (placeId: string, file: File): Promise<{ url: string }> =>
		uploadFile(
			`/api/places/${placeId}/image`,
			await resizeImage(file, { maxSize: IMAGE_MAX_SIZE.place }),
		),
	deleteImage: (placeId: string) =>
		fetchApi<{ success: boolean }>(`/api/places/${placeId}/image`, {
			method: "DELETE",
		}),
	// Working hours endpoints
	getWorkingHours: (id: string) =>
		fetchApi<EffectiveWorkingHours>(`/api/places/${id}/working-hours`),
	updateWorkingHours: (id: string, config: Partial<WorkingHoursConfig>) =>
		fetchApi<Place>(`/api/places/${id}/working-hours`, {
			method: "PUT",
			body: config,
		}),
};

// Traces API
export const tracesApi = {
	getByPlaceId: (placeId: string) => fetchApi<Trace>(`/api/traces/by-place/${placeId}`),

	/** Upload a floorplan image. Returns the public R2 URL and natural dimensions. */
	uploadFloorplan: async (
		placeId: string,
		file: File,
	): Promise<{ url: string; naturalWidth: number; naturalHeight: number }> =>
		uploadFile(
			`/api/traces/by-place/${placeId}/floorplan`,
			await resizeImage(file, { maxSize: IMAGE_MAX_SIZE.floorplan }),
		),

	/** Delete a floorplan image from R2. */
	deleteFloorplan: (placeId: string) =>
		fetchApi<{ success: boolean }>(`/api/traces/by-place/${placeId}/floorplan`, {
			method: "DELETE",
		}),
};

// Spaces API
export const spacesApi = {
	list: () => fetchApi<Space[]>("/api/spaces"),
	listByPlace: (placeId: string) => fetchApi<Space[]>(`/api/spaces/by-place/${placeId}`),
	/** Per-viewer access verdict for every space on a floor (server-computed) */
	getViewerAccess: (placeId: string, date?: string) =>
		fetchApi<{ access: Record<string, SpaceViewerAccess> }>(
			`/api/spaces/by-place/${placeId}/viewer-access${date ? `?date=${date}` : ""}`,
		),
	getById: (id: string) => fetchApi<Space>(`/api/spaces/${id}`),
	create: (data: CreateSpaceRequest) =>
		fetchApi<Space>("/api/spaces", { method: "POST", body: data }),
	update: (id: string, data: UpdateSpaceRequest) =>
		fetchApi<Space>(`/api/spaces/${id}`, { method: "PATCH", body: data }),
	getDeletionImpact: (id: string) =>
		fetchApi<{
			spaceLabel: string;
			activeReservations: number;
			hasGoogleSync: boolean;
		}>(`/api/spaces/${id}/deletion-impact`),

	/** Upload a space image. Returns the public R2 URL. */
	uploadImage: async (spaceId: string, file: File): Promise<{ url: string }> =>
		uploadFile(
			`/api/spaces/${spaceId}/image`,
			await resizeImage(file, { maxSize: IMAGE_MAX_SIZE.space }),
		),

	/** Delete a space image. */
	deleteImage: (spaceId: string) =>
		fetchApi<{ success: boolean }>(`/api/spaces/${spaceId}/image`, {
			method: "DELETE",
		}),
};

// Space Types API — READ-ONLY. Space types are fixed platform constants
// (the five seeded types); custom types were deliberately removed.
export const spaceTypesApi = {
	list: () => fetchApi<SpaceType[]>("/api/space-types"),
};

// Amenities API
export const amenitiesApi = {
	list: () => fetchApi<Amenity[]>("/api/amenities"),
	getById: (id: string) => fetchApi<Amenity>(`/api/amenities/${id}`),
	create: (data: CreateAmenityRequest) =>
		fetchApi<Amenity>("/api/amenities", { method: "POST", body: data }),
	update: (id: string, data: UpdateAmenityRequest) =>
		fetchApi<Amenity>(`/api/amenities/${id}`, { method: "PATCH", body: data }),
	delete: (id: string) =>
		fetchApi<{ success: boolean }>(`/api/amenities/${id}`, {
			method: "DELETE",
		}),
};

/** Per-viewer access verdict for one space (server-computed). */
export interface SpaceViewerAccess {
	allowed: boolean;
	reason?: string;
	/** Human label of the restriction, e.g. "Assigned to Sales" */
	label?: string;
}

// Space Groups API
export const spaceGroupsApi = {
	listByPlace: (placeId: string) => fetchApi<SpaceGroup[]>(`/api/space-groups?place_id=${placeId}`),
	create: (data: CreateSpaceGroupRequest) =>
		fetchApi<SpaceGroup>("/api/space-groups", { method: "POST", body: data }),
	update: (id: string, data: UpdateSpaceGroupRequest) =>
		fetchApi<SpaceGroup>(`/api/space-groups/${id}`, {
			method: "PATCH",
			body: data,
		}),
	delete: (id: string) =>
		fetchApi<{ success: boolean }>(`/api/space-groups/${id}`, {
			method: "DELETE",
		}),
	/** Add spaces to a group (bi-directional; removes them from any previous group) */
	addMembers: (id: string, spaceIds: string[]) =>
		fetchApi<SpaceGroup>(`/api/space-groups/${id}/members`, {
			method: "POST",
			body: { spaceIds },
		}),
};

// Working hours types
export interface DaySchedule {
	isOpen: boolean;
	start?: string; // HH:mm format
	end?: string; // HH:mm format
}

export interface WeeklySchedule {
	sunday: DaySchedule;
	monday: DaySchedule;
	tuesday: DaySchedule;
	wednesday: DaySchedule;
	thursday: DaySchedule;
	friday: DaySchedule;
	saturday: DaySchedule;
}

export type ExceptionType = "closed" | "modified";

export interface DateException {
	date: string; // YYYY-MM-DD format
	type: ExceptionType;
	description: string;
	start?: string; // HH:mm format (for modified)
	end?: string; // HH:mm format (for modified)
}

export interface WorkingHoursConfig {
	timezone: string; // IANA timezone
	inherits: boolean; // true = use parent's config
	schedule?: WeeklySchedule;
	exceptions?: DateException[];
}

export interface EffectiveWorkingHours {
	config: WorkingHoursConfig;
	inheritedFrom: { _id: string; name: string; type: string } | null;
}

// Place types (updated for new schema)
export interface Place {
	_id: string;
	name: string;
	type: "Site" | "Building" | "Floor";
	parent_id?: string | null;
	orderKey?: string;
	place_settings_id?: string;
	display_picture?: string | null;
	is_hidden: boolean;
	is_available: boolean;
	/** Per-space-type booking policies (Buildings; maps SpaceType ID to policy) */
	space_type_policies?: Record<string, Partial<BookingPolicyFields>>;
	/** Working hours configuration with inheritance support */
	working_hours_config?: WorkingHoursConfig;
	created_at?: string;
	updated_at?: string;
}

export interface CreatePlaceRequest {
	name: string;
	type: Place["type"];
	parent_id?: string | null;
	place_settings_id?: string;
	is_hidden?: boolean;
	is_available?: boolean;
	space_type_policies?: Record<string, Partial<BookingPolicyFields>>;
	working_hours_config?: WorkingHoursConfig;
}

export interface UpdatePlaceRequest {
	name?: string;
	place_settings_id?: string;
	is_hidden?: boolean;
	is_available?: boolean;
	space_type_policies?: Record<string, Partial<BookingPolicyFields>>;
	working_hours_config?: WorkingHoursConfig;
}

// Trace types
export type TraceSectionType = "space-area" | "wall-filler";

export interface TraceSection {
	section_id: string;
	type: TraceSectionType;
	polygon_coordinates: [number, number][];
	rings?: [number, number][][];
	boundary_path?: string;
	linked_space_id?: string;
	name?: string;
	/** Label position and styling for Space Section Visuals */
	label?: {
		x: number;
		y: number;
		fontSize: number;
		sizeOverride?: boolean;
		rotation?: number;
		positionOverride?: boolean;
		hasBackground?: boolean;
		backgroundColor?: string;
	};
	/** Text description for the section */
	description?: string;
	/** URL of the section image stored in R2 */
	image_url?: string;
	/** Denormalized space type name for label display */
	space_type_name?: string;
	/** Denormalized space capacity for label display */
	space_capacity?: number;
	created_at?: string;
}

export interface TraceDoor {
	door_id: string;
	/** Absolute X position on the map */
	x: number;
	/** Absolute Y position on the map */
	y: number;
	/** Wall type the door is anchored to. Drives door rendered thickness. */
	wall_type?: "exterior" | "interior";
	/** Drawn length along the wall in pixels */
	length?: number;
	/** Two leaves instead of one */
	double?: boolean;
	/** An opening is a gap in the wall with no leaf */
	kind?: "door" | "opening";
	/** When this door was created */
	created_at?: string;
}

export interface TraceWallThickness {
	exterior: number;
	interior: number;
}

export interface TraceStair {
	stair_id: string;
	kind: "switchback" | "straight" | "curved" | "spiral";
	up: "n" | "e" | "s" | "w" | "cw" | "ccw";
	x?: number;
	y?: number;
	width?: number;
	height?: number;
	start?: "left" | "right";
	centre?: [number, number];
	r?: [number, number];
	angles?: [number, number];
}

export interface TraceRect {
	id: string;
	kind: "counter" | "cabinet" | "panel";
	x: number;
	y: number;
	width: number;
	height: number;
	rotation?: number;
}

export interface TraceWindow {
	window_id: string;
	/** Anchor endpoint X */
	x1: number;
	/** Anchor endpoint Y */
	y1: number;
	/** Far endpoint X */
	x2: number;
	/** Far endpoint Y */
	y2: number;
	/** Wall type the window is anchored to. Drives window thickness. */
	wall_type?: "exterior" | "interior";
	/** When this window was created */
	created_at?: string;
}

export interface TraceBounds {
	x: number;
	y: number;
	width: number;
	height: number;
}

export interface TraceFoundation {
	vertices: Array<{
		id: string;
		x: number;
		y: number;
		cornerRadius?: number;
	}>;
	edges: Array<{
		id: string;
		from: string;
		to: string;
		type?: "exterior" | "interior";
	}>;
	strokeColor: string;
}

export interface Trace {
	_id: string;
	place_id: string;
	background_image_url?: string;
	background_image_transform?: { x: number; y: number; scale: number };
	background_image_natural_width?: number;
	background_image_natural_height?: number;
	/** Whether the background image is visible to non-admin viewers */
	background_image_visible?: boolean;
	/** Wall graph (vertices + edges + stroke properties) */
	foundation?: TraceFoundation;
	/** Wall thickness for this floor; absent = the platform defaults */
	wall_thickness?: TraceWallThickness;
	/** Pre-computed floor polygon from exterior boundary */
	floor_polygon?: [number, number][];
	defaultLabelFontSize?: number;
	sections: TraceSection[];
	doors?: TraceDoor[];
	door_color?: string;
	windows?: TraceWindow[];
	stairs?: TraceStair[];
	rects?: TraceRect[];
	/** Authoritative map bounds (from bounding box in admin mode) */
	bounds?: TraceBounds;
	/** Floor material key ("<pattern>.<variant>", resolved against the maps
	 * feature's vector FLOOR_PATTERNS catalog). Null = solid fill. */
	floor_texture_key?: string | null;
	/** Whether the floor fill is drawn; absent = visible */
	floor_visible?: boolean;
	/**
	 * Master map orientation in degrees. Constrained to 90° increments.
	 * Persisted on the trace so viewer-mode users see the saved rotation
	 * immediately on load.
	 */
	orientation?: 0 | 90 | 180 | 270;
	created_at?: string;
	updated_at?: string;
}

// Space types

export interface ScheduledRelease {
	start_date: string;
	end_date?: string;
}

export interface SpaceOwner {
	user_id: string;
	restriction_disabled: boolean;
	scheduled_releases: ScheduledRelease[];
}

export interface Assignment {
	assignment_id: string;
	label?: string;
	start_date?: string;
	end_date?: string;
	user_ids: string[];
	user_group_ids: string[];
	/** Department covers its sub-departments' members (ancestor matching) */
	user_department_ids: string[];
}

export interface AssignmentOverride {
	label?: string;
	start_date: string;
	end_date?: string;
	assignments: Assignment[];
}

/** Google Calendar sync configuration for a space */
export interface GoogleCalendarSync {
	enabled: boolean;
	resourceId: string;
	calendarId: string;
	watchChannelId?: string;
	watchResourceId?: string;
	watchExpiration?: string;
	lastSyncAt?: string;
	lastSyncToken?: string;
	lastSyncError?: string;
}

export interface Space {
	_id: string;
	place_id: string;
	space_type_id: string;
	/** Fractional index key for ordering within floor+type (auto-assigned) */
	orderKey: string;
	/** User-editable display name (e.g., "John's Desk", "Board Room") - optional */
	name?: string;
	/** Informational description shown to viewers (AOIs). Plain text only —
	 *  always rendered escaped, never as HTML. */
	description?: string;
	/** User-editable display label (e.g., "D-001", "Meeting Room A") */
	label: string;
	/** Multi-line label text. If present, takes precedence over label (for Meeting Rooms) */
	label_lines?: string[];
	/** Reference to SpaceGroup (space can belong to one group) */
	groupId: string | null;
	/** When true, only assignees can reserve; false = associative only */
	restrict_to_assignments?: boolean;
	capacity?: number | null;
	/** How many bookings this resource takes for the same time (default 1) */
	slots?: number;
	amenity_ids: string[];
	is_reservable: boolean;
	/** Space owner (exclusive booking rights) */
	space_owner?: SpaceOwner;
	/** User/group assignments (date-range-first) */
	assignments: Assignment[];
	/** Temporary override that supersedes all base assignments */
	assignment_override?: AssignmentOverride;
	is_active: boolean;
	/** Library piece (SpaceVisualObject id) the space is drawn with. Where
	 *  it sits is the floor layout's position for this space's id. */
	template_id?: string | null;
	/** Per-space custom booking policy (full snapshot).
	 *  Present = custom; absent = follows the building policy. */
	booking_policy?: BookingPolicyFields;
	/** URL of the space image stored in R2 */
	image_url?: string;
	/** Google Calendar two-way sync configuration (meeting rooms only) */
	google_calendar_sync?: GoogleCalendarSync;
	created_at?: string;
	updated_at?: string;
}

export interface CreateSpaceRequest {
	place_id: string;
	space_type_id: string;
	name?: string;
	description?: string;
	label?: string;
	label_lines?: string[];
	groupId?: string | null;
	capacity?: number | null;
	amenity_ids?: string[];
	is_reservable?: boolean;
	space_owner?: SpaceOwner;
	is_active?: boolean;
	slots?: number;
	template_id?: string;
}

export interface UpdateSpaceRequest {
	space_type_id?: string;
	name?: string;
	description?: string;
	label?: string;
	label_lines?: string[];
	orderKey?: string; // For direct reordering via PATCH
	groupId?: string | null;
	capacity?: number | null;
	amenity_ids?: string[];
	is_reservable?: boolean;
	space_owner?: SpaceOwner;
	assignments?: Assignment[];
	assignment_override?: AssignmentOverride;
	restrict_to_assignments?: boolean;
	is_active?: boolean;
	slots?: number;
	template_id?: string | null;
	/** Per-space custom booking policy. null clears (→ follow building). */
	booking_policy?: BookingPolicyFields | null;
}

// Space Type
export type SpaceTypeCategory = "workspace" | "spot" | "room" | "office" | "parking" | "aoi";

export interface SpaceType {
	_id: string;
	name: string;
	/** 1-3 uppercase alphanumeric characters used in label (e.g., "D", "MR", "B") */
	prefix: string;
	/** Machine-readable category — stable identity for tabs/colors/gates */
	category: SpaceTypeCategory;
	description?: string;
	is_single_capacity: boolean;
	is_reservable_default: boolean;
	/** Booking policy configuration for this space type */
	booking_policy?: Partial<BookingPolicyFields>;
	created_at?: string;
	updated_at?: string;
}

// Amenity
export interface Amenity {
	_id: string;
	name: string;
	description?: string;
	created_at?: string;
	updated_at?: string;
}

export interface CreateAmenityRequest {
	name: string;
	description?: string;
}

export interface UpdateAmenityRequest {
	name?: string;
	description?: string;
}

// Space Group
export interface SpaceGroup {
	_id: string;
	place_id: string;
	name: string;
	description?: string;
	color?: string;
	memberIds?: string[];
	assignments?: Assignment[];
	/** When true, only assignees can reserve member spaces */
	restrict_to_assignments?: boolean;
	created_at?: string;
	updated_at?: string;
}

export interface CreateSpaceGroupRequest {
	place_id: string;
	name: string;
	description?: string;
	color?: string;
	memberIds?: string[];
	assignments?: Assignment[];
	restrict_to_assignments?: boolean;
}

export interface UpdateSpaceGroupRequest {
	name?: string;
	description?: string;
	color?: string;
	memberIds?: string[];
	assignments?: Assignment[];
	restrict_to_assignments?: boolean;
}
