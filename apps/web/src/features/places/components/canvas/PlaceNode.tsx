import { StarIcon } from "@/components/icons";
import { getTimezoneLabel } from "@/components/ui/TimezoneSelect";
import { ArrowRight, Building2, EyeOff, Map as MapIcon, MapPin } from "lucide-react";
import { NAME_LINE_HEIGHT, type PlaceTreeNode, getCardTextSizes } from "../../utils/hierarchy";

interface PlaceNodeProps {
	node: PlaceTreeNode;
	isSelected: boolean;
	onClick: () => void;
	isClickable?: boolean; // Defaults to true for backward compat
	/** Whether this place is the user's favorite */
	isFavorite?: boolean;
	/** When true, render in a yellow disabled-cascade style. */
	isDisabled?: boolean;
}

interface CardStyle {
	border: string;
	bg: string;
	badge: string;
	mediaBg: string;
}

const PLACE_TYPE_STYLES: Record<string, CardStyle> = {
	Organization: {
		border: "border-border",
		bg: "bg-card",
		badge: "bg-muted text-foreground",
		mediaBg: "bg-gray-50",
	},
	Site: {
		border: "border-border",
		bg: "bg-card",
		badge: "bg-muted text-foreground",
		mediaBg: "bg-gray-50",
	},
	Building: {
		border: "border-border",
		bg: "bg-card",
		badge: "bg-muted text-foreground",
		mediaBg: "bg-gray-50",
	},
	Floor: {
		// Sage green tint to distinguish floors as the "leaf" interactive layer.
		border: "border-pop-200",
		bg: "bg-pop-50",
		badge: "bg-pop-100 text-pop-700",
		mediaBg: "bg-pop-100/50",
	},
};

/** Yellow / amber tint applied to any card whose place is effectively disabled. */
const DISABLED_STYLE: CardStyle = {
	border: "border-orange-300",
	bg: "bg-orange-50",
	badge: "bg-orange-100 text-orange-700",
	mediaBg: "bg-orange-100/50",
};

/**
 * PlaceNode — visual card for a place in the hierarchy tree.
 *
 * Layout: image / placeholder-icon header on top (~60% of the base card),
 * label area underneath. The layout (`utils/hierarchy.ts`) sizes the card to
 * its name: wider for a long word, taller for each extra line, so the name is
 * never cut. Fonts and the media area scale from `node.baseHeight`.
 */
