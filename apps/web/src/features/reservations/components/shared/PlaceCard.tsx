import { BuildingIcon, FloorIcon, SiteIcon } from "@/components/icons";

type PlaceType = "Site" | "Building" | "Floor";

interface PlaceCardProps {
	place: {
		id: string;
		type: PlaceType;
		name: string;
	};
	/** Optional breadcrumb trail (e.g., "Site A > Building 1") */
	breadcrumb?: string;
	/** Called when the Change button is clicked */
	onChangeClick: () => void;
}

const PLACE_ICONS: Record<PlaceType, React.ComponentType<{ className?: string }>> = {
	Site: SiteIcon,
	Building: BuildingIcon,
	Floor: FloorIcon,
};

/**
 * PlaceCard - Header card showing the currently selected place
 *
 * Displays at the top of the reservations canvas to show which
 * location is being filtered. Includes a "Change" button to
 * re-select a different place.
 */
export function PlaceCard({ place, breadcrumb, onChangeClick }: PlaceCardProps) {
	const Icon = PLACE_ICONS[place.type];

	return (
		<div className="bg-card border border-border rounded-2xl shadow-sm p-4 flex items-center gap-4">
			{/* Icon */}
			<div className="w-10 h-10 rounded-xl bg-primary-50 flex items-center justify-center flex-shrink-0">
				<Icon className="w-5 h-5 text-primary-600" />
			</div>

			{/* Info */}
			<div className="flex-1 min-w-0">
				<p className="text-base font-semibold text-foreground truncate">{place.name}</p>
				{breadcrumb && <p className="text-sm text-muted-foreground truncate">{breadcrumb}</p>}
			</div>

			{/* Change button */}
			<button
				type="button"
				onClick={onChangeClick}
				className="px-3 py-1.5 text-sm font-medium text-primary-600 hover:text-primary-700 hover:bg-primary-50 rounded-lg transition-colors flex-shrink-0"
			>
				Change
			</button>
		</div>
	);
}

// Exported height constant for layout calculations
export const PLACE_CARD_HEIGHT = 72; // 4rem padding + content
