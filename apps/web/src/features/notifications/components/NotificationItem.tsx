import { CloseIcon } from "@/components/icons/ui-icons";
import type { InAppNotification } from "@/lib/api";
import { cn } from "@/lib/utils";

/**
 * Human-readable labels for notification event types
 */
const EVENT_LABELS: Record<string, string> = {
	reservation_confirmed: "Reservation Confirmed",
	reservation_cancelled: "Reservation Cancelled",
	reservation_updated: "Reservation Updated",
	reservation_reassigned: "Reservation Reassigned",
	check_in_reminder: "Check-in Reminder",
	check_in_success: "Checked In",
	auto_release_warning: "Auto-Release Warning",
	user_invited: "Invitation",
	role_changed: "Role Updated",
};

/**
 * Event type to icon color mapping
 */
const EVENT_COLORS: Record<string, string> = {
	reservation_confirmed: "bg-green-100 text-green-600",
	reservation_cancelled: "bg-red-100 text-red-600",
	reservation_updated: "bg-blue-100 text-blue-600",
	reservation_reassigned: "bg-orange-100 text-orange-600",
	check_in_reminder: "bg-orange-100 text-orange-600",
	check_in_success: "bg-green-100 text-green-600",
	auto_release_warning: "bg-red-100 text-red-600",
	user_invited: "bg-purple-100 text-purple-600",
	role_changed: "bg-indigo-100 text-indigo-600",
};

/**
 * Event type to icon SVG path
 */
function getEventIcon(eventType: string): string {
	switch (eventType) {
		case "reservation_confirmed":
		case "check_in_success":
			return "M5 13l4 4L19 7"; // check
		case "reservation_cancelled":
			return "M18 6L6 18M6 6l12 12"; // x
		case "reservation_updated":
			return "M11 5H6a2 2 0 00-2 2v11a2 2 0 002 2h11a2 2 0 002-2v-5m-1.414-9.414a2 2 0 112.828 2.828L11.828 15H9v-2.828l8.586-8.586z"; // edit
		case "check_in_reminder":
		case "auto_release_warning":
			return "M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z"; // clock
		case "reservation_reassigned":
			return "M8 7h12m0 0l-4-4m4 4l-4 4m0 6H4m0 0l4 4m-4-4l4-4"; // arrows
		case "user_invited":
		case "role_changed":
			return "M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"; // user
		default:
			return "M15 17h5l-1.405-1.405A2.032 2.032 0 0118 14.158V11a6.002 6.002 0 00-4-5.659V5a2 2 0 10-4 0v.341C7.67 6.165 6 8.388 6 11v3.159c0 .538-.214 1.055-.595 1.436L4 17h5m6 0v1a3 3 0 11-6 0v-1m6 0H9"; // bell
	}
}

interface NotificationItemProps {
	notification: InAppNotification;
	onRead: (id: string) => void;
	onDismiss: (id: string) => void;
	onClick: (notification: InAppNotification) => void;
}

export function NotificationItem({
	notification,
	onRead,
	onDismiss,
	onClick,
}: NotificationItemProps) {
	const isUnread = !notification.readAt;
	const label = EVENT_LABELS[notification.eventType] ?? "Notification";
	const colorClass =
		EVENT_COLORS[notification.eventType] ?? "bg-badge-neutral text-badge-neutral-foreground";
	const iconPath = getEventIcon(notification.eventType);

	const handleClick = () => {
		if (isUnread) {
			onRead(notification._id);
		}
		onClick(notification);
	};

	const handleDismiss = (e: React.MouseEvent) => {
		e.stopPropagation();
		onDismiss(notification._id);
	};

	return (
		<div className={cn("relative group", isUnread && "bg-primary-50/50")}>
			<button
				type="button"
				onClick={handleClick}
				className="w-full flex items-start gap-3 px-4 py-3 pr-10 text-left transition-colors hover:bg-muted/50 cursor-pointer"
			>
				{/* Event icon */}
				<div
					className={cn(
						"flex-shrink-0 w-8 h-8 rounded-full flex items-center justify-center mt-0.5",
						colorClass,
					)}
				>
					<svg
						className="w-4 h-4"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						strokeWidth={2}
						strokeLinecap="round"
						strokeLinejoin="round"
						aria-hidden="true"
					>
						<path d={iconPath} />
					</svg>
				</div>

				{/* Content */}
				<div className="flex-1 min-w-0">
					<div className="flex items-center gap-2">
						<p
							className={cn(
								"text-xs font-medium truncate",
								isUnread ? "text-foreground" : "text-muted-foreground",
							)}
						>
							{label}
						</p>
						{isUnread && <span className="w-1.5 h-1.5 rounded-full bg-primary flex-shrink-0" />}
					</div>
					{notification.textPreview && (
						<div className="mt-0.5">
							{notification.textPreview.split("\n").map((line, i, arr) => {
								const isMapHint = i === arr.length - 1 && line === "Click to view on map";
								return (
									<p
										key={i}
										className={cn(
											"text-xs text-muted-foreground",
											isMapHint && "italic text-[10px] mt-0.5",
										)}
									>
										{line}
									</p>
								);
							})}
						</div>
					)}
					<p className="text-[10px] text-muted-foreground/70 mt-1">
						{formatRelativeTime(notification.createdAt)}
					</p>
				</div>
			</button>

			{/* Dismiss button - positioned outside the main button to avoid nesting */}
			<button
				type="button"
				onClick={handleDismiss}
				className="absolute right-2 top-3 flex-shrink-0 w-6 h-6 flex items-center justify-center rounded-md opacity-0 group-hover:opacity-100 hover:bg-muted transition-all"
				aria-label="Dismiss notification"
			>
				<CloseIcon className="w-3 h-3 text-muted-foreground" />
			</button>
		</div>
	);
}

function formatRelativeTime(dateString: string): string {
	const date = new Date(dateString);
	const now = new Date();
	const diffMs = now.getTime() - date.getTime();
	const diffMins = Math.floor(diffMs / 60_000);

	if (diffMins < 1) return "Just now";
	if (diffMins < 60) return `${diffMins}m ago`;

	const diffHours = Math.floor(diffMins / 60);
	if (diffHours < 24) return `${diffHours}h ago`;

	const diffDays = Math.floor(diffHours / 24);
	if (diffDays < 7) return `${diffDays}d ago`;

	return date.toLocaleDateString("en-US", { month: "short", day: "numeric" });
}