export function PlaceNode({
	node,
	isSelected,
	onClick,
	isClickable = true,
	isFavorite = false,
	isDisabled = false,
}: PlaceNodeProps) {
	const { place, cardWidth, cardHeight, baseHeight, isOrganization } = node;
	const styles = isDisabled
		? DISABLED_STYLE
		: (PLACE_TYPE_STYLES[place.type] ?? PLACE_TYPE_STYLES.Site);

	const typeLabel = isOrganization ? "Organization" : place.type;
	const isFloor = place.type === "Floor";
	const isSite = place.type === "Site";
	const siteTimezone = isSite ? place.working_hours_config?.timezone : undefined;

	// Font + icon sizing is driven off the base height so the contents stay
	// legible across the full auto-fit gridSize range.
	const sizes = getCardTextSizes(isOrganization ? "Organization" : place.type, baseHeight);
	const nameFontPx = node.nameFontPx;
	const badgeFontPx = sizes.badge;
	const subFontPx = sizes.sub;
	const iconSizePx = Math.round(baseHeight * (isOrganization ? 0.5 : 0.45));
	const mediaHeight = sizes.media;

	return (
		<button
			type="button"
			onClick={(e) => {
				e.stopPropagation();
				if (isClickable) onClick();
			}}
			disabled={!isClickable}
			data-place-id={place._id}
			className={`
				group absolute
				rounded-xl border overflow-hidden
				${isSelected ? "border-brand-pop ring-2 ring-brand-pop/30" : styles.border}
				${styles.bg}
				${
					isClickable
						? "cursor-pointer hover:-translate-y-0.5 hover:scale-[1.02] hover:border-pop-300 hover:shadow-[0_8px_20px_-6px_rgba(92,144,105,0.28),0_2px_6px_rgba(63,61,53,0.08)]"
						: "cursor-default opacity-60"
				}
				transition-all duration-200 ease-out
				flex flex-col shadow-sm
			`}
			style={{
				left: node.x,
				top: node.y,
				width: cardWidth,
				height: cardHeight,
			}}
		>
			{/* Favorite star indicator (floors only) */}
			{isFavorite && isFloor && (
				<div className="absolute top-1.5 right-1.5 z-10">
					<StarIcon filled className="w-4 h-4 text-orange-500" />
				</div>
			)}

			{/* Media area: photo when set, otherwise type-specific placeholder icon.
			    The org card uses a circular logo chip (matching the top-nav
			    OrgLogo treatment) instead of the rectangular fill. */}
			<div
				className={`shrink-0 w-full flex items-center justify-center overflow-hidden ${styles.mediaBg}`}
				style={{ height: mediaHeight }}
			>
				{isOrganization ? (
					<div
						className="rounded-full overflow-hidden bg-white border border-gray-200/60 flex items-center justify-center shrink-0"
						style={{
							width: Math.round(baseHeight * 0.7),
							height: Math.round(baseHeight * 0.7),
						}}
					>
						{place.display_picture ? (
							<img
								src={place.display_picture}
								alt=""
								aria-hidden="true"
								className="w-full h-full object-contain"
							/>
						) : (
							<PlaceholderArt
								type="Organization"
								sizePx={Math.round(baseHeight * 0.55)}
								isDisabled={false}
							/>
						)}
					</div>
				) : place.display_picture ? (
					<img
						src={place.display_picture}
						alt=""
						aria-hidden="true"
						className="w-full h-full object-cover transition-transform duration-300 ease-out group-hover:scale-105"
					/>
				) : (
					<PlaceholderArt type={place.type} sizePx={iconSizePx} isDisabled={isDisabled} />
				)}

				{/* Floors get an "open map" arrow nudge on hover (marketing pattern) */}
				{isFloor && isClickable && baseHeight >= 64 && (
					<div className="absolute bottom-1 right-1 z-10 rounded-full bg-white/90 shadow-sm p-1 opacity-0 -translate-x-1 group-hover:opacity-100 group-hover:translate-x-0 transition-all duration-200 ease-out">
						<ArrowRight className="w-3 h-3 text-pop-600" aria-hidden="true" />
					</div>
				)}
			</div>

			{/* Label area: type badge + name (+ optional site timezone). */}
			<div className="flex-1 w-full flex flex-col items-center justify-center gap-0.5 px-2 py-1 min-h-0">
				<span
					className={`uppercase tracking-wide font-semibold rounded-full px-2 py-0.5 leading-none shrink-0 ${styles.badge}`}
					style={{ fontSize: badgeFontPx }}
				>
					{typeLabel}
				</span>
				<span
					className="font-semibold text-foreground text-center whitespace-nowrap max-w-full shrink-0"
					style={{ fontSize: nameFontPx, lineHeight: NAME_LINE_HEIGHT }}
					title={place.name}
				>
					{node.nameLines.map((line, index) => (
						<span key={index} className="block">
							{line}
						</span>
					))}
				</span>
				{isSite && siteTimezone && (
					<span
						className="text-muted-foreground truncate max-w-full shrink-0"
						style={{ fontSize: subFontPx, lineHeight: NAME_LINE_HEIGHT }}
					>
						{getTimezoneLabel(siteTimezone)}
					</span>
				)}
			</div>
		</button>
	);
}

/**
 * Placeholder icon shown in the media slot when a place has no
 * display_picture. Each level has a distinct icon.
 */
function PlaceholderArt({
	type,
	sizePx,
	isDisabled,
}: { type: string; sizePx: number; isDisabled: boolean }) {
	// Organization is the only level that should always show a logo. The org
	// card's display_picture is wired up upstream (MapsPage), so this branch
	// is a safety fallback — and even here we use the default org logo asset
	// rather than a generic icon.
	if (type === "Organization") {
		return (
			<img
				src="/logo/org_icon_default.png"
				alt=""
				aria-hidden="true"
				className="object-contain"
				style={{ width: sizePx, height: sizePx }}
			/>
		);
	}
	// Disabled floors swap the map icon for a crossed-out eye to signal the
	// map is hidden. Other types stay on their normal placeholder; the yellow
	// card tint is enough signal.
	let Icon = MapIcon;
	let colorClass = "text-gray-400";
	if (type === "Floor") {
		Icon = isDisabled ? EyeOff : MapIcon;
		colorClass = isDisabled ? "text-orange-500" : "text-pop-600";
	} else if (type === "Site") {
		Icon = MapPin;
	} else if (type === "Building") {
		Icon = Building2;
	}
	return (
		<Icon
			className={`${colorClass} transition-transform duration-300 ease-out group-hover:scale-110`}
			strokeWidth={1.5}
			style={{ width: sizePx, height: sizePx }}
			aria-hidden="true"
		/>
	);
}
