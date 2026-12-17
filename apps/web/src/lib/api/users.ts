import { fetchApi } from "./client";
import { buildQueryParams } from "./query-params";
import type {
	DailyStatusSource,
	DailyStatusType,
	NotificationChannel,
	NotificationEventType,
	Permission,
	ReminderMinutes,
	StatusDefaults,
} from "./types";
import { IMAGE_MAX_SIZE, resizeImage } from "@/lib/image";
import { uploadFile } from "./upload-helpers";

const resizeAvatar = (file: File) => resizeImage(file, { maxSize: IMAGE_MAX_SIZE.avatar });

// Users API
export interface UsersListResponse {
	users: User[];
	total: number;
}

/** Paginated response for users list */
export interface UsersPaginatedResponse {
	users: User[];
	total: number;
	nextCursor: string | null;
	prevCursor: string | null;
}

/** Pagination params for list queries */
export interface UsersPaginationParams {
	search?: string;
	roleId?: string;
	departmentId?: string;
	groupId?: string;
	siteId?: string;
	status?: "active" | "suspended";
	sort?: string;
	order?: "asc" | "desc";
	limit?: number;
	cursor?: string;
}

export const usersApi = {
	list: async (): Promise<User[]> => {
		const response = await fetchApi<UsersListResponse>("/api/users");
		return response.users;
	},

	/**
	 * List users with pagination support
	 */
	listPaginated: async (params: UsersPaginationParams = {}): Promise<UsersPaginatedResponse> => {
		const qs = buildQueryParams({
			paginated: true,
			search: params.search,
			roleId: params.roleId,
			departmentId: params.departmentId,
			groupId: params.groupId,
			siteId: params.siteId,
			status: params.status,
			sort: params.sort,
			order: params.order,
			limit: params.limit,
			cursor: params.cursor,
		});
		return fetchApi<UsersPaginatedResponse>(`/api/users${qs}`);
	},

	search: async (query: string): Promise<User[]> => {
		const response = await fetchApi<UsersListResponse>(
			`/api/users?search=${encodeURIComponent(query)}`,
		);
		return response.users;
	},
	getById: (id: string) => fetchApi<User>(`/api/users/${id}`),
	getByIds: async (ids: string[]): Promise<User[]> => {
		if (ids.length === 0) return [];
		return fetchApi<User[]>("/api/users/batch", {
			method: "POST",
			body: { ids },
		});
	},
	create: (data: CreateUserRequest) => fetchApi<User>("/api/users", { method: "POST", body: data }),
	update: (id: string, data: UpdateUserRequest) =>
		fetchApi<User>(`/api/users/${id}`, { method: "PATCH", body: data }),
	delete: (id: string) => fetchApi<{ success: boolean }>(`/api/users/${id}`, { method: "DELETE" }),

	/** Upload avatar via multipart form data (server-side processing) */
	uploadAvatar: async (
		userId: string,
		file: File,
	): Promise<{ success: boolean; avatar: { type: string; url?: string } }> =>
		uploadFile(`/api/users/${userId}/avatar`, await resizeAvatar(file), {
			fallbackError: "Failed to upload avatar",
		}),

	/** Delete user's avatar (reset to generated) */
	deleteAvatar: (userId: string) =>
		fetchApi<{ success: boolean }>(`/api/users/${userId}/avatar`, {
			method: "DELETE",
		}),

	/** Set user's avatar to a built-in preset */
	setAvatarPreset: (userId: string, presetId: string) =>
		fetchApi<{
			success: boolean;
			avatar: { type: "preset"; presetId: string; url: string };
		}>(`/api/users/${userId}/avatar/preset`, {
			method: "POST",
			body: { presetId },
		}),

	// ========== Bulk Operations ==========
};

// User Favorites API
export interface UserFavorites {
	placeId?: string;
	spaceId?: string;
}

export const userFavoritesApi = {
	/** Get current user's favorites */
	get: () => fetchApi<UserFavorites>("/api/users/me/favorites"),

	/** Update current user's favorites */
	update: (favorites: UserFavorites) =>
		fetchApi<UserFavorites>("/api/users/me/favorites", {
			method: "PUT",
			body: favorites,
		}),
};

// Who's In API (team presence + following)
export type WhosInScope = "everyone" | "following" | "my_groups";

export interface WhosInStatus {
	date: string;
	status: DailyStatusType;
	source: DailyStatusSource;
}

export interface WhosInUser {
	userId: string;
	name: string;
	email: string;
	avatar?: UserAvatar;
	siteId?: string;
	siteName?: string;
	buildingId?: string;
	buildingName?: string;
	isFollowed: boolean;
	isSelf: boolean;
	statuses: WhosInStatus[];
}

