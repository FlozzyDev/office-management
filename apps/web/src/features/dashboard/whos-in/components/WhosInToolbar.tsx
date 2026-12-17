import { TabButtons } from "@/components";
import { usePlaces } from "@/hooks/usePlaces";
import { useUserGroups } from "@/hooks/useUserGroups";
import type { WhosInScope } from "@/lib/api";
import { Search } from "lucide-react";
import { useMemo } from "react";

const SCOPE_OPTIONS: { value: WhosInScope; label: string }[] = [
	{ value: "everyone", label: "Everyone" },
	{ value: "my_groups", label: "My Groups" },
	{ value: "following", label: "Following" },
];

export type WhosInSort = "name" | "office_days";

interface WhosInToolbarProps {
	scope: WhosInScope;
	onScopeChange: (scope: WhosInScope) => void;
	search: string;
	onSearchChange: (search: string) => void;
	groupId: string;
	onGroupIdChange: (groupId: string) => void;
	siteId: string;
	onSiteIdChange: (siteId: string) => void;
	sortBy: WhosInSort;
	onSortByChange: (sort: WhosInSort) => void;
}

const selectClass =
	"h-9 rounded-xl border border-border bg-card px-3 text-sm text-foreground outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all";

/**
 * One toolbar row inside the Who's In card: scope pills left,
 * search + team/site filters + sort right.
 */
export function WhosInToolbar({
	scope,
	onScopeChange,
	search,
	onSearchChange,
	groupId,
	onGroupIdChange,
	siteId,
	onSiteIdChange,
	sortBy,
	onSortByChange,
}: WhosInToolbarProps) {
	const { userGroups } = useUserGroups();
	const { places } = usePlaces();

	const sites = useMemo(() => places.filter((place) => place.type === "Site"), [places]);

	return (
		<div className="flex flex-wrap items-center justify-between gap-3">
			<TabButtons<WhosInScope> options={SCOPE_OPTIONS} activeTab={scope} onChange={onScopeChange} />

			<div className="flex flex-wrap items-center gap-2">
				<div className="relative">
					<Search
						className="absolute left-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-muted-foreground"
						aria-hidden="true"
					/>
					<input
						type="search"
						value={search}
						onChange={(e) => onSearchChange(e.target.value)}
						placeholder="Search teammates"
						aria-label="Search teammates"
						className="h-9 w-48 rounded-xl border border-border bg-card pl-8 pr-3 text-sm outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all"
					/>
				</div>

				{userGroups.length > 0 && (
					<select
						value={groupId}
						onChange={(e) => onGroupIdChange(e.target.value)}
						aria-label="Filter by team"
						className={selectClass}
					>
						<option value="">All teams</option>
						{userGroups.map((group) => (
							<option key={group._id} value={group._id}>
								{group.name}
							</option>
						))}
					</select>
				)}

				{/* Site filter only matters for multi-site orgs */}
				{sites.length > 1 && (
					<select
						value={siteId}
						onChange={(e) => onSiteIdChange(e.target.value)}
						aria-label="Filter by site"
						className={selectClass}
					>
						<option value="">All sites</option>
						{sites.map((site) => (
							<option key={site._id} value={site._id}>
								{site.name}
							</option>
						))}
					</select>
				)}

				<select
					value={sortBy}
					onChange={(e) => onSortByChange(e.target.value as WhosInSort)}
					aria-label="Sort"
					className={selectClass}
				>
					<option value="name">Sort: Name</option>
					<option value="office_days">Sort: Office days</option>
				</select>
			</div>
		</div>
	);
}
