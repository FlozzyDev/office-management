import { EmptyState } from "@/components/feedback/EmptyState";
import { notificationsApi } from "@/lib/api";
import type { InAppNotification } from "@/lib/api";
import { Bell } from "lucide-react";
import { useCallback, useRef } from "react";
import { useNotificationStore } from "../store";
import { NotificationItem } from "./NotificationItem";

interface NotificationListProps {
	onNotificationClick: (notification: InAppNotification) => void;
	onRead: (id: string) => void;
	onDismiss: (id: string) => void;
}

/**
 * Scrollable notification list with infinite scroll.
 */
export function NotificationList({
	onNotificationClick,
	onRead,
	onDismiss,
}: NotificationListProps) {
	const {
		notifications,
		hasMore,
		nextCursor,
		isLoadingMore,
		appendNotifications,
		setIsLoadingMore,
	} = useNotificationStore();

	const observerRef = useRef<IntersectionObserver | null>(null);

	const lastItemRef = useCallback(
		(node: HTMLDivElement | null) => {
			if (isLoadingMore) return;
			if (observerRef.current) observerRef.current.disconnect();

			observerRef.current = new IntersectionObserver((entries) => {
				if (entries[0].isIntersecting && hasMore && nextCursor) {
					setIsLoadingMore(true);
					notificationsApi
						.getNotifications({ limit: 20, cursor: nextCursor })
						.then((result) => {
							appendNotifications(result.notifications, result.nextCursor);
						})
						.catch(() => {
							setIsLoadingMore(false);
						});
				}
			});

			if (node) observerRef.current.observe(node);
		},
		[isLoadingMore, hasMore, nextCursor, appendNotifications, setIsLoadingMore],
	);

	if (notifications.length === 0) {
		return (
			<EmptyState icon={Bell} title="No notifications" description="You're all caught up" compact />
		);
	}

	return (
		<div className="overflow-y-auto max-h-[400px] divide-y divide-border/50">
			{notifications.map((notification, index) => (
				<div
					key={notification._id}
					ref={index === notifications.length - 1 ? lastItemRef : undefined}
				>
					<NotificationItem
						notification={notification}
						onRead={onRead}
						onDismiss={onDismiss}
						onClick={onNotificationClick}
					/>
				</div>
			))}

			{isLoadingMore && (
				<div className="flex items-center justify-center py-3">
					<div className="w-4 h-4 border-2 border-muted-foreground/30 border-t-muted-foreground rounded-full animate-spin" />
				</div>
			)}
		</div>
	);
}
