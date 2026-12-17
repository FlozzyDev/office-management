import { IMAGE_MAX_SIZE, resizeImage } from "@/lib/image";
import { fetchApi } from "./client";
import type { NotificationChannel, NotificationEventType, ReminderMinutes } from "./types";
import { uploadFile } from "./upload-helpers";
import type { UserAvatar } from "./users";

export interface Settings {
	name: string;
	logoUrl: string | null;
	logomarkUrl: string | null;
	theme: Record<string, string> | null;
	timezone: string;
	auditRetentionDays: number;
	setupCompletedAt: string | null;
}

export interface UpdateSettingsRequest {
	name?: string;
	timezone?: string;
	theme?: Record<string, string> | null;
	auditRetentionDays?: number;
	setupCompleted?: true;
}

export interface OrganizationStats {
	sites: number;
	buildings: number;
	floorplans: number;
	spaces: number;
	activeUsers: number;
}

export interface OrganizationOwner {
	_id: string;
	email: string;
	name: string | null;
	profilePicture: string | null;
	avatar: UserAvatar | null;
	joinedAt: string | null;
}

export interface OrgEventRule {
	eventType: NotificationEventType;
	enabled: boolean;
	channels: NotificationChannel[];
}

export interface OrgNotificationConfig {
	eventRules: OrgEventRule[];
	defaultReminderMinutes: ReminderMinutes;
	updatedAt?: Date;
}

export interface UpdateOrgNotificationConfigRequest {
	eventRules?: Array<{
		eventType: string;
		enabled: boolean;
		channels: string[];
	}>;
	defaultReminderMinutes?: ReminderMinutes;
}

export const settingsApi = {
	get: () => fetchApi<Settings>("/api/settings"),

	update: (data: UpdateSettingsRequest) =>
		fetchApi<Settings>("/api/settings", { method: "PATCH", body: data }),

	uploadLogo: async (file: File): Promise<{ url: string }> =>
		uploadFile(
			"/api/settings/logo",
			await resizeImage(file, { maxSize: IMAGE_MAX_SIZE.logo, keepAlpha: true }),
		),

	deleteLogo: () => fetchApi<{ success: boolean }>("/api/settings/logo", { method: "DELETE" }),

	getOwner: () => fetchApi<{ owner: OrganizationOwner }>("/api/settings/owner"),

	getStats: () => fetchApi<OrganizationStats>("/api/organization/stats"),

	loadDemoFloors: () =>
		fetchApi<{
			site: { _id: string; name: string };
			floors: { _id: string; name: string; imported: boolean }[];
		}>("/api/setup/demo", { method: "POST" }),

	getNotificationConfig: () =>
		fetchApi<{ config: OrgNotificationConfig }>("/api/settings/notification-config"),

	updateNotificationConfig: (config: UpdateOrgNotificationConfigRequest) =>
		fetchApi<{ success: boolean; config: OrgNotificationConfig }>(
			"/api/settings/notification-config",
			{ method: "PATCH", body: config },
		),
};

export interface ResourceCalendar {
	resourceId: string;
	calendarId: string;
	name: string;
	capacity: number | null;
	buildingId: string | null;
	floorName: string | null;
	resourceType: string | null;
	linkedSpaceId: string | null;
	linkedSpaceName: string | null;
}

export interface SpaceCalendarStatus {
	linked: boolean;
	enabled?: boolean;
	calendarId?: string;
	resourceId?: string;
	lastSyncAt?: string;
	lastSyncError?: string;
}

const CALENDAR = "/api/admin/google-calendar-sync";

export const googleCalendarSyncApi = {
	getResourceCalendars: () =>
		fetchApi<{ calendars: ResourceCalendar[] }>(`${CALENDAR}/resource-calendars`),

	linkCalendar: (spaceId: string, data: { resourceId: string; calendarId: string }) =>
		fetchApi<{ success: boolean }>(`${CALENDAR}/spaces/${spaceId}/calendar`, {
			method: "PUT",
			body: data,
		}),

	unlinkCalendar: (spaceId: string) =>
		fetchApi<{ success: boolean }>(`${CALENDAR}/spaces/${spaceId}/calendar`, {
			method: "DELETE",
		}),

	syncNow: (spaceId: string) =>
		fetchApi<{ success: boolean }>(`${CALENDAR}/spaces/${spaceId}/calendar/sync`, {
			method: "POST",
		}),

	getCalendarStatus: (spaceId: string) =>
		fetchApi<SpaceCalendarStatus>(`${CALENDAR}/spaces/${spaceId}/calendar/status`),
};
