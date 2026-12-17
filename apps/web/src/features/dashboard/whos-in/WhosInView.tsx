import { Button, Spinner } from "@/components";
import { EmptyState } from "@/components/feedback/EmptyState";
import { useDebounce } from "@/hooks";
import { ApiError, type WhosInScope, type WhosInUser } from "@/lib/api";
import { SearchX, Star, Users } from "lucide-react";
import { useMemo, useState } from "react";
import { SectionCard } from "../components/SectionCard";
import type { ViewMode } from "../store";
import { getVisiblePeriodRange } from "../utils";
import { StatusLegend } from "./components/StatusCellDot";
import { WhosInGrid } from "./components/WhosInGrid";
import { type WhosInSort, WhosInToolbar } from "./components/WhosInToolbar";
import { useFollowing, useWhosIn } from "./hooks";
import { formatLocalDate, todayLocal } from "./utils";

interface WhosInViewProps {
	viewMode: ViewMode;
	periodOffset: number;
	weekStartDay?: "sunday" | "monday";
}

/**
 * Who's In — contained team-presence module below the personal week/month
 * view. Rows = teammates, cells = per-day status dots; scoped by Following /
 * My Groups / Everyone with team + site filters.
 *
 * Renders nothing when the member directory is disabled for the org.
 */
export function WhosInView({ viewMode, periodOffset, weekStartDay = "monday" }: WhosInViewProps) {
	const [scope, setScope] = useState<WhosInScope>("everyone");
	const [groupId, setGroupId] = useState("");
	const [siteId, setSiteId] = useState("");
	const [search, setSearch] = useState("");
	const [sortBy, setSortBy] = useState<WhosInSort>("name");
	const debouncedSearch = useDebounce(search, 300);

	const { start, end } = useMemo(() => {
		const range = getVisiblePeriodRange(viewMode, periodOffset, weekStartDay);
		return { start: formatLocalDate(range.start), end: formatLocalDate(range.end) };
	}, [viewMode, periodOffset, weekStartDay]);

	const query = useWhosIn({
		start,
		end,
		scope,
		groupId: groupId || undefined,
		siteId: siteId || undefined,
		search: debouncedSearch || undefined,
	});

	const { toggleFollow } = useFollowing();

	const days = query.data?.pages[0]?.days ?? [];
	const summary = query.data?.pages[0]?.summary ?? null;
	const total = query.data?.pages[0]?.total ?? 0;

	const users = useMemo(() => {
		const all: WhosInUser[] = query.data?.pages.flatMap((page) => page.users) ?? [];
		const inOfficeDays = (user: WhosInUser) =>
			user.statuses.filter((s) => s.status === "in_office").length;

		const sorted = [...all];
		if (sortBy === "office_days") {
			sorted.sort((a, b) => inOfficeDays(b) - inOfficeDays(a));
		}
		// Followed teammates pin to the top (stable sort keeps the inner order)
		sorted.sort((a, b) => Number(b.isFollowed) - Number(a.isFollowed));
		return sorted;
	}, [query.data, sortBy]);

	const hasFilters = Boolean(debouncedSearch || groupId || siteId);
	const todayInRange = days.includes(todayLocal());

	// Directory disabled for this org — hide the whole module quietly
	if (query.error instanceof ApiError && query.error.status === 403) {
		return null;
	}

	return (
		<SectionCard
			icon={Users}
			title="Who's In"
			subtitle="See when teammates plan to be in the office"
			data-testid="whos-in-section"
			actions={
				todayInRange && summary ? (
					<span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-orange-100 text-orange-700 text-xs font-medium">
						<span className="w-2 h-2 rounded-full bg-orange-500" aria-hidden="true" />
						{summary.inOfficeToday} in office today
					</span>
				) : undefined
			}
		>
			<div className="px-5 py-3 border-b border-gray-100">
				<WhosInToolbar
					scope={scope}
					onScopeChange={setScope}
					search={search}
					onSearchChange={setSearch}
					groupId={groupId}
					onGroupIdChange={setGroupId}
					siteId={siteId}
					onSiteIdChange={setSiteId}
					sortBy={sortBy}
					onSortByChange={setSortBy}
				/>
			</div>

			{query.isLoading ? (
				<div className="flex items-center justify-center py-12">
					<Spinner size="lg" />
				</div>
			) : users.length === 0 ? (
				scope === "following" && !hasFilters ? (
					<EmptyState
						compact
						icon={Star}
						title="You're not following anyone yet"
						description="Tap the star next to a teammate to see their week here."
					/>
				) : hasFilters ? (
					<EmptyState
						compact
						icon={SearchX}
						title="No teammates match these filters"
						description="Try a different team, site, or search."
					/>
				) : (
					<EmptyState
						compact
						icon={Users}
						title="No teammates to show"
						description="Active teammates will appear here with their weekly plans."
					/>
				)
			) : (
				<>
					{/* key remount replays the pop-in when the scope pill changes */}
					<div key={scope} className="tab-pop-in">
						<WhosInGrid
							days={days}
							users={users}
							viewMode={viewMode}
							weekStartDay={weekStartDay}
							onToggleFollow={toggleFollow}
						/>
					</div>

					{/* Quiet footer: load more (when paginated) + color legend */}
					<div className="flex flex-wrap items-center justify-between gap-2 px-5 py-2.5 border-t border-gray-100">
						{query.hasNextPage ? (
							<Button
								variant="outline"
								size="sm"
								onClick={() => query.fetchNextPage()}
								disabled={query.isFetchingNextPage}
							>
								{query.isFetchingNextPage ? "Loading…" : `Load more (${users.length} of ${total})`}
							</Button>
						) : (
							<span className="text-xs text-muted-foreground">
								{users.length} teammate{users.length === 1 ? "" : "s"}
							</span>
						)}
						<StatusLegend />
					</div>
				</>
			)}
		</SectionCard>
	);
}
