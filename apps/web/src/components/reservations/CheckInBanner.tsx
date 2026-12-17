import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import { useCheckInDue } from "@/hooks/useCheckInDue";
import { spacesApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useQuery } from "@tanstack/react-query";
import { MapPin, X } from "lucide-react";
import { useState } from "react";
import { useNavigate } from "react-router-dom";

function formatClock(value: string | Date): string {
	return new Date(value).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}

/** Session-scoped dismissal — the banner stays hidden for THIS reservation
 *  until the tab closes (a different reservation's window re-shows it). */
const DISMISSED_KEY = "office:checkin-banner-dismissed";

interface CheckInBannerProps {
	/** "block" sits in a page column (dashboard); "floating" overlays the map */
	variant?: "block" | "floating";
	/** When set (map page), only shows when the due space is on THIS floor */
	placeId?: string;
	className?: string;
}

/**
 * Prominent "your check-in is open NOW" surface. Renders nothing unless the
 * signed-in user has a reservation currently inside its check-in window
 * (the effective policy window, server-enriched on /my — checking in is the
 * "I'm actually here" signal, so the banner never shows earlier than the
 * server would accept).
 */
export function CheckInBanner({ variant = "block", placeId, className }: CheckInBannerProps) {
	const navigate = useNavigate();
	const { dueReservation, checkIn, isCheckingIn } = useCheckInDue({ placeId });
	const [dismissedId, setDismissedId] = useState<string | null>(() =>
		sessionStorage.getItem(DISMISSED_KEY),
	);

	const { data: space } = useQuery({
		queryKey: ["space", dueReservation?.space_id],
		queryFn: () => spacesApi.getById(dueReservation?.space_id ?? ""),
		enabled: !!dueReservation?.space_id,
		staleTime: 5 * 60 * 1000,
	});

	if (!dueReservation || dueReservation._id === dismissedId) return null;

	const spaceLabel = space ? (space.name ?? space.label) : null;
	const timeLabel = dueReservation.is_all_day
		? "All day"
		: dueReservation.start_datetime && dueReservation.end_datetime
			? `${formatClock(dueReservation.start_datetime)} – ${formatClock(dueReservation.end_datetime)}`
			: null;

	const handleDismiss = () => {
		sessionStorage.setItem(DISMISSED_KEY, dueReservation._id);
		setDismissedId(dueReservation._id);
	};

	const handleShowOnMap = space?.place_id
		? () => navigate(`/maps/${space.place_id}?highlight=${space._id}`)
		: undefined;

	return (
		<div
			className={cn(
				"flex items-center justify-between gap-4 rounded-2xl border border-pop-200 bg-gradient-to-r from-pop-50 to-pop-100/60 px-5 py-4",
				variant === "floating" && "bg-white/95 backdrop-blur-md shadow-lg shadow-black/5",
				className,
			)}
		>
			<div className="flex items-center gap-3.5 min-w-0">
				{/* Pulsing "live" dot */}
				<span className="relative flex h-3 w-3 shrink-0">
					<span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-pop-400 opacity-60" />
					<span className="relative inline-flex h-3 w-3 rounded-full bg-pop-500" />
				</span>
				<div className="min-w-0">
					<p className="text-sm font-semibold text-foreground truncate">
						Check-in is open{spaceLabel ? ` — ${spaceLabel}` : ""}
					</p>
					<p className="text-xs text-muted-foreground truncate">
						{[dueReservation.title, timeLabel].filter(Boolean).join(" · ")}
					</p>
				</div>
			</div>

			<div className="flex items-center gap-1.5 shrink-0">
				{handleShowOnMap && (
					<Tooltip>
						<TooltipTrigger asChild>
							<button
								type="button"
								onClick={handleShowOnMap}
								aria-label="Show this space on the map"
								className="cursor-pointer rounded-full p-2 text-muted-foreground transition-all duration-150 hover:bg-pop-100 hover:text-foreground"
							>
								<MapPin className="h-4 w-4" aria-hidden="true" />
							</button>
						</TooltipTrigger>
						<TooltipContent>Show me this space</TooltipContent>
					</Tooltip>
				)}

				<button
					type="button"
					onClick={() => checkIn(dueReservation)}
					disabled={isCheckingIn}
					className="cursor-pointer rounded-full bg-pop-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md shadow-pop-500/20 transition-all duration-150 hover:bg-pop-700 disabled:opacity-60"
				>
					{isCheckingIn ? "Checking in…" : "Check In"}
				</button>

				<Tooltip>
					<TooltipTrigger asChild>
						<button
							type="button"
							onClick={handleDismiss}
							aria-label="Dismiss check-in reminder"
							className="cursor-pointer rounded-full p-2 text-muted-foreground transition-all duration-150 hover:bg-pop-100 hover:text-foreground"
						>
							<X className="h-4 w-4" aria-hidden="true" />
						</button>
					</TooltipTrigger>
					<TooltipContent>Not now</TooltipContent>
				</Tooltip>
			</div>
		</div>
	);
}
