/**
 * SpaceHero — the panel's full-bleed banner.
 *
 * Uploaded photo when present (rooms + zones can upload); otherwise the
 * per-category SpacePlaceholderArt illustration at a shorter 2:1 banner
 * ratio so it reads as art, not a missing image. The availability pill
 * and the edit/close controls float over it as glass chips.
 */

import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import type { Space, SpaceTypeCategory } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Settings, X } from "lucide-react";
import type { SpaceAvailabilityStatus } from "../../../types";
import { SpacePlaceholderArt } from "../space-art";

// Pill styling per availability key — pairs background and text colors so
// the badge reads as a status, not just a colored dot.
export const AVAILABILITY_PILL: Record<
	SpaceAvailabilityStatus,
	{ label: string; className: string }
> = {
	available: { label: "Available", className: "bg-pop-50 text-pop-700" },
	booked: { label: "Booked", className: "bg-orange-50 text-orange-700" },
	unavailable: { label: "Unavailable", className: "bg-red-50 text-red-700" },
	not_reservable: { label: "Not Reservable", className: "bg-gray-100 text-gray-600" },
};

const HERO_BUTTON_CLASS =
	"w-7 h-7 rounded-full bg-white/80 backdrop-blur-sm border border-gray-100 shadow-sm text-gray-500 hover:text-gray-800 flex items-center justify-center transition-colors";

interface SpaceHeroProps {
	space: Space;
	category: SpaceTypeCategory;
	/** Pre-resolved pill (null = no pill, e.g. zones). */
	availPill: { label: string; className: string } | null;
	unavailableReason: string | null;
	canEdit: boolean;
	onEdit: () => void;
	onClose: () => void;
}

export function SpaceHero({
	space,
	category,
	availPill,
	unavailableReason,
	canEdit,
	onEdit,
	onClose,
}: SpaceHeroProps) {
	return (
		<div className="relative">
			{space.image_url ? (
				<img
					src={space.image_url}
					alt={space.label || space.name || ""}
					className="w-full aspect-video object-cover"
				/>
			) : (
				<div className="aspect-[2/1]">
					<SpacePlaceholderArt category={category} />
				</div>
			)}

			{/* floating controls */}
			<div className="absolute top-3 right-3 flex gap-1">
				{canEdit && (
					<Tooltip>
						<TooltipTrigger asChild>
							<button
								type="button"
								onClick={onEdit}
								aria-label="Edit space"
								className={HERO_BUTTON_CLASS}
							>
								<Settings className="w-3.5 h-3.5" aria-hidden="true" />
							</button>
						</TooltipTrigger>
						<TooltipContent>Edit space (E)</TooltipContent>
					</Tooltip>
				)}
				<button type="button" onClick={onClose} aria-label="Close" className={HERO_BUTTON_CLASS}>
					<X className="w-3.5 h-3.5" aria-hidden="true" />
				</button>
			</div>

			{/* status */}
			{(availPill || unavailableReason) && (
				<div className="absolute bottom-3 left-3 flex flex-col items-start gap-1.5">
					{availPill && (
						<span
							className={cn(
								"inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-medium shadow-sm ring-1 ring-white/60",
								availPill.className,
							)}
						>
							{availPill.label}
						</span>
					)}
					{unavailableReason && (
						<span className="bg-white/80 backdrop-blur-sm rounded-full px-2 py-0.5 text-[11px] text-gray-600 shadow-sm">
							{unavailableReason}
						</span>
					)}
				</div>
			)}
		</div>
	);
}
