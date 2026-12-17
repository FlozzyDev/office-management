import { TabButtons } from "@/components";
import { BuildingIcon, ChevronLeftIcon, ChevronRightIcon, SiteIcon } from "@/components/icons";
import { Loader2 } from "lucide-react";
import { useMemo } from "react";
import { Link } from "react-router-dom";
import type { ViewMode } from "../store";
import { MAX_PERIOD_OFFSET } from "../utils";

const VIEW_MODE_OPTIONS: { value: ViewMode; label: string }[] = [
	{ value: "week", label: "Week" },
	{ value: "month", label: "Month" },
];

interface FavoriteInfo {
	placeId?: string;
	placeName?: string;
	spaceId?: string;
	spaceName?: string;
}

interface DashboardHeaderProps {
	viewMode: ViewMode;
	onViewModeChange: (mode: ViewMode) => void;
	/** Offset for week/month navigation (0 = current, -1 = previous, +1 = next) */
	periodOffset: number;
	onPeriodOffsetChange: (offset: number) => void;
	/** Whether the reservations query is currently fetching (including background refetches) */
	isFetching?: boolean;
	favorites?: FavoriteInfo;
	/** First name for the greeting ("Good morning, Sarah") */
	userName?: string;
	/** Mobile: no month view — hides the week/month toggle */
	weekOnly?: boolean;
}

/** Time-of-day greeting for the header */
function getGreeting(): string {
	const hour = new Date().getHours();
	if (hour < 12) return "Good morning";
	if (hour < 17) return "Good afternoon";
	return "Good evening";
}

/**
 * Dashboard header with title, favorites quick links, period navigation, and week/month toggle
 */
