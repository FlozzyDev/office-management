import { usePlaces } from "@/hooks/usePlaces";
import { useUserFavorites } from "./useUserFavorites";

/**
 * Resolve the user's EFFECTIVE favorite floor ("favorite map"):
 *
 *   1. The explicitly starred favorite floor, when set.
 *   2. Otherwise, when the org has exactly 1 site + 1 building + 1 floor,
 *      that sole floor — there's nothing else to pick, so every user gets
 *      it as their default without having to star anything.
 *   3. Otherwise undefined (callers fall back to /maps, the tree view).
 *
 * The single-floor default is a RESOLUTION RULE, not persisted — favorites
 * in the database only ever contain what the user explicitly starred, so
 * the MapsPage star still reflects (and can clear) only explicit choices.
 */
export function useEffectiveFavoriteFloor(): {
	effectiveFloorId: string | undefined;
	/** True when the floor came from an explicit favorite, not the single-floor default */
	isExplicit: boolean;
} {
	const { favorites } = useUserFavorites();
	const { sites, buildings, floors } = usePlaces();

	if (favorites.placeId) {
		return { effectiveFloorId: favorites.placeId, isExplicit: true };
	}

	const isSingleFloorOrg = sites.length === 1 && buildings.length === 1 && floors.length === 1;
	if (isSingleFloorOrg) {
		return { effectiveFloorId: floors[0]?._id, isExplicit: false };
	}

	return { effectiveFloorId: undefined, isExplicit: false };
}
