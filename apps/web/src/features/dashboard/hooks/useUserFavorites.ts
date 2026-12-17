import { type UserFavorites, userFavoritesApi } from "@/lib/api";
import { useAuthStore } from "@/lib/store";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/**
 * Hook for managing user favorites (favorite place and space)
 *
 * @returns Object with favorites data, update function, and loading states
 */
export function useUserFavorites() {
	const queryClient = useQueryClient();
	// Include current user ID in query key so a different user gets fresh data
	const currentUserId = useAuthStore((state) => state.user?.id);

	// Query for current favorites
	const {
		data: favorites,
		isLoading,
		error,
	} = useQuery({
		queryKey: ["user-favorites", currentUserId],
		queryFn: userFavoritesApi.get,
		// Only fetch when we have a user
		enabled: !!currentUserId,
	});

	// Mutation to update favorites
	const updateMutation = useMutation({
		mutationFn: userFavoritesApi.update,
		onSuccess: (newFavorites) => {
			// Update the cache with the new favorites
			queryClient.setQueryData(["user-favorites", currentUserId], newFavorites);
		},
	});

	return {
		/** Current favorites (may be undefined while loading) */
		favorites: favorites ?? {},
		/** Whether favorites are currently loading */
		isLoading,
		/** Any error that occurred while fetching */
		error,
		/** Update favorites */
		updateFavorites: (newFavorites: UserFavorites) => updateMutation.mutateAsync(newFavorites),
		/** Whether an update is in progress */
		isUpdating: updateMutation.isPending,
	};
}
