import { Button } from "@/components";
import { BellIcon } from "@/components/icons/ui-icons";
import { BuildingIcon, UserIcon } from "@/components/icons/navigation-icons";
import { type CurrentUser, meApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { NotificationPreferencesSection } from "./NotificationPreferencesSection";
import {
	ProfileAccountInfoCard,
	ProfileDefaultSiteSection,
	ProfileFavoritesSection,
	ProfileHeroCard,
	ProfileStatusDefaultsSection,
	ProfileWeekStartCard,
} from "./components";

type ProfileTab = "profile" | "workspace" | "notifications";

const TABS: Array<{
	value: ProfileTab;
	label: string;
	Icon: React.ComponentType<{ className?: string }>;
}> = [
	{ value: "profile", label: "Profile", Icon: UserIcon },
	{ value: "workspace", label: "Workspace", Icon: BuildingIcon },
	{ value: "notifications", label: "Notifications", Icon: BellIcon },
];

export function MyProfilePage() {
	const queryClient = useQueryClient();
	const [tab, setTab] = useState<ProfileTab>("profile");

	const {
		data: profile,
		isLoading,
		error,
	} = useQuery({
		queryKey: ["profile"],
		queryFn: meApi.get,
	});

	if (isLoading) {
		return (
			<div className="flex items-center justify-center min-h-[400px]">
				<div className="animate-spin rounded-full h-8 w-8 border-b-2 border-primary" />
			</div>
		);
	}

	if (error || !profile) {
		return (
			<div className="flex items-center justify-center min-h-[400px]">
				<div className="text-center">
					<p className="text-muted-foreground">Failed to load profile</p>
					<Button
						variant="outline"
						className="mt-4"
						onClick={() => queryClient.invalidateQueries({ queryKey: ["profile"] })}
					>
						Retry
					</Button>
				</div>
			</div>
		);
	}

	return (
		<div className="min-h-screen bg-muted/30">
			<div className="max-w-5xl mx-auto px-4 py-8">
				<header className="mb-6">
					<h1 className="text-2xl font-bold text-foreground">My Profile</h1>
					<p className="text-muted-foreground mt-1">Your settings, your space, your way.</p>
				</header>

				<TabNav tab={tab} onChange={setTab} />

				<div className="mt-6 grid grid-cols-1 lg:grid-cols-2 gap-5 items-start">
					{tab === "profile" && <ProfileTab profile={profile} />}
					{tab === "workspace" && <WorkspaceTab />}
					{tab === "notifications" && <NotificationsTab />}
				</div>
			</div>
		</div>
	);
}

// ============================================================================
// Tab nav
// ============================================================================

function TabNav({
	tab,
	onChange,
}: {
	tab: ProfileTab;
	onChange: (next: ProfileTab) => void;
}) {
	return (
		<div
			role="tablist"
			aria-label="Profile sections"
			className="inline-flex items-center gap-1 p-1 bg-muted rounded-2xl"
		>
			{TABS.map(({ value, label, Icon }) => {
				const active = tab === value;
				return (
					<button
						key={value}
						type="button"
						role="tab"
						aria-selected={active}
						onClick={() => onChange(value)}
						className={cn(
							"cursor-pointer flex items-center gap-2 px-4 py-2 text-sm font-medium rounded-xl transition-colors",
							active
								? "bg-card text-foreground shadow-sm"
								: "text-muted-foreground hover:text-foreground",
						)}
					>
						<Icon className="w-4 h-4" />
						{label}
					</button>
				);
			})}
		</div>
	);
}

// ============================================================================
// Tab content
// ============================================================================

function ProfileTab({ profile }: { profile: CurrentUser }) {
	return (
		<>
			<div className="lg:col-span-2">
				<ProfileHeroCard profile={profile} />
			</div>
			<div className="lg:col-span-2">
				<ProfileAccountInfoCard email={profile.email} createdAt={profile.createdAt} />
			</div>
		</>
	);
}

function WorkspaceTab() {
	return (
		<>
			<ProfileDefaultSiteSection />
			<ProfileFavoritesSection />
			<div className="lg:col-span-2">
				<ProfileStatusDefaultsSection />
			</div>
			<div className="lg:col-span-2">
				<ProfileWeekStartCard />
			</div>
		</>
	);
}

function NotificationsTab() {
	return (
		<div className="lg:col-span-2">
			<NotificationPreferencesSection />
		</div>
	);
}
