import { NotificationProvider } from "@/features/notifications";
import { Outlet } from "react-router-dom";
import { TopNavBar } from "./TopNavBar";

/** Top navigation bar above the page, with the notification store around both. */
export function TopNavLayout() {
	return (
		<NotificationProvider>
			<div className="min-h-screen bg-background bg-graph-paper-fade flex flex-col">
				<TopNavBar />
				<main className="flex-1 relative z-10">
					<Outlet />
				</main>
			</div>
		</NotificationProvider>
	);
}
