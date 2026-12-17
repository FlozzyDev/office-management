import { useNotificationStore } from "../store";
import { BellIcon } from "@/components/icons/ui-icons";
import { cn } from "@/lib/utils";

/**
 * Bell button with unread notification badge.
 * Toggles the notification center popover.
 */
export function NotificationBell() {
	const { unreadCount, isOpen, setOpen } = useNotificationStore();

	return (
		<button
			type="button"
			onClick={() => setOpen(!isOpen)}
			className={cn(
				"relative cursor-pointer flex items-center justify-center w-9 h-9 rounded-xl border border-border hover:bg-muted transition-all",
				isOpen && "bg-muted",
			)}
			aria-label={`Notifications${unreadCount > 0 ? ` (${unreadCount} unread)` : ""}`}
		>
			<BellIcon className="w-[18px] h-[18px] text-muted-foreground" />

			{/* Unread badge */}
			{unreadCount > 0 && (
				<span className="absolute -top-1 -right-1 flex items-center justify-center min-w-[18px] h-[18px] px-1 bg-red-500 text-white text-[10px] font-semibold rounded-full leading-none">
					{unreadCount > 99 ? "99+" : unreadCount}
				</span>
			)}
		</button>
	);
}
