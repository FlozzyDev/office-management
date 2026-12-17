import { cn } from "@/lib/utils";
import { getDayName } from "@/lib/working-days";

interface NonWorkingDayBannerProps {
	/** The day of week that is non-working (0=Sunday, 6=Saturday) */
	dayOfWeek: number;
	/** Optional site name for context */
	siteName?: string;
	/** Optional callback when user clicks to go to a working day */
	onGoToWorkingDay?: () => void;
	/** Additional CSS classes */
	className?: string;
}

/**
 * Banner shown when user navigates to a non-working day via deep link
 */
export function NonWorkingDayBanner({
	dayOfWeek,
	siteName,
	onGoToWorkingDay,
	className,
}: NonWorkingDayBannerProps) {
	const dayName = getDayName(dayOfWeek);

	return (
		<div
			className={cn(
				"flex items-center justify-between gap-4 px-4 py-3",
				"bg-orange-50 border border-orange-200 rounded-xl",
				className,
			)}
		>
			<div className="flex items-center gap-3">
				{/* Warning icon */}
				<div className="flex-shrink-0 w-10 h-10 rounded-full bg-orange-100 flex items-center justify-center">
					<svg
						className="w-5 h-5 text-orange-600"
						fill="none"
						viewBox="0 0 24 24"
						stroke="currentColor"
						aria-hidden="true"
					>
						<path
							strokeLinecap="round"
							strokeLinejoin="round"
							strokeWidth={2}
							d="M12 8v4m0 4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
						/>
					</svg>
				</div>

				{/* Message */}
				<div>
					<p className="text-sm font-medium text-orange-900">
						{siteName ? `${siteName} is` : "Office is"} closed on {dayName}s
					</p>
					<p className="text-xs text-orange-700 mt-0.5">
						Reservations cannot be made for non-working days
					</p>
				</div>
			</div>

			{/* Action button */}
			{onGoToWorkingDay && (
				<button
					type="button"
					onClick={onGoToWorkingDay}
					className="flex-shrink-0 px-3 py-1.5 text-xs font-medium text-orange-700 bg-orange-100 hover:bg-orange-200 rounded-lg transition-colors"
				>
					Go to next working day
				</button>
			)}
		</div>
	);
}
