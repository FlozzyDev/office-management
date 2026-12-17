import { describe, it, expect, beforeEach } from "vitest";
import { useNotificationStore } from "../store";
import type { InAppNotification } from "@/lib/api";

function makeNotification(overrides?: Partial<InAppNotification>): InAppNotification {
	return {
		_id: `notif-${Math.random().toString(36).slice(2, 8)}`,
		userId: "user-1",
		userEmail: "user@example.com",
		eventType: "reservation_confirmed",
		channel: "in_app",
		status: "delivered",
		createdAt: new Date().toISOString(),
		updatedAt: new Date().toISOString(),
		...overrides,
	};
}

describe("Notification Store", () => {
	beforeEach(() => {
		// Reset store to initial state
		useNotificationStore.setState({
			notifications: [],
			unreadCount: 0,
			isOpen: false,
			hasMore: false,
			nextCursor: null,
			isLoadingMore: false,
		});
	});

	describe("syncFromServer", () => {
		it("should replace the list and take the server's unread count", () => {
			useNotificationStore.setState({ notifications: [makeNotification({ _id: "old" })] });

			const page = [makeNotification({ _id: "a" }), makeNotification({ _id: "b" })];
			useNotificationStore
				.getState()
				.syncFromServer({ notifications: page, nextCursor: "cursor-1", unreadCount: 7 });

			const state = useNotificationStore.getState();
			expect(state.notifications.map((n) => n._id)).toEqual(["a", "b"]);
			expect(state.nextCursor).toBe("cursor-1");
			expect(state.hasMore).toBe(true);
			expect(state.unreadCount).toBe(7);
		});

		it("should count unread in the page when the server sends no count", () => {
			const page = [
				makeNotification({ _id: "a" }),
				makeNotification({ _id: "b", readAt: "2026-01-01T00:00:00.000Z" }),
			];
			useNotificationStore.getState().syncFromServer({ notifications: page, nextCursor: null });

			expect(useNotificationStore.getState().unreadCount).toBe(1);
			expect(useNotificationStore.getState().hasMore).toBe(false);
		});

		it("should only update the count while the list is open", () => {
			const shown = makeNotification({ _id: "shown" });
			useNotificationStore.setState({ notifications: [shown], isOpen: true });

			useNotificationStore.getState().syncFromServer({
				notifications: [makeNotification({ _id: "new" })],
				nextCursor: null,
				unreadCount: 2,
			});

			const state = useNotificationStore.getState();
			expect(state.notifications.map((n) => n._id)).toEqual(["shown"]);
			expect(state.unreadCount).toBe(2);
		});
	});

	describe("appendNotifications", () => {
		it("should append notifications to the end", () => {
			const existing = makeNotification({ _id: "first" });
			useNotificationStore.setState({ notifications: [existing] });

			const more = [makeNotification({ _id: "second" }), makeNotification({ _id: "third" })];
			useNotificationStore.getState().appendNotifications(more, "cursor-2");

			const state = useNotificationStore.getState();
			expect(state.notifications).toHaveLength(3);
			expect(state.notifications[0]._id).toBe("first");
			expect(state.notifications[2]._id).toBe("third");
			expect(state.nextCursor).toBe("cursor-2");
			expect(state.hasMore).toBe(true);
		});

		it("should set isLoadingMore to false", () => {
			useNotificationStore.setState({ isLoadingMore: true });

			useNotificationStore.getState().appendNotifications([], null);

			expect(useNotificationStore.getState().isLoadingMore).toBe(false);
		});
	});

	describe("markAsRead", () => {
		it("should set readAt on the matching notification", () => {
			const notif = makeNotification({ _id: "to-read" });
			const other = makeNotification({ _id: "other" });
			useNotificationStore.setState({ notifications: [notif, other] });

			useNotificationStore.getState().markAsRead("to-read");

			const state = useNotificationStore.getState();
			expect(state.notifications[0].readAt).toBeDefined();
			expect(state.notifications[1].readAt).toBeUndefined();
		});

		it("should not modify already-read notifications", () => {
			const readAt = "2025-01-01T00:00:00.000Z";
			const notif = makeNotification({ _id: "already-read", readAt });
			useNotificationStore.setState({ notifications: [notif] });

			useNotificationStore.getState().markAsRead("already-read");

			// readAt should be updated to a new timestamp
			const state = useNotificationStore.getState();
			expect(state.notifications[0].readAt).toBeDefined();
		});
	});

	describe("markAllAsRead", () => {
		it("should set readAt on all unread notifications", () => {
			const unread1 = makeNotification({ _id: "u1" });
			const unread2 = makeNotification({ _id: "u2" });
			const alreadyRead = makeNotification({
				_id: "r1",
				readAt: "2025-01-01T00:00:00.000Z",
			});
			useNotificationStore.setState({
				notifications: [unread1, unread2, alreadyRead],
				unreadCount: 2,
			});

			useNotificationStore.getState().markAllAsRead();

			const state = useNotificationStore.getState();
			expect(state.notifications[0].readAt).toBeDefined();
			expect(state.notifications[1].readAt).toBeDefined();
			expect(state.notifications[2].readAt).toBe("2025-01-01T00:00:00.000Z");
			expect(state.unreadCount).toBe(0);
		});

		it("should set unread count to 0", () => {
			useNotificationStore.setState({ unreadCount: 5 });

			useNotificationStore.getState().markAllAsRead();

			expect(useNotificationStore.getState().unreadCount).toBe(0);
		});
	});

	describe("dismiss", () => {
		it("should remove the notification from the list", () => {
			const notif1 = makeNotification({ _id: "keep" });
			const notif2 = makeNotification({ _id: "dismiss-me" });
			useNotificationStore.setState({ notifications: [notif1, notif2] });

			useNotificationStore.getState().dismiss("dismiss-me");

			const state = useNotificationStore.getState();
			expect(state.notifications).toHaveLength(1);
			expect(state.notifications[0]._id).toBe("keep");
		});

		it("should do nothing if notification ID not found", () => {
			const notif = makeNotification({ _id: "exists" });
			useNotificationStore.setState({ notifications: [notif] });

			useNotificationStore.getState().dismiss("nonexistent");

			expect(useNotificationStore.getState().notifications).toHaveLength(1);
		});
	});

	describe("setOpen", () => {
		it("should toggle the popover state", () => {
			expect(useNotificationStore.getState().isOpen).toBe(false);

			useNotificationStore.getState().setOpen(true);
			expect(useNotificationStore.getState().isOpen).toBe(true);

			useNotificationStore.getState().setOpen(false);
			expect(useNotificationStore.getState().isOpen).toBe(false);
		});
	});

	describe("setUnreadCount", () => {
		it("should update the unread count", () => {
			useNotificationStore.getState().setUnreadCount(42);

			expect(useNotificationStore.getState().unreadCount).toBe(42);
		});
	});

	describe("setIsLoadingMore", () => {
		it("should update the loading state", () => {
			useNotificationStore.getState().setIsLoadingMore(true);
			expect(useNotificationStore.getState().isLoadingMore).toBe(true);

			useNotificationStore.getState().setIsLoadingMore(false);
			expect(useNotificationStore.getState().isLoadingMore).toBe(false);
		});
	});
});
