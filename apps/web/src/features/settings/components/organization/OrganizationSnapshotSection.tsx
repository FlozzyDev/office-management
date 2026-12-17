import { UsersIcon } from "@/components/icons/navigation-icons";
import { type OrganizationStats, settingsApi } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";

interface SnapshotField {
	key: keyof OrganizationStats;
	label: string;
	iconSrc?: string;
	iconNode?: React.ReactNode;
}

const STATS_FIELDS: SnapshotField[] = [
	{ key: "sites", label: "Sites", iconSrc: "/icons/site_icon.png" },
	{ key: "buildings", label: "Buildings", iconSrc: "/icons/building_icon.png" },
	{ key: "floorplans", label: "Floorplans", iconSrc: "/icons/map_icon.png" },
	{ key: "spaces", label: "Total Spaces", iconSrc: "/icons/space_icon.png" },
	{
		key: "activeUsers",
		label: "Active Users",
		iconNode: <UsersIcon className="w-6 h-6 text-pop-700" />,
	},
];

export function OrganizationSnapshotSection() {
	const { data: stats } = useQuery<OrganizationStats>({
		queryKey: ["organization-stats"],
		queryFn: settingsApi.getStats,
		staleTime: 30 * 60 * 1000,
		gcTime: 60 * 60 * 1000,
	});

	return (
		<div>
			<h3 className="text-base font-semibold text-foreground mb-1">Organization Snapshot</h3>
			<p className="text-sm text-muted-foreground mb-4">
				A snapshot of your organization's current usage.
			</p>
			<div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-4">
				{STATS_FIELDS.map(({ key, label, iconSrc, iconNode }) => (
					<div key={key} className="rounded-2xl border border-gray-100 bg-card p-4 text-center">
						{stats ? (
							<p className="text-2xl font-bold text-foreground">{stats[key]}</p>
						) : (
							<div className="h-8 w-12 bg-gray-200 rounded mx-auto mb-2 animate-pulse" />
						)}
						<div className="mt-1 flex items-center justify-center gap-1.5 text-sm text-muted-foreground">
							{iconSrc ? <img src={iconSrc} alt="" className="w-6 h-6 object-contain" /> : iconNode}
							<span>{label}</span>
						</div>
					</div>
				))}
			</div>
		</div>
	);
}
