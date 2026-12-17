import { CheckIcon } from "@/components/icons/ui-icons";
import { type InAppNotification, notificationsApi } from "@/lib/api";
import { useCallback } from "react";
import { useNavigate } from "react-router-dom";
import { useNotificationStore } from "../store";
import { NotificationList } from "./NotificationList";

/**
 * Notification Center popover.
 * Positioned absolutely from the bell icon in the header.
 */
export function NotificationCenter() {
	const { isOpen, setOpen, unreadCount, markAsRead, markAllAsRead, dismiss } =
		useNotificationStore();
	const navigate = useNavigate();

	const handleRead = useCallback(
		(id: string) => {
			markAsRead(id);
			notificationsApi.markAsRead(id).catch(() => {
				// Optimistic update already applied
			});
		},
		[markAsRead],
	);

	const handleMarkAllAsRead = useCallback(() => {
		markAllAsRead();
		notificationsApi.markAllAsRead().catch(() => {
			// Optimistic update already applied
		});
	}, [markAllAsRead]);

	const handleDismiss = useCallback(
		(id: string) => {
			dismiss(id);
			notificationsApi.dismiss(id).catch(() => {
				// Optimistic update already applied
			});
		},
		[dismiss],
	);

	const handleNotificationClick = useCallback(
		(notification: InAppNotification) => {
			setOpen(false);

			// Navigate to map view for reservation-related notifications
			if (notification.referenceType === "reservation" && notification.context) {
				const ctx = notification.context;
				const floorId = ctx.floorId as string | undefined;
				const spaceId = ctx.spaceId as string | undefined;
				const date = ctx.date as string | undefined;

				if (floorId) {
					const params = new URLSearchParams();
					if (date) params.set("date", date);
					if (spaceId) params.set("highlight", spaceId);
					navigate(`/maps/${floorId}?${params.toString()}`);
					return;
				}
			}

			// Fallback navigation
			if (notification.referenceType === "reservation" && notification.referenceId) {
				navigate("/my-dashboard");
			} else if (notification.referenceType === "user") {
				navigate("/profile");
			}
		},
		[setOpen, navigate],
	);

	if (!isOpen) return null;

	return (
		<>
			{/* Backdrop */}
			<button
				type="button"
				className="fixed inset-0 z-40 cursor-default"
				onClick={() => setOpen(false)}
				aria-label="Close notifications"
			/>

			{/* Popover */}
			<div className="absolute right-0 top-full mt-2 w-96 bg-background rounded-2xl shadow-lg border border-border z-50 overflow-hidden">
				{/* Header */}
				<div className="flex items-center justify-between px-4 py-3 border-b border-border">
					<h2 className="text-sm font-semibold text-foreground">Notifications</h2>
					{unreadCount > 0 && (
						<button
							type="button"
							onClick={handleMarkAllAsRead}
							className="flex items-center gap-1 text-xs text-primary hover:text-primary/80 font-medium transition-colors"
						>
							<CheckIcon className="w-3.5 h-3.5" />
							Mark all as read
						</button>
					)}
				</div>

				{/* List */}
				<NotificationList
					onNotificationClick={handleNotificationClick}
					onRead={handleRead}
					onDismiss={handleDismiss}
				/>
			</div>
		</>
	);
}
