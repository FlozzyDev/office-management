import { Button } from "@/components";
import { StarIcon } from "@/components/icons";
import { placesApi, spacesApi } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { useQuery } from "@tanstack/react-query";
import { useMemo } from "react";
import { useUserFavorites } from "../../dashboard/hooks";

/**
 * Favorite Map section for user profile
 *
 * Lets the user pin a favorite floor (within their default building) and
 * optionally a favorite space on that floor for one-click access.
 */
export function ProfileFavoritesSection() {
	const { favorites, updateFavorites, isUpdating } = useUserFavorites();
	const { user: authUser } = useAuthStore();
	const assignedBuildingId = authUser?.assignedBuildingId ?? null;

	const { data: places = [] } = useQuery({
		queryKey: ["places"],
		queryFn: placesApi.list,
	});

	const { data: spaces = [] } = useQuery({
		queryKey: ["spaces"],
		queryFn: spacesApi.list,
	});

	// Floors are scoped to the user's default building so the dropdown only
	// shows maps that are actually relevant to where they work.
	const floors = useMemo(
		() =>
			assignedBuildingId
				? places.filter((p) => p.type === "Floor" && p.parent_id === assignedBuildingId)
				: [],
		[places, assignedBuildingId],
	);

	const spacesForFloor = useMemo(
		() => (favorites.placeId ? spaces.filter((s) => s.place_id === favorites.placeId) : []),
		[spaces, favorites.placeId],
	);

	const handlePlaceChange = (placeId: string) => {
		// Drop the favorite space when the floor changes — it's no longer valid.
		const newSpaceId = spaces.find((s) => s._id === favorites.spaceId && s.place_id === placeId)
			? favorites.spaceId
			: undefined;

		updateFavorites({
			placeId: placeId || undefined,
			spaceId: newSpaceId,
		});
	};

	const handleSpaceChange = (spaceId: string) => {
		updateFavorites({
			...favorites,
			spaceId: spaceId || undefined,
		});
	};

	const handleClearFavorites = () => {
		updateFavorites({ placeId: undefined, spaceId: undefined });
	};

	const currentFloorName = favorites.placeId
		? floors.find((f) => f._id === favorites.placeId)?.name
		: null;
	const currentSpaceName = favorites.spaceId
		? spacesForFloor.find((s) => s._id === favorites.spaceId)?.label ||
			spacesForFloor.find((s) => s._id === favorites.spaceId)?.name
		: null;

	return (
		<div className="bg-card border border-border rounded-xl p-6">
			<div className="flex items-center gap-2 mb-4">
				<StarIcon filled className="w-5 h-5 text-orange-500" />
				<div>
					<h3 className="text-sm font-semibold text-foreground">Favorite Map</h3>
					<p className="text-xs text-muted-foreground mt-0.5">
						Quick access to your preferred floor and space
					</p>
				</div>
			</div>

			{(currentFloorName || currentSpaceName) && (
				<div className="mb-4 p-3 bg-orange-50 rounded-lg border border-orange-200">
					<div className="flex items-center justify-between">
						<div>
							<p className="text-sm font-medium text-orange-700">
								{currentSpaceName ? `${currentSpaceName} on ${currentFloorName}` : currentFloorName}
							</p>
							<p className="text-xs text-orange-700 mt-0.5">Current favorite</p>
						</div>
						<Button
							variant="ghost"
							size="sm"
							onClick={handleClearFavorites}
							disabled={isUpdating}
							className="text-orange-700 hover:text-orange-700"
						>
							Clear
						</Button>
					</div>
				</div>
			)}

			<div className="space-y-4">
				<div>
					<label
						htmlFor="favorite-floor"
						className="block text-xs font-medium text-muted-foreground mb-1.5"
					>
						Favorite Floor
					</label>
					<select
						id="favorite-floor"
						value={favorites.placeId ?? ""}
						onChange={(e) => handlePlaceChange(e.target.value)}
						disabled={isUpdating || !assignedBuildingId || floors.length === 0}
						className="w-full px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 disabled:opacity-50"
					>
						<option value="">Select a floor...</option>
						{floors.map((floor) => (
							<option key={floor._id} value={floor._id}>
								{floor.name}
							</option>
						))}
					</select>
					{!assignedBuildingId && (
						<p className="text-xs text-muted-foreground mt-1">
							Set a default building first to pick a favorite floor.
						</p>
					)}
					{assignedBuildingId && floors.length === 0 && (
						<p className="text-xs text-muted-foreground mt-1">
							Your default building has no floors yet.
						</p>
					)}
				</div>

				<div>
					<label
						htmlFor="favorite-space"
						className="block text-xs font-medium text-muted-foreground mb-1.5"
					>
						Favorite Space (Optional)
					</label>
					<select
						id="favorite-space"
						value={favorites.spaceId ?? ""}
						onChange={(e) => handleSpaceChange(e.target.value)}
						disabled={isUpdating || !favorites.placeId}
						className="w-full px-3 py-2 text-sm bg-background border border-border rounded-lg focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 disabled:opacity-50"
					>
						<option value="">Select a space...</option>
						{spacesForFloor.map((space) => (
							<option key={space._id} value={space._id}>
								{space.label || space.name}
							</option>
						))}
					</select>
					{!favorites.placeId && (
						<p className="text-xs text-muted-foreground mt-1">
							Pick a favorite floor first to choose a space.
						</p>
					)}
				</div>
			</div>
		</div>
	);
}
