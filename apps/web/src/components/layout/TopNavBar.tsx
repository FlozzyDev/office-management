import {
	BookingsIcon,
	CalendarIcon,
	LogoutIcon,
	MapIcon,
	QrCodeIcon,
	SettingsIcon,
	UserIcon,
	UsersIcon,
} from "@/components/icons/navigation-icons";
import { ChevronDownIcon } from "@/components/icons/ui-icons";
import { OrgLogo, useThemeContext } from "@/components/providers";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import { NotificationBell, NotificationCenter } from "@/features/notifications";
import { UserAvatar } from "@/features/users/components/shared/UserAvatar";
import { useGuardedNavigate } from "@/hooks/useGuardedNavigate";
import { useIsMobile } from "@/hooks/useMediaQuery";
import { usePermissions } from "@/hooks/usePermissions";
import { LOGOUT_URL } from "@/lib/app";
import { confirmNavigation } from "@/lib/navigation-guard";
import { useAuthStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import type { Permission } from "@app/core-domain";
import { useMemo, useState } from "react";
import { useLocation } from "react-router-dom";

interface NavItem {
	path: string;
	label: string;
	icon: React.ComponentType<{ className?: string }>;
	permission?: Permission;
	requireAdmin?: boolean;
}

const allNavItems: NavItem[] = [
	{ path: "/my-dashboard", label: "User Dashboard", icon: BookingsIcon },
	{ path: "/maps", label: "Maps", icon: MapIcon, permission: "view_maps" },
	{ path: "/users", label: "Users", icon: UsersIcon, permission: "view_users" },
	{
		path: "/reservations",
		label: "Reservations",
		icon: CalendarIcon,
		requireAdmin: true,
	},
	{
		path: "/settings",
		label: "Settings",
		icon: SettingsIcon,
		permission: "manage_settings",
		requireAdmin: true,
	},
];

/** Mobile is the curated flow: dashboard, map viewer, QR check-in. */
const mobileNavItems: NavItem[] = [
	{ path: "/my-dashboard", label: "Dashboard", icon: BookingsIcon },
	{ path: "/maps", label: "Map", icon: MapIcon, permission: "view_maps" },
	{ path: "/checkin", label: "Check In", icon: QrCodeIcon },
];

function isItemActive(pathname: string, itemPath: string): boolean {
	if (itemPath === "/my-dashboard") return pathname === "/my-dashboard";
	return pathname === itemPath || pathname.startsWith(`${itemPath}/`);
}

interface TopNavBarProps {
	position?: "sticky" | "fixed";
}

export function TopNavBar({ position = "sticky" }: TopNavBarProps) {
	const { hasPermission, canAccessAdminDashboard } = usePermissions();
	const location = useLocation();
	// Guarded: leaving the map editor with unsaved changes asks first.
	const navigate = useGuardedNavigate();
	const isMobile = useIsMobile();

	const visibleItems = useMemo(() => {
		const source = isMobile ? mobileNavItems : allNavItems;
		return source.filter((item) => {
			if (item.requireAdmin && !canAccessAdminDashboard) return false;
			if (item.permission && !hasPermission(item.permission)) return false;
			return true;
		});
	}, [isMobile, canAccessAdminDashboard, hasPermission]);

	const positionClass = position === "fixed" ? "fixed top-0 left-0 right-0" : "sticky top-0";

	return (
		<header
			data-fit-inset="top"
			className={cn(
				"z-30 h-topnav bg-white border-b border-gray-100 flex items-center justify-between px-5",
				positionClass,
			)}
		>
			<OrgIdentity />

			<nav className="flex items-center gap-1.5">
				{visibleItems.map((item) => {
					const active = isItemActive(location.pathname, item.path);
					return (
						<Tooltip key={item.path}>
							<TooltipTrigger asChild>
								<button
									type="button"
									onClick={() => navigate(item.path)}
									className={cn(
										"cursor-pointer p-2.5 rounded-xl transition-colors",
										active
											? "text-pop-700 bg-pop-50"
											: "text-gray-400 hover:text-gray-600 hover:bg-gray-50",
									)}
									aria-label={item.label}
								>
									<item.icon className="w-6 h-6" />
								</button>
							</TooltipTrigger>
							<TooltipContent>{item.label}</TooltipContent>
						</Tooltip>
					);
				})}
			</nav>

			<div className="flex items-center gap-1.5">
				<div className="relative">
					<NotificationBell />
					<NotificationCenter />
				</div>
				<UserAvatarMenu />
			</div>
		</header>
	);
}

function OrgIdentity() {
	const { orgName } = useThemeContext();
	return (
		<div className="flex items-center gap-3 select-none" aria-label={orgName}>
			<OrgLogo size="md" />
			<span className="hidden md:inline text-base font-semibold text-foreground truncate max-w-[200px]">
				{orgName}
			</span>
		</div>
	);
}

function UserAvatarMenu() {
	const user = useAuthStore((state) => state.user);
	const guardedNavigate = useGuardedNavigate();
	const [open, setOpen] = useState(false);

	const handleLogout = async () => {
		// Signing out leaves the page, so unsaved map edits get the same ask.
		if (!(await confirmNavigation(LOGOUT_URL))) return;
		window.location.assign(LOGOUT_URL);
	};

	return (
		<div className="relative">
			<button
				type="button"
				onClick={() => setOpen(!open)}
				className="cursor-pointer flex items-center gap-2 px-2 py-1.5 rounded-xl hover:bg-gray-50 transition-colors"
				aria-label="Open user menu"
			>
				<UserAvatar
					name={user?.name}
					email={user?.email}
					avatar={user?.avatar}
					imageUrl={user?.profilePicture}
					size="lg"
				/>
				<ChevronDownIcon
					className={cn(
						"w-4 h-4 text-gray-400 transition-transform duration-150",
						open && "rotate-180",
					)}
				/>
			</button>

			{open && (
				<>
					{/* biome-ignore lint/a11y/useKeyWithClickEvents: backdrop dismiss */}
					<div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
					<div className="absolute right-0 top-full mt-2 w-64 bg-white rounded-2xl shadow-lg border border-gray-100 py-2 z-50">
						{user && (
							<div className="px-4 py-2 border-b border-gray-100">
								<p className="text-sm font-medium text-foreground truncate">
									{user.name || user.email}
								</p>
								<p className="text-xs text-gray-400">{user.roleName || "Member"}</p>
							</div>
						)}
						<div className="px-2 py-1 border-b border-gray-100">
							<button
								type="button"
								onClick={() => {
									setOpen(false);
									void guardedNavigate("/profile");
								}}
								className="cursor-pointer w-full flex items-center gap-3 px-3 py-2 text-sm text-foreground hover:bg-gray-50 rounded-lg transition-colors"
							>
								<UserIcon className="w-4 h-4" />
								<span>My Profile</span>
							</button>
						</div>
						<div className="px-2 py-1">
							<button
								type="button"
								onClick={() => {
									setOpen(false);
									handleLogout();
								}}
								className="cursor-pointer w-full flex items-center gap-3 px-3 py-2 text-sm text-foreground hover:bg-gray-50 rounded-lg transition-colors"
							>
								<LogoutIcon className="w-4 h-4" />
								<span>Sign Out</span>
							</button>
						</div>
					</div>
				</>
			)}
		</div>
	);
}