export interface WhosInResponse {
	days: string[];
	users: WhosInUser[];
	summary: { inOfficeToday: number } | null;
	nextCursor: string | null;
	total: number;
}

export interface WhosInParams {
	start: string;
	end: string;
	scope?: WhosInScope;
	groupId?: string;
	siteId?: string;
	search?: string;
	limit?: number;
	cursor?: string;
}

export const whosInApi = {
	/** Resolved daily statuses for a roster of users over a date range */
	get: (params: WhosInParams) => {
		const qs = buildQueryParams({
			start: params.start,
			end: params.end,
			scope: params.scope,
			groupId: params.groupId,
			siteId: params.siteId,
			search: params.search,
			limit: params.limit,
			cursor: params.cursor,
		});
		return fetchApi<WhosInResponse>(`/api/users/whos-in${qs}`);
	},
};

export const followingApi = {
	/** Get current user's followed user ids */
	get: () => fetchApi<{ followedUserIds: string[] }>("/api/users/me/following"),

	/** Follow a user (idempotent) */
	follow: (userId: string) =>
		fetchApi<{ followedUserIds: string[] }>(`/api/users/me/following/${userId}`, {
			method: "PUT",
		}),

	/** Unfollow a user (idempotent) */
	unfollow: (userId: string) =>
		fetchApi<{ followedUserIds: string[] }>(`/api/users/me/following/${userId}`, {
			method: "DELETE",
		}),
};

export interface UpdateProfileRequest {
	name?: string;
	firstName?: string;
	lastName?: string;
	weekStartDay?: "sunday" | "monday";
	assignedSiteId?: string | null;
	assignedBuildingId?: string | null;
}

export interface UserEventPreference {
	eventType: NotificationEventType;
	enabled: boolean;
	channels?: NotificationChannel[];
}

export interface UserNotificationPreferences {
	eventPreferences: UserEventPreference[];
	reminderMinutes?: ReminderMinutes;
	timezone?: string;
	globalOptOut: boolean;
	updatedAt?: Date;
}

export interface UpdateNotificationPreferencesRequest {
	eventPreferences?: Array<{
		eventType: string;
		enabled: boolean;
		channels?: string[];
	}>;
	reminderMinutes?: ReminderMinutes;
	timezone?: string;
	globalOptOut?: boolean;
}

export const profileApi = {
	update: (data: UpdateProfileRequest) =>
		fetchApi<{ success: boolean }>("/api/me", { method: "PATCH", body: data }),

	/** Get notification preferences */
	getNotificationPreferences: () =>
		fetchApi<{ preferences: UserNotificationPreferences }>("/api/me/notification-preferences"),

	/** Update notification preferences */
	updateNotificationPreferences: (data: UpdateNotificationPreferencesRequest) =>
		fetchApi<{ success: boolean; preferences: UserNotificationPreferences }>(
			"/api/me/notification-preferences",
			{
				method: "PUT",
				body: data,
			},
		),

	/** Update a single event preference */
	updateEventPreference: (eventType: string, data: { enabled?: boolean; channels?: string[] }) =>
		fetchApi<{ success: boolean; eventPreference: UserEventPreference }>(
			`/api/me/notification-preferences/events/${encodeURIComponent(eventType)}`,
			{
				method: "PATCH",
				body: data,
			},
		),

	/** Toggle global opt-out */
	toggleGlobalOptOut: (optOut: boolean) =>
		fetchApi<{ success: boolean; globalOptOut: boolean }>(
			"/api/me/notification-preferences/opt-out",
			{
				method: "PATCH",
				body: { optOut },
			},
		),

	// ========== Self-Service Avatar ==========

	/**
	 * Upload own avatar via multipart form data.
	 * 429 `{ code: "AVATAR_UPLOAD_LIMIT" }` after 3 uploads in 7 days — the
	 * server's `error` copy is user-facing, show it as-is.
	 */
	uploadAvatar: async (
		file: File,
	): Promise<{ success: boolean; avatar: { type: string; url?: string } }> =>
		uploadFile("/api/me/avatar", await resizeAvatar(file), {
			fallbackError: "Failed to upload avatar",
		}),

	/** Delete own avatar (reset to generated) */
	deleteAvatar: () =>
		fetchApi<{ success: boolean }>("/api/me/avatar", {
			method: "DELETE",
		}),

	/** Set own avatar to a built-in preset */
	setAvatarPreset: (presetId: string) =>
		fetchApi<{
			success: boolean;
			avatar: { type: "preset"; presetId: string; url: string };
		}>("/api/me/avatar/preset", {
			method: "POST",
			body: { presetId },
		}),
};

