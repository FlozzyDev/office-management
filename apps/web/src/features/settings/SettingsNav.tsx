import { cn } from "@/lib/utils";
import { NavLink } from "react-router-dom";

const navItems = [
	{ path: "/settings/organization", label: "Organization" },
	{ path: "/settings/notifications", label: "Notifications" },
	{ path: "/settings/integrations", label: "Integrations" },
];

export function SettingsNav() {
	return (
		<div className="mb-6">
			<div className="flex items-center gap-1 p-1 bg-muted rounded-lg">
				{navItems.map((item) => (
					<NavLink
						key={item.path}
						to={item.path}
						className={({ isActive }) =>
							cn(
								"px-3 py-1.5 text-sm font-medium rounded-md transition-colors",
								isActive
									? "bg-card text-foreground shadow-sm"
									: "text-muted-foreground hover:text-foreground",
							)
						}
					>
						{item.label}
					</NavLink>
				))}
			</div>
		</div>
	);
}
