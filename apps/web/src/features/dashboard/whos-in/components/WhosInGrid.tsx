import type { WhosInUser } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Star } from "lucide-react";
import type { ViewMode } from "../../store";
import { chunkIntoWeeks, formatDayHeader, formatWeekLabel, todayLocal } from "../utils";
import { StatusCellDot } from "./StatusCellDot";
import { WhosInUserCell } from "./WhosInUserCell";

interface WhosInGridProps {
	days: string[];
	users: WhosInUser[];
	viewMode: ViewMode;
	weekStartDay?: "sunday" | "monday";
	onToggleFollow: (userId: string, follow: boolean) => void;
}

/**
 * The Who's In grid: one row per teammate.
 * Week view — one column per day, a status dot per cell.
 * Month view — one column per week, a compact strip of small dots per cell.
 */
export function WhosInGrid({
	days,
	users,
	viewMode,
	weekStartDay = "monday",
	onToggleFollow,
}: WhosInGridProps) {
	const today = todayLocal();
	const weeks = viewMode === "month" ? chunkIntoWeeks(days, weekStartDay) : null;
	const columnCount = weeks ? weeks.length : days.length;

	const gridTemplate = {
		gridTemplateColumns: `minmax(11rem, 16rem) repeat(${columnCount}, minmax(${
			weeks ? "5.5rem" : "2.75rem"
		}, 1fr)) 2.75rem`,
	};

	return (
		// Chromeless — lives inside the Who's In SectionCard body
		<div data-testid="whos-in-grid">
			<div className="overflow-x-auto">
				{/* Header row */}
				<div
					className="grid items-end gap-y-0 px-5 pt-3 pb-2 border-b border-gray-100 bg-muted/40"
					style={gridTemplate}
				>
					<span className="text-xs font-semibold text-muted-foreground uppercase tracking-wider">
						Teammate
					</span>
					{weeks
						? weeks.map((week) => (
								<span
									key={week[0]}
									className="text-center text-xs font-medium text-muted-foreground"
								>
									{formatWeekLabel(week)}
								</span>
							))
						: days.map((day) => {
								const { weekday, dayOfMonth } = formatDayHeader(day);
								const isToday = day === today;
								return (
									<span key={day} className="flex flex-col items-center gap-0.5">
										<span
											className={cn(
												"text-[10px] font-semibold uppercase tracking-wide",
												isToday ? "text-pop-600" : "text-muted-foreground",
											)}
										>
											{weekday}
										</span>
										<span
											className={cn(
												"text-sm leading-none",
												isToday ? "font-bold text-pop-600" : "font-medium text-foreground",
											)}
										>
											{dayOfMonth}
										</span>
									</span>
								);
							})}
					<span aria-hidden="true" />
				</div>

				{/* User rows */}
				{users.map((user) => {
					const statusByDate = new Map(user.statuses.map((s) => [s.date, s]));
					return (
						<div
							key={user.userId}
							className="grid items-center px-5 py-3 border-b border-gray-50 last:border-b-0 hover:bg-muted/40 transition-colors"
							style={gridTemplate}
							data-testid="whos-in-row"
						>
							<WhosInUserCell user={user} />

							{weeks
								? weeks.map((week) => (
										<span key={week[0]} className="flex items-center justify-center gap-1">
											{week.map((day) => {
												const dayStatus = statusByDate.get(day);
												return dayStatus ? (
													<StatusCellDot key={day} dayStatus={dayStatus} size="sm" />
												) : (
													<span key={day} className="w-2 h-2" aria-hidden="true" />
												);
											})}
										</span>
									))
								: days.map((day) => {
										const dayStatus = statusByDate.get(day);
										return (
											<span
												key={day}
												className={cn(
													"flex items-center justify-center py-1.5 rounded-lg",
													day === today && "bg-pop-50",
												)}
											>
												{dayStatus ? <StatusCellDot dayStatus={dayStatus} /> : null}
											</span>
										);
									})}

							{user.isSelf ? (
								<span aria-hidden="true" />
							) : (
								<button
									type="button"
									onClick={() => onToggleFollow(user.userId, !user.isFollowed)}
									className="justify-self-center p-1.5 rounded-full hover:bg-muted transition-colors"
									aria-label={user.isFollowed ? `Unfollow ${user.name}` : `Follow ${user.name}`}
									data-testid="follow-star"
								>
									<Star
										className={cn(
											"w-4 h-4 transition-colors",
											user.isFollowed
												? "fill-pop-500 text-pop-500"
												: "text-gray-300 hover:text-pop-400",
										)}
										aria-hidden="true"
									/>
								</button>
							)}
						</div>
					);
				})}
			</div>
		</div>
	);
}