// ========== Avatar presets (the built-in library) ==========

export interface AvatarPreset {
	/** Stable identifier sent to the preset endpoints and stored on the user record. */
	id: string;
	/** Human-readable description — alt text / tooltip. */
	label: string;
	/** Absolute R2 URL (the same origin uploaded avatars come from). */
	url: string;
}

/**
 * The 20 built-in avatars, served by the API so web and mobile render one
 * library. The server owns the allowlist; never hard-code preset ids here.
 */
export const avatarPresetsApi = {
	list: () => fetchApi<{ presets: AvatarPreset[] }>("/api/avatar-presets").then((r) => r.presets),
};

// Roles API
export interface Role {
	_id: string;
	name: string;
	description?: string;
	permissions: Permission[];
	isSystem: boolean;
	isDefault: boolean;
	/** Whether this role is the Owner role (only one per org) */
	isOwner?: boolean;
	createdAt?: string;
	updatedAt?: string;
}

export interface CreateRoleRequest {
	name: string;
	description?: string;
	permissions: Permission[];
	isDefault?: boolean;
}

export interface UpdateRoleRequest {
	name?: string;
	description?: string;
	permissions?: Permission[];
	isDefault?: boolean;
}

export interface RolesListResponse {
	roles: Role[];
	total: number;
}

export const rolesApi = {
	list: async (): Promise<Role[]> => {
		return fetchApi<Role[]>("/api/roles");
	},
	getById: (id: string) => fetchApi<Role>(`/api/roles/${id}`),
	create: (data: CreateRoleRequest) => fetchApi<Role>("/api/roles", { method: "POST", body: data }),
	update: (id: string, data: UpdateRoleRequest) =>
		fetchApi<Role>(`/api/roles/${id}`, { method: "PATCH", body: data }),
	delete: (id: string) => fetchApi<{ success: boolean }>(`/api/roles/${id}`, { method: "DELETE" }),
};

// User Groups API
// Membership lives on User.groupIds (single source of truth); groups carry
// a server-computed memberCount instead of a member list.
export interface UserGroup {
	_id: string;
	name: string;
	description?: string;
	color?: string;
	email?: string;
	memberCount: number;
	source?: "manual" | "google-group" | "entra-group" | "okta-group";
	createdAt?: string;
	updatedAt?: string;
}

export interface CreateUserGroupRequest {
	name: string;
	description?: string;
	color?: string;
}

export interface UpdateUserGroupRequest {
	name?: string;
	description?: string;
	color?: string;
}

export interface UserGroupsListResponse {
	groups: UserGroup[];
	total: number;
}

export const userGroupsApi = {
	list: async (): Promise<UserGroup[]> => {
		return fetchApi<UserGroup[]>("/api/user-groups");
	},
	getById: (id: string) => fetchApi<UserGroup>(`/api/user-groups/${id}`),
	create: (data: CreateUserGroupRequest) =>
		fetchApi<UserGroup>("/api/user-groups", { method: "POST", body: data }),
	update: (id: string, data: UpdateUserGroupRequest) =>
		fetchApi<UserGroup>(`/api/user-groups/${id}`, {
			method: "PATCH",
			body: data,
		}),
	delete: (id: string) =>
		fetchApi<{ success: boolean }>(`/api/user-groups/${id}`, {
			method: "DELETE",
		}),
	addMembers: (id: string, userIds: string[]) =>
		fetchApi<{ success: boolean }>(`/api/user-groups/${id}/members`, {
			method: "POST",
			body: { userIds },
		}),
	removeMember: (id: string, userId: string) =>
		fetchApi<{ success: boolean }>(`/api/user-groups/${id}/members/${userId}`, {
			method: "DELETE",
		}),
};

// User Departments API
export interface UserDepartment {
	_id: string;
	name: string;
	description?: string;
	parentId?: string | null;
	depth: number;
	path: string;
	syncSource: "google" | "manual";
	memberCount: number;
	createdAt?: string;
	updatedAt?: string;
}

export const userDepartmentsApi = {
	list: () => fetchApi<UserDepartment[]>("/api/user-departments"),
	getById: (id: string) => fetchApi<UserDepartment>(`/api/user-departments/${id}`),
	create: (data: { name: string; description?: string }) =>
		fetchApi<UserDepartment>("/api/user-departments", {
			method: "POST",
			body: data,
		}),
	update: (id: string, data: { name?: string; description?: string }) =>
		fetchApi<UserDepartment>(`/api/user-departments/${id}`, {
			method: "PATCH",
			body: data,
		}),
	delete: (id: string) =>
		fetchApi<{ success: boolean }>(`/api/user-departments/${id}`, {
			method: "DELETE",
		}),
};