export function DashboardHeader({
	viewMode,
	onViewModeChange,
	periodOffset,
	onPeriodOffsetChange,
	isFetching = false,
	favorites,
	userName,
	weekOnly = false,
}: DashboardHeaderProps) {
	const hasPlace = favorites?.placeId && favorites?.placeName;
	const hasSpace = favorites?.spaceId && favorites?.spaceName;

	const maxOffset = MAX_PERIOD_OFFSET[viewMode];
	const isPrevDisabled = periodOffset <= -maxOffset;
	const isNextDisabled = periodOffset >= maxOffset;

	// Calculate date range label based on view mode and offset
	const { dateRangeLabel, isCurrentPeriod } = useMemo(() => {
		const now = new Date();

		if (viewMode === "week") {
			// Get start of the week with offset
			const startDate = new Date(now);
			startDate.setDate(startDate.getDate() + periodOffset * 7);
			// Go to start of week (Sunday)
			const dayOfWeek = startDate.getDay();
			startDate.setDate(startDate.getDate() - dayOfWeek);

			const endDate = new Date(startDate);
			endDate.setDate(endDate.getDate() + 6);

			const label = `${formatShortDate(startDate)} - ${formatShortDate(endDate)}`;
			const isCurrent = periodOffset === 0;

			return { dateRangeLabel: label, isCurrentPeriod: isCurrent };
		}
		// Month view
		const targetDate = new Date(now);
		targetDate.setMonth(targetDate.getMonth() + periodOffset);

		const label = targetDate.toLocaleDateString("en-US", {
			month: "long",
			year: "numeric",
		});
		const isCurrent = periodOffset === 0;

		return { dateRangeLabel: label, isCurrentPeriod: isCurrent };
	}, [viewMode, periodOffset]);

	const handlePrevious = () => {
		if (!isPrevDisabled) {
			onPeriodOffsetChange(periodOffset - 1);
		}
	};

	const handleNext = () => {
		if (!isNextDisabled) {
			onPeriodOffsetChange(periodOffset + 1);
		}
	};

	const handleGoToToday = () => {
		onPeriodOffsetChange(0);
	};

	return (
		<div className="flex flex-wrap items-center justify-between gap-y-2 px-6 max-sm:px-4 py-4 border-b border-border bg-card">
			<div className="flex flex-wrap items-center gap-4 gap-y-2">
				<div>
					<h1 data-testid="dashboard-greeting" className="text-xl font-semibold text-foreground">
						{userName ? `${getGreeting()}, ${userName}` : getGreeting()}
					</h1>
					<p className="text-xs text-muted-foreground mt-0.5">
						{new Date().toLocaleDateString("en-US", {
							weekday: "long",
							month: "long",
							day: "numeric",
						})}
					</p>
				</div>

				{/* Period Navigation */}
				<div className="flex items-center gap-2">
					<button
						type="button"
						onClick={handlePrevious}
						disabled={isPrevDisabled}
						className={`p-1.5 rounded-lg transition-colors ${
							isPrevDisabled
								? "text-muted-foreground/30 cursor-not-allowed"
								: "hover:bg-muted text-muted-foreground hover:text-foreground"
						}`}
						title={`Previous ${viewMode}`}
					>
						<ChevronLeftIcon className="w-4 h-4" />
					</button>

					<span className="text-sm text-muted-foreground min-w-[150px] text-center inline-flex items-center justify-center gap-1.5">
						{dateRangeLabel}
						{isFetching && (
							<Loader2
								className="w-3.5 h-3.5 animate-spin text-muted-foreground/60"
								aria-label="Loading"
							/>
						)}
					</span>

					<button
						type="button"
						onClick={handleNext}
						disabled={isNextDisabled}
						className={`p-1.5 rounded-lg transition-colors ${
							isNextDisabled
								? "text-muted-foreground/30 cursor-not-allowed"
								: "hover:bg-muted text-muted-foreground hover:text-foreground"
						}`}
						title={`Next ${viewMode}`}
					>
						<ChevronRightIcon className="w-4 h-4" />
					</button>

					{/* THIS WEEK / THIS MONTH badge */}
					{isCurrentPeriod ? (
						<span className="px-2.5 py-1 text-xs font-bold rounded-full bg-pop-500 text-white uppercase tracking-wide">
							This {viewMode === "week" ? "Week" : "Month"}
						</span>
					) : (
						<button
							type="button"
							onClick={handleGoToToday}
							className="px-2.5 py-1 text-xs font-medium rounded-full bg-muted text-muted-foreground hover:bg-muted/80 transition-colors"
						>
							Today
						</button>
					)}
				</div>
			</div>

			{/* Favorites Quick Links - only show when favorites exist (desktop) */}
			{(hasPlace || hasSpace) && (
				<div className="max-sm:hidden flex items-center gap-3">
					{hasPlace && (
						<Link
							to={`/maps/${favorites.placeId}`}
							className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-primary-700 bg-primary-50 hover:bg-primary-100 rounded-full transition-colors"
						>
							<SiteIcon className="w-4 h-4" />
							<span className="text-primary-500">Favorite Map:</span>
							{favorites.placeName}
						</Link>
					)}

					{hasSpace && (
						<Link
							to={`/maps/${favorites.placeId}?highlight=${favorites.spaceId}`}
							className="inline-flex items-center gap-1.5 px-3 py-1.5 text-sm font-medium text-primary-700 bg-primary-50 hover:bg-primary-100 rounded-full transition-colors"
						>
							<BuildingIcon className="w-4 h-4" />
							<span className="text-primary-500">Favorite Space:</span>
							{favorites.spaceName}
						</Link>
					)}
				</div>
			)}

			{!weekOnly && (
				<TabButtons<ViewMode>
					options={VIEW_MODE_OPTIONS}
					activeTab={viewMode}
					onChange={onViewModeChange}
				/>
			)}
		</div>
	);
}

/**
 * Format date as short string (e.g., "Jan 11")
 */
function formatShortDate(date: Date): string {
	return date.toLocaleDateString("en-US", {
		month: "short",
		day: "numeric",
	});
}
