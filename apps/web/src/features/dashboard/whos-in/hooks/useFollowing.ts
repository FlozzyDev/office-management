import { type WhosInResponse, followingApi } from "@/lib/api";
import { type InfiniteData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";

/**
 * The current user's Following list, with optimistic follow/unfollow that
 * patches every cached Who's In page so stars flip instantly.
 */
export function useFollowing() {
	const queryClient = useQueryClient();

	const { data } = useQuery({
		queryKey: ["me", "following"],
		queryFn: followingApi.get,
		staleTime: 5 * 60 * 1000,
		gcTime: 10 * 60 * 1000,
	});

	const mutation = useMutation({
		mutationFn: ({ userId, follow }: { userId: string; follow: boolean }) =>
			follow ? followingApi.follow(userId) : followingApi.unfollow(userId),
		onMutate: async ({ userId, follow }) => {
			// Optimistically flip isFollowed in every cached Who's In page
			queryClient.setQueriesData<InfiniteData<WhosInResponse>>({ queryKey: ["whos-in"] }, (old) => {
				if (!old) return old;
				return {
					...old,
					pages: old.pages.map((page) => ({
						...page,
						users: page.users.map((user) =>
							user.userId === userId ? { ...user, isFollowed: follow } : user,
						),
					})),
				};
			});
		},
		onSettled: () => {
			queryClient.invalidateQueries({ queryKey: ["me", "following"] });
			queryClient.invalidateQueries({ queryKey: ["whos-in"] });
		},
	});

	return {
		followedUserIds: data?.followedUserIds ?? [],
		toggleFollow: (userId: string, follow: boolean) => mutation.mutate({ userId, follow }),
		isToggling: mutation.isPending,
	};
}
