import { create } from "zustand";
import type { InAppNotification, NotificationsPage } from "@/lib/api";

interface NotificationState {
	/** Loaded notifications */
	notifications: InAppNotification[];
	/** Unread count (from server) */
	unreadCount: number;
	/** Whether the notification center popover is open */
	isOpen: boolean;
	/** Whether there are more notifications to load */
	hasMore: boolean;
	/** Cursor for next page */
	nextCursor: string | null;
	/** Loading state for pagination */
	isLoadingMore: boolean;
}

interface NotificationActions {
	/** Apply a poll result: the newest page and the unread count */
	syncFromServer: (page: NotificationsPage) => void;
	/** Append more notifications (pagination) */
	appendNotifications: (notifications: InAppNotification[], nextCursor: string | null) => void;
	/** Mark a single notification as read */
	markAsRead: (notificationId: string) => void;
	/** Mark all notifications as read */
	markAllAsRead: () => void;
	/** Dismiss a notification */
	dismiss: (notificationId: string) => void;
	/** Toggle the popover */
	setOpen: (open: boolean) => void;
	/** Set unread count */
	setUnreadCount: (count: number) => void;
	/** Set loading state */
	setIsLoadingMore: (loading: boolean) => void;
}

export const useNotificationStore = create<NotificationState & NotificationActions>((set) => ({
	// State
	notifications: [],
	unreadCount: 0,
	isOpen: false,
	hasMore: false,
	nextCursor: null,
	isLoadingMore: false,

	// Actions
	syncFromServer: ({ notifications, nextCursor, unreadCount }) =>
		set((state) => {
			const count = unreadCount ?? notifications.filter((n) => !n.readAt).length;
			// While the list is open, leave it alone so loaded pages and scroll stay put.
			if (state.isOpen && state.notifications.length > 0) return { unreadCount: count };
			return { notifications, nextCursor, hasMore: nextCursor !== null, unreadCount: count };
		}),

	appendNotifications: (notifications, nextCursor) =>
		set((state) => ({
			notifications: [...state.notifications, ...notifications],
			nextCursor,
			hasMore: nextCursor !== null,
			isLoadingMore: false,
		})),

	markAsRead: (notificationId) =>
		set((state) => ({
			notifications: state.notifications.map((n) =>
				n._id === notificationId ? { ...n, readAt: new Date().toISOString() } : n,
			),
		})),

	markAllAsRead: () =>
		set((state) => ({
			notifications: state.notifications.map((n) =>
				n.readAt ? n : { ...n, readAt: new Date().toISOString() },
			),
			unreadCount: 0,
		})),

	dismiss: (notificationId) =>
		set((state) => ({
			notifications: state.notifications.filter((n) => n._id !== notificationId),
		})),

	setOpen: (open) => set({ isOpen: open }),

	setUnreadCount: (count) => set({ unreadCount: count }),

	setIsLoadingMore: (loading) => set({ isLoadingMore: loading }),
}));
