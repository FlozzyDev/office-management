import { Button, Spinner, TabButtons } from "@/components";
import { PlaceHierarchyTree } from "@/components";
import { usePlaces } from "@/hooks/usePlaces";
import { spacesApi } from "@/lib/api";
import type { Place, Space } from "@/lib/api";
import { useQuery } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { type SidebarTab, type Tier2Tab, usePlacesUIStore } from "../../store";
import { AmenitiesPanel } from "./AmenitiesPanel";
import { TypesPanel } from "./TypesPanel";

const TIER1_TABS = [
	{ value: "places" as const, label: "Places" },
	{ value: "spaces" as const, label: "Spaces" },
];

const TIER2_TABS = [
	{ value: "types" as const, label: "Types" },
	{ value: "amenities" as const, label: "Amenities" },
];

interface PlacesNavigationPanelProps {
	/** Currently selected place ID (for highlighting in tree) */
	selectedPlaceId: string | null;
	/** Called when a place is selected in the tree */
	onSelectPlace: (placeId: string) => void;
	/** Active tab (controlled) */
	activeTab?: SidebarTab;
	/** Called when tab changes */
	onTabChange?: (tab: SidebarTab) => void;
	/** Currently selected floor ID for Spaces tab */
	selectedFloorId?: string | null;
	/** Called when floor changes in Spaces tab */
	onFloorChange?: (floorId: string) => void;
	/** Called when Add Amenity is clicked */
	onCreateAmenity?: () => void;
	/** Called when Add Group is clicked */
	onCreateGroup?: () => void;
}

/**
 * PlacesNavigationPanel - Left sidebar for /places page
 *
 * 2-tier tab layout:
 * - Tier 1: Places | Spaces
 * - Tier 2 (under Spaces): Types | Amenities | Groups
 *
 * Spaces tab shows:
 * - Floor dropdown
 * - Tier 2 tabs
 * - Content based on selected Tier 2 tab (entity list with counts)
 */
export function PlacesNavigationPanel({
	selectedPlaceId,
	onSelectPlace,
	activeTab: controlledTab,
	onTabChange,
	selectedFloorId: controlledFloorId,
	onFloorChange,
	onCreateAmenity,
	onCreateGroup,
}: PlacesNavigationPanelProps) {
	// Get store state
	const {
		tier2Tab,
		setTier2Tab,
		isFilterMode,
		filterCategory,
		selectedFilterIds,
		enterFilterMode,
		selectFilter,
		clearFilter,
	} = usePlacesUIStore();

	// Local state for uncontrolled mode
	const [localTab, setLocalTab] = useState<SidebarTab>("places");
	const [localFloorId, setLocalFloorId] = useState<string | null>(null);

	// Use controlled or local state
	const activeTab = controlledTab ?? localTab;
	const setActiveTab = onTabChange ?? setLocalTab;
	const selectedFloorId = controlledFloorId ?? localFloorId;
	const setSelectedFloorId = onFloorChange ?? setLocalFloorId;

	// Fetch all places for hierarchy and floor list
	const { places, isLoading: placesLoading } = usePlaces();

	// Fetch spaces for selected floor
	const { data: spaces = [], isLoading: spacesLoading } = useQuery({
		queryKey: ["spaces", selectedFloorId],
		queryFn: () => {
			if (!selectedFloorId) throw new Error("No floor selected");
			return spacesApi.listByPlace(selectedFloorId);
		},
		enabled: !!selectedFloorId,
	});

	// Handle floor click in Places tab - switch to Spaces tab
	const handleFloorClick = (floorId: string) => {
		setSelectedFloorId(floorId);
		setActiveTab("spaces");
	};

	// Handle floor change in Spaces tab dropdown
	const handleFloorChange = (floorId: string) => {
		setSelectedFloorId(floorId);
		// Also update the selected place to match
		onSelectPlace(floorId);
	};

	return (
		<div className="w-full h-full bg-card border-r border-border flex flex-col overflow-hidden">
			{/* Header with Tier 1 tabs */}
			<div className="p-3 border-b border-border">
				<TabButtons<SidebarTab>
					options={TIER1_TABS}
					activeTab={activeTab}
					onChange={setActiveTab}
				/>
			</div>

			{/* Tab content */}
			<div className="flex-1 overflow-y-auto p-2">
				{activeTab === "places" && (
					<PlacesTab
						places={places}
						isLoading={placesLoading}
						selectedPlaceId={selectedPlaceId}
						onSelectPlace={onSelectPlace}
						onFloorClick={handleFloorClick}
					/>
				)}

				{activeTab === "spaces" && (
					<SpacesTab
						places={places}
						selectedFloorId={selectedFloorId}
						onFloorChange={handleFloorChange}
						spaces={spaces}
						isLoading={spacesLoading}
						tier2Tab={tier2Tab}
						onTier2TabChange={setTier2Tab}
						isFilterMode={isFilterMode}
						filterCategory={filterCategory}
						selectedFilterIds={selectedFilterIds}
						onEnterFilterMode={enterFilterMode}
						onSelectFilter={selectFilter}
						onClearFilter={clearFilter}
						onCreateAmenity={onCreateAmenity ?? (() => {})}
						onCreateGroup={onCreateGroup ?? (() => {})}
					/>
				)}
			</div>
		</div>
	);
}

// ============================================================================
// Places Tab
// ============================================================================

interface PlacesTabProps {
	places: Place[];
	isLoading: boolean;
	selectedPlaceId: string | null;
	onSelectPlace: (placeId: string) => void;
	onFloorClick: (floorId: string) => void;
}

