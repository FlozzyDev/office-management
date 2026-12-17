import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import type { CheckInWindowState } from "@/components/reservations/check-in-eligibility";
import { getLocalDateString } from "@/lib/utils";
import { BadgeCheck } from "lucide-react";

interface TimelineCheckInButtonProps {
	/** Check-in window state for the user's own pending reservation */
	windowState: CheckInWindowState;
	onCheckIn: () => void;
}

/**
 * TimelineCheckInButton — one-click check-in from the Space Timeline.
 *
 * Open window → playful sage button that "dances" with little stars popping
 * off it (COZY: the map nudges you, it doesn't nag). Upcoming window →
 * disabled with a tooltip saying exactly when check-in opens. Closed or
 * ineligible states render nothing (the caller gates on that too).
 *
 * Animations live in styles/_animations.css (.checkin-dance/.checkin-star)
 * and are disabled under prefers-reduced-motion.
 */
export function TimelineCheckInButton({ windowState, onCheckIn }: TimelineCheckInButtonProps) {
	if (windowState.state === "open") {
		return (
			<span className="relative inline-flex">
				{/* Little stars popping off the dancing button — decorative only */}
				<span
					aria-hidden="true"
					className="checkin-star text-orange-400 text-[10px] -top-2 -left-1.5"
					style={{ "--star-x": "-8px", "--star-y": "-10px" } as React.CSSProperties}
				>
					✦
				</span>
				<span
					aria-hidden="true"
					className="checkin-star text-pop-500 text-[8px] -top-2.5 right-2"
					style={
						{
							"--star-x": "6px",
							"--star-y": "-12px",
							animationDelay: "0.5s",
						} as React.CSSProperties
					}
				>
					✦
				</span>
				<span
					aria-hidden="true"
					className="checkin-star text-orange-400 text-[9px] -right-2 top-1"
					style={
						{ "--star-x": "10px", "--star-y": "-6px", animationDelay: "1s" } as React.CSSProperties
					}
				>
					✦
				</span>
				<button
					type="button"
					onClick={onCheckIn}
					data-testid="timeline-check-in"
					className="checkin-dance inline-flex items-center gap-1.5 rounded-full bg-pop-600 px-4 py-2 text-sm font-semibold text-white shadow-md shadow-pop-500/20 transition-colors hover:bg-pop-700 cursor-pointer"
				>
					<BadgeCheck className="w-4 h-4" aria-hidden="true" />
					Check In
				</button>
			</span>
		);
	}

	if (windowState.state === "upcoming") {
		return (
			<Tooltip>
				<TooltipTrigger asChild>
					{/* span wrapper: disabled buttons swallow pointer events, the
					    tooltip needs a live element to anchor to */}
					<span className="inline-flex">
						<button
							type="button"
							disabled
							data-testid="timeline-check-in"
							className="inline-flex items-center gap-1.5 rounded-full bg-gray-100 px-4 py-2 text-sm font-semibold text-gray-400 cursor-not-allowed"
						>
							<BadgeCheck className="w-4 h-4" aria-hidden="true" />
							Check In
						</button>
					</span>
				</TooltipTrigger>
				<TooltipContent>Check-in opens at {formatOpensAt(windowState.opensAt)}</TooltipContent>
			</Tooltip>
		);
	}

	return null;
}

/** "9:45 AM" for today, "Mar 4, 9:45 AM" for other days */
function formatOpensAt(opensAt: Date): string {
	const time = opensAt.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
	if (getLocalDateString(opensAt) === getLocalDateString(new Date())) return time;
	return `${opensAt.toLocaleDateString([], { month: "short", day: "numeric" })}, ${time}`;
}
