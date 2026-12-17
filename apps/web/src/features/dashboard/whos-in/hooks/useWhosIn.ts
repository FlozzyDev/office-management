import { type WhosInParams, whosInApi } from "@/lib/api";
import { useInfiniteQuery } from "@tanstack/react-query";

/**
 * Who's In roster + resolved statuses for a date range.
 * Cursor-paginated ("Load more") via useInfiniteQuery; most orgs fit one page.
 */
export function useWhosIn(params: Omit<WhosInParams, "cursor" | "limit">, enabled = true) {
	return useInfiniteQuery({
		queryKey: [
			"whos-in",
			params.start,
			params.end,
			params.scope ?? "everyone",
			params.groupId ?? null,
			params.siteId ?? null,
			params.search ?? "",
		],
		queryFn: ({ pageParam }) => whosInApi.get({ ...params, cursor: pageParam }),
		initialPageParam: undefined as string | undefined,
		getNextPageParam: (lastPage) => lastPage.nextCursor ?? undefined,
		enabled,
		staleTime: 2 * 60 * 1000,
		gcTime: 10 * 60 * 1000,
	});
}
