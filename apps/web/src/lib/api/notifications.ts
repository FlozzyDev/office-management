import { fetchApi } from "./client";
import { buildQueryParams } from "./query-params";

// ============================================================================
// Notifications API
// ============================================================================

export interface InAppNotification {
	_id: string;
	userId: string;
	userEmail: string;
	userName?: string;
	eventType: string;
	channel: "in_app";
	status: string;
	subject?: string;
	textPreview?: string;
	referenceId?: string;
	referenceType?: "reservation" | "user" | "space";
	context?: Record<string, unknown>;
	readAt?: string;
	dismissedAt?: string;
	createdAt: string;
	updatedAt?: string;
}

export interface NotificationsPage {
	notifications: InAppNotification[];
	nextCursor: string | null;
	/** Total unread; when absent the bell counts the unread ones in this page. */
	unreadCount?: number;
}

export const notificationsApi = {
	/** Get paginated in-app notifications */
	getNotifications: (options?: {
		limit?: number;
		cursor?: string;
		unreadOnly?: boolean;
	}) => {
		const qs = buildQueryParams({
			limit: options?.limit,
			cursor: options?.cursor,
			unreadOnly: options?.unreadOnly ? "true" : undefined,
		});
		return fetchApi<NotificationsPage>(`/api/notifications${qs}`);
	},

	/** Mark a notification as read */
	markAsRead: (id: string) =>
		fetchApi<{ success: boolean }>(`/api/notifications/${id}/read`, {
			method: "POST",
		}),

	/** Mark all notifications as read */
	markAllAsRead: () =>
		fetchApi<{ success: boolean; count: number }>("/api/notifications/read-all", {
			method: "POST",
		}),

	/** Dismiss a notification */
	dismiss: (id: string) =>
		fetchApi<{ success: boolean }>(`/api/notifications/${id}/dismiss`, {
			method: "POST",
		}),
};