// User entity types
export interface UserAvatar {
	type: "generated" | "custom" | "preset";
	url?: string;
	/** Set when type === "preset" — identifier of the chosen built-in default. */
	presetId?: string;
}

export interface User {
	_id: string;
	email: string;
	name: string;
	firstName?: string;
	lastName?: string;
	/** Job title (e.g., "Software Engineer") */
	title?: string;
	/** Reference to Role document */
	roleId?: string;
	/** Department ID (ref to UserDepartment) */
	departmentId?: string;
	/** Manager's user ID */
	managerId?: string;
	/** Cost center code */
	costCenter?: string;
	/** Employee ID from directory */
	employeeId?: string;
	/** Phone numbers from directory */
	phones?: Array<{ value: string; type?: string; primary?: boolean }>;
	groupIds: string[];
	active: boolean;
	/** Account status */
	status?: "active" | "suspended";
	/** When the user joined (became active) */
	joinedAt?: string;
	/** When the user was soft-deleted */
	deletedAt?: string;
	/** User ID of whoever deleted this user */
	deletedBy?: string;
	/** Where the account came from */
	directorySource?: "access" | "csv" | "manual" | "calendar";
	/** User's avatar settings */
	avatar?: UserAvatar;
	/** User's default status for each day of the week */
	statusDefaults?: StatusDefaults;
	/** Site ID the user is assigned to (for timezone and default location) */
	assignedSiteId?: string;
	/** Primary group ID */
	primaryGroupId?: string | null;
	/** Per-space-type booking allowances (spaceTypeId → max active
	 *  reservations/day as organizer; absent key = unlimited; 0 = forbidden) */
	booking_allowances?: Record<string, number>;
	/** Last login timestamp */
	lastLoginAt?: string;
	createdAt?: string;
	updatedAt?: string;
}

export interface CreateUserRequest {
	email: string;
	name: string;
	firstName?: string;
	lastName?: string;
	role?: "Owner" | "Organization Admin" | "Site Manager" | "Member" | "Visitor";
	roleId?: string;
	departmentId?: string;
	groupIds?: string[];
}

export interface UpdateUserRequest {
	name?: string;
	firstName?: string;
	lastName?: string;
	/** Job title (e.g., "Software Engineer", "Product Manager") */
	title?: string;
	role?: "Owner" | "Organization Admin" | "Site Manager" | "Member" | "Visitor";
	roleId?: string;
	departmentId?: string;
	managerId?: string;
	groupIds?: string[];
	active?: boolean;
	/** User account status */
	status?: "active" | "suspended";
	/** Default site ID for the user */
	assignedSiteId?: string;
	/** Primary group ID */
	primaryGroupId?: string | null;
	/** User's default status for each day of the week */
	statusDefaults?: StatusDefaults;
	/** Per-space-type booking allowances (spaceTypeId → max/day; omit key = unlimited; 0 = forbidden) */
	booking_allowances?: Record<string, number>;
}

// CSV import
export type UserImportAction = "create" | "update" | "unchanged" | "skip" | "error";

export interface UserImportOptions {
	create_departments?: boolean;
	create_groups?: boolean;
	groups_mode?: "replace" | "add";
	reactivate?: boolean;
}

export interface UserImportRow {
	row: number;
	email: string;
	action: UserImportAction;
	changes: Record<string, { from: unknown; to: unknown }>;
	errors: string[];
	warnings: string[];
}

export interface UserImportSummary {
	rows: number;
	create: number;
	update: number;
	unchanged: number;
	skip: number;
	error: number;
}

export interface UserImportPreview {
	import_id: string;
	summary: UserImportSummary;
	new_departments: string[];
	new_groups: string[];
	rows: UserImportRow[];
}

export interface UserImportResult {
	summary: UserImportSummary;
}

export const USER_IMPORT_TEMPLATE_URL = "/api/users/import/template";

export const userImportApi = {
	preview: (csv: string, options: UserImportOptions) =>
		fetchApi<UserImportPreview>("/api/users/import/preview", {
			method: "POST",
			body: { csv, options },
		}),

	apply: (importId: string, validRowsOnly: boolean) =>
		fetchApi<UserImportResult>(`/api/users/import/${importId}/apply`, {
			method: "POST",
			body: { valid_rows_only: validRowsOnly },
		}),
};