function PlacesTab({
	places,
	isLoading,
	selectedPlaceId,
	onSelectPlace,
	onFloorClick,
}: PlacesTabProps) {
	if (isLoading) {
		return (
			<div className="flex items-center justify-center py-8">
				<Spinner size="sm" />
			</div>
		);
	}

	if (places.length === 0) {
		return (
			<div className="flex items-center justify-center py-8">
				<p className="text-sm text-muted-foreground text-center">
					No places defined yet.
					<br />
					Click "Add Site" to get started.
				</p>
			</div>
		);
	}

	return (
		<PlaceHierarchyTree
			places={places}
			selectedPlaceId={selectedPlaceId}
			onSelectPlace={onSelectPlace}
			onFloorClick={onFloorClick}
		/>
	);
}

// ============================================================================
// Spaces Tab with Tier 2 tabs
// ============================================================================

interface SpacesTabProps {
	places: Place[];
	selectedFloorId: string | null;
	onFloorChange: (floorId: string) => void;
	spaces: Space[];
	isLoading: boolean;
	tier2Tab: Tier2Tab;
	onTier2TabChange: (tab: Tier2Tab) => void;
	isFilterMode: boolean;
	filterCategory: "types" | "amenities" | "groups" | null;
	selectedFilterIds: string[];
	onEnterFilterMode: (category: "types" | "amenities" | "groups") => void;
	onSelectFilter: (id: string) => void;
	onClearFilter: () => void;
	onCreateAmenity: () => void;
	onCreateGroup: () => void;
}

interface BuildingWithFloors {
	building: Place;
	floors: Place[];
}

function SpacesTab({
	places,
	selectedFloorId,
	onFloorChange,
	spaces,
	isLoading,
	tier2Tab,
	onTier2TabChange,
	isFilterMode,
	filterCategory,
	selectedFilterIds,
	onEnterFilterMode,
	onSelectFilter,
	onClearFilter,
	onCreateAmenity,
}: SpacesTabProps) {
	const { spaceOrder, resetSpaceOrder } = usePlacesUIStore();
	// Build the building → floors hierarchy for the dropdown
	const buildingsWithFloors = useMemo((): BuildingWithFloors[] => {
		const buildings = places.filter((p) => p.type === "Building");
		const floors = places.filter((p) => p.type === "Floor");

		return buildings
			.map((building) => ({
				building,
				floors: floors
					.filter((f) => f.parent_id === building._id)
					.sort((a, b) => a.name.localeCompare(b.name)),
			}))
			.filter((b) => b.floors.length > 0)
			.sort((a, b) => a.building.name.localeCompare(b.building.name));
	}, [places]);

	// Handle Tier 2 tab change - exit filter mode if category changes
	const handleTier2TabChange = (tab: Tier2Tab) => {
		if (isFilterMode && filterCategory !== tab) {
			onClearFilter();
		}
		onTier2TabChange(tab);
	};

	return (
		<div className="space-y-3">
			{/* Floor dropdown */}
			<div>
				<label
					htmlFor="floor-select"
					className="block text-xs font-medium text-muted-foreground mb-1"
				>
					Floor
				</label>
				<select
					id="floor-select"
					value={selectedFloorId ?? ""}
					onChange={(e) => onFloorChange(e.target.value)}
					className="block w-full px-3 py-2 border border-border rounded-lg shadow-sm text-sm bg-input text-foreground focus:outline-none focus:ring-2 focus:ring-brand-pop focus:border-brand-pop"
				>
					<option value="">Select a floor...</option>
					{buildingsWithFloors.map(({ building, floors }) => (
						<optgroup key={building._id} label={building.name}>
							{floors.map((floor) => (
								<option key={floor._id} value={floor._id}>
									{floor.name}
								</option>
							))}
						</optgroup>
					))}
				</select>
			</div>

			{/* Reset Sort button - show when custom order exists and not in filter mode */}
			{spaceOrder && spaceOrder.length > 0 && !isFilterMode && (
				<div className="flex items-center justify-between text-xs">
					<span className="text-muted-foreground">Custom sort order active</span>
					<Button variant="ghost" size="sm" onClick={resetSpaceOrder} className="text-xs h-7">
						Reset Sort
					</Button>
				</div>
			)}

			{/* Tier 2 tabs */}
			<div className="border-b border-border pb-2">
				<TabButtons<Tier2Tab>
					options={TIER2_TABS}
					activeTab={tier2Tab}
					onChange={handleTier2TabChange}
					size="sm"
				/>
			</div>

			{/* Content based on Tier 2 tab */}
			{isLoading && selectedFloorId ? (
				<div className="flex items-center justify-center py-8">
					<Spinner size="sm" />
				</div>
			) : !selectedFloorId ? (
				<div className="flex items-center justify-center py-8">
					<p className="text-sm text-muted-foreground text-center">Select a floor to view spaces</p>
				</div>
			) : (
				<>
					{tier2Tab === "types" && (
						<TypesPanel
							spaces={spaces}
							isLoading={isLoading}
							isFilterMode={isFilterMode && filterCategory === "types"}
							selectedFilterIds={selectedFilterIds}
							onEnterFilterMode={() => onEnterFilterMode("types")}
							onSelectFilter={onSelectFilter}
							onClearFilter={onClearFilter}
						/>
					)}
					{tier2Tab === "amenities" && (
						<AmenitiesPanel
							spaces={spaces}
							isLoading={isLoading}
							onCreateAmenity={onCreateAmenity ?? (() => {})}
							isFilterMode={isFilterMode && filterCategory === "amenities"}
							selectedFilterIds={selectedFilterIds}
							onEnterFilterMode={() => onEnterFilterMode("amenities")}
							onSelectFilter={onSelectFilter}
							onClearFilter={onClearFilter}
						/>
					)}
				</>
			)}
		</div>
	);
}
