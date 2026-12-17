import { notificationsApi } from "@/lib/api";
import { useEffect } from "react";
import { useNotificationStore } from "./store";

const POLL_INTERVAL_MS = 60_000;
const PAGE_SIZE = 20;

/**
 * Keeps the bell up to date by polling while the tab is visible.
 * Render once inside the signed-in layout.
 */
export function NotificationProvider({ children }: { children: React.ReactNode }) {
	useEffect(() => {
		let active = true;

		const poll = async () => {
			if (document.visibilityState !== "visible") return;
			try {
				const result = await notificationsApi.getNotifications({ limit: PAGE_SIZE });
				if (active) useNotificationStore.getState().syncFromServer(result);
			} catch {
				// The next poll tries again.
			}
		};

		poll();
		const interval = setInterval(poll, POLL_INTERVAL_MS);
		document.addEventListener("visibilitychange", poll);

		return () => {
			active = false;
			clearInterval(interval);
			document.removeEventListener("visibilitychange", poll);
		};
	}, []);

	return <>{children}</>;
}
