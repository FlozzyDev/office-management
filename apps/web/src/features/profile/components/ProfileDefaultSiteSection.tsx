import { profileApi, placesApi } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";

/**
 * Default Location section for user profile
 *
 * Lets the user pick a default site (timezone + working hours context) and a
 * default building within that site (initial map view). New members get both
 * auto-assigned to the first site/building when they're invited; this card is
 * the only place to change those assignments after the fact.
 */
export function ProfileDefaultSiteSection() {
	const { user: authUser } = useAuthStore();
	const setUser = useAuthStore((state) => state.setUser);
	const [isSavingSite, setIsSavingSite] = useState(false);
	const [isSavingBuilding, setIsSavingBuilding] = useState(false);

	const { data: places = [], isLoading: isLoadingPlaces } = useQuery({
		queryKey: ["places"],
		queryFn: placesApi.list,
	});

	const sites = useMemo(() => places.filter((p) => p.type === "Site"), [places]);

	const currentSiteId = authUser?.assignedSiteId ?? null;
	const currentBuildingId = authUser?.assignedBuildingId ?? null;
	const currentSite = currentSiteId ? sites.find((s) => s._id === currentSiteId) : null;

	const buildingsForCurrentSite = useMemo(
		() =>
			currentSiteId
				? places.filter((p) => p.type === "Building" && p.parent_id === currentSiteId)
				: [],
		[places, currentSiteId],
	);

	const currentBuilding = currentBuildingId
		? buildingsForCurrentSite.find((b) => b._id === currentBuildingId)
		: null;

	const handleSiteChange = async (siteId: string) => {
		const newSiteId = siteId || null;
		setIsSavingSite(true);
		try {
			await profileApi.update({ assignedSiteId: newSiteId });

			// Pick a sensible building default for the new site — first building
			// under it, or null if the new site has none. Saves a follow-up click.
			const buildingsForNewSite = newSiteId
				? places.filter((p) => p.type === "Building" && p.parent_id === newSiteId)
				: [];
			const nextBuildingId = buildingsForNewSite[0]?._id ?? null;

			if (nextBuildingId !== currentBuildingId) {
				await profileApi.update({ assignedBuildingId: nextBuildingId });
			}

			if (authUser) {
				setUser({
					...authUser,
					assignedSiteId: newSiteId ?? undefined,
					assignedBuildingId: nextBuildingId ?? undefined,
				});
			}

			toast.success(
				newSiteId
					? `Default site set to ${sites.find((s) => s._id === newSiteId)?.name}`
					: "Default site cleared",
			);
		} catch {
			toast.error("Failed to save default site");
		} finally {
			setIsSavingSite(false);
		}
	};

	const handleBuildingChange = async (buildingId: string) => {
		const newBuildingId = buildingId || null;
		setIsSavingBuilding(true);
		try {
			await profileApi.update({ assignedBuildingId: newBuildingId });
			if (authUser) {
				setUser({
					...authUser,
					assignedBuildingId: newBuildingId ?? undefined,
				});
			}
			toast.success(
				newBuildingId
					? `Default building set to ${
							buildingsForCurrentSite.find((b) => b._id === newBuildingId)?.name
						}`
					: "Default building cleared",
			);
		} catch {
			toast.error("Failed to save default building");
		} finally {
			setIsSavingBuilding(false);
		}
	};

	if (isLoadingPlaces) {
		return (
			<div className="bg-card border border-border rounded-xl p-6">
				<div className="animate-pulse">
					<div className="h-4 w-24 bg-muted rounded mb-4" />
					<div className="h-10 bg-muted rounded" />
				</div>
			</div>
		);
	}

	if (sites.length === 0) {
		return null;
	}

	return (
		<div className="bg-card border border-border rounded-xl p-6">
			<div className="flex items-center gap-2 mb-4">
				<svg
					className="w-5 h-5 text-blue-500"
					fill="none"
					viewBox="0 0 24 24"
					stroke="currentColor"
					aria-hidden="true"
				>
					<path
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth={2}
						d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"
					/>
					<path
						strokeLinecap="round"
						strokeLinejoin="round"
						strokeWidth={2}
						d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"
					/>
				</svg>
				<div>
					<h3 className="text-sm font-semibold text-foreground">Default Location</h3>
					<p className="text-xs text-muted-foreground mt-0.5">
						Your default site sets your timezone and working hours; your default building is the map
						you land on first.
					</p>
				</div>
			</div>

			{(currentSite || currentBuilding) && (
				<div className="mb-4 p-3 bg-blue-50 rounded-lg border border-blue-200">
					<p className="text-sm font-medium text-blue-900">
						{currentBuilding && currentSite
							? `${currentBuilding.name} · ${currentSite.name}`
							: (currentSite?.name ?? currentBuilding?.name)}
					</p>
					{currentSite?.working_hours_config && (
						<p className="text-xs text-blue-700 mt-0.5">
							{currentSite.working_hours_config.timezone}
						</p>
					)}
				</div>
			)}

			<div className="space-y-4">
				<div>
					<label
						htmlFor="default-site"
						className="block text-xs font-medium text-muted-foreground mb-1.5"
					>
						Default Site
					</label>
					<select
						id="default-site"
						value={currentSiteId ?? ""}
						onChange={(e) => handleSiteChange(e.target.value)}
						disabled={isSavingSite}
						className={cn(
							"w-full px-3 py-2 text-sm bg-background border border-border rounded-lg",
							"focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500",
							"disabled:opacity-50",
						)}
					>
						<option value="">No default site</option>
						{sites.map((site) => (
							<option key={site._id} value={site._id}>
								{site.name}
								{site.working_hours_config?.timezone
									? ` (${site.working_hours_config.timezone})`
									: ""}
							</option>
						))}
					</select>
				</div>

				<div>
					<label
						htmlFor="default-building"
						className="block text-xs font-medium text-muted-foreground mb-1.5"
					>
						Default Building
					</label>
					<select
						id="default-building"
						value={currentBuildingId ?? ""}
						onChange={(e) => handleBuildingChange(e.target.value)}
						disabled={isSavingBuilding || !currentSiteId || buildingsForCurrentSite.length === 0}
						className={cn(
							"w-full px-3 py-2 text-sm bg-background border border-border rounded-lg",
							"focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500",
							"disabled:opacity-50",
						)}
					>
						<option value="">No default building</option>
						{buildingsForCurrentSite.map((building) => (
							<option key={building._id} value={building._id}>
								{building.name}
							</option>
						))}
					</select>
					{!currentSiteId && (
						<p className="text-xs text-muted-foreground mt-1">
							Pick a default site first to choose a building.
						</p>
					)}
					{currentSiteId && buildingsForCurrentSite.length === 0 && (
						<p className="text-xs text-muted-foreground mt-1">This site has no buildings yet.</p>
					)}
				</div>
			</div>
		</div>
	);
}
