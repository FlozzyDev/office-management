import type { Amenity, Space, SpaceType } from "@/lib/api";
import { usePlacesUIStore } from "../../store";
import type { PlaceTreeNode } from "../../utils/hierarchy";
import { SpaceTypeCard } from "./SpaceTypeCard";

type FilterCategory = "types" | "amenities" | "groups" | null;

interface SpaceNodesLayerProps {
	floorNode: PlaceTreeNode;
	spaces: Space[];
	spaceTypes: SpaceType[];
	amenities?: Amenity[];
	/** Map of space ID to SpaceGroup color (for mini card styling) */
	groupColors?: Map<string, string>;
	selectedSpaceIds: string[];
	onSelectSpace: (spaceId: string, multiSelect?: boolean, spaceTypeId?: string) => void;
	onShiftSelect?: (spaceId: string) => void;
	gridSize: number;
	/** Whether filter mode is active */
	isFilterMode?: boolean;
	/** Active filter category */
	filterCategory?: FilterCategory;
	/** Selected filter IDs */
	selectedFilterIds?: string[];
}

/**
 * SpaceNodesLayer - Canvas layer showing space type cards + grid squares
 * Renders below the selected floor node
 */
export function SpaceNodesLayer({
	floorNode,
	spaces,
	spaceTypes,
	amenities = [],
	groupColors = new Map(),
	selectedSpaceIds,
	onSelectSpace,
	onShiftSelect,
	gridSize,
	isFilterMode = false,
	filterCategory = null,
	selectedFilterIds = [],
}: SpaceNodesLayerProps) {
	const { spaceOrder } = usePlacesUIStore();

	if (spaces.length === 0) return null;

	// Apply custom order if set
	let orderedSpaces = spaces;
	if (spaceOrder && spaceOrder.length > 0 && !isFilterMode) {
		const orderMap = new Map(spaceOrder.map((id, index) => [id, index]));
		orderedSpaces = [...spaces].sort((a, b) => {
			const aIndex = orderMap.get(a._id);
			const bIndex = orderMap.get(b._id);
			// Items with custom order come first, then by original order
			if (aIndex !== undefined && bIndex !== undefined) {
				return aIndex - bIndex;
			}
			if (aIndex !== undefined) return -1;
			if (bIndex !== undefined) return 1;
			return 0;
		});
	}

	// Calculate which space IDs match the current filter
	const matchingSpaceIds = new Set<string>();
	if (isFilterMode && selectedFilterIds.length > 0) {
		for (const space of orderedSpaces) {
			let matches = false;
			switch (filterCategory) {
				case "types":
					matches = selectedFilterIds.includes(space.space_type_id);
					break;
				case "amenities":
					matches = selectedFilterIds.some((id) => space.amenity_ids?.includes(id));
					break;
				case "groups":
					matches = space.groupId !== null && selectedFilterIds.includes(space.groupId);
					break;
			}
			if (matches) {
				matchingSpaceIds.add(space._id);
			}
		}
	}

	// Group spaces by space_type_id (using ordered spaces)
	const groupedSpaces = orderedSpaces.reduce(
		(acc, space) => {
			const typeId = space.space_type_id;
			if (!acc[typeId]) {
				acc[typeId] = [];
			}
			acc[typeId].push(space);
			return acc;
		},
		{} as Record<string, Space[]>,
	);

	// Determine if sorting should be enabled
	// Sorting is disabled in filter mode to avoid confusion
	const sortingEnabled = !isFilterMode;

	// Create a map of space type IDs to space type objects
	const spaceTypeMap = spaceTypes.reduce(
		(acc, type) => {
			acc[type._id] = type;
			return acc;
		},
		{} as Record<string, SpaceType>,
	);

	// Get type IDs that have spaces, sorted by name
	const typeIds = Object.keys(groupedSpaces)
		.filter((id) => spaceTypeMap[id]) // Only include types we have data for
		.sort((a, b) => {
			const nameA = spaceTypeMap[a]?.name ?? "";
			const nameB = spaceTypeMap[b]?.name ?? "";
			return nameA.localeCompare(nameB);
		});

	if (typeIds.length === 0) return null;

	// Position calculations
	// Cards are positioned below the floor node, spread horizontally
	const cardWidth = gridSize * 5;
	const cardSpacing = gridSize * 2;
	const totalCardsWidth = typeIds.length * cardWidth + (typeIds.length - 1) * cardSpacing;

	// Center the cards under the floor node
	const startX = floorNode.x + floorNode.cardWidth / 2 - totalCardsWidth / 2;
	const startY = floorNode.y + floorNode.cardHeight + gridSize * 2;

	// Calculate connection line points
	const floorCenterX = floorNode.x + floorNode.cardWidth / 2;
	const floorBottomY = floorNode.y + floorNode.cardHeight;

	return (
		<>
			{/* SVG connection lines from floor to space type cards */}
			<svg
				className="absolute inset-0 pointer-events-none"
				style={{ overflow: "visible" }}
				aria-hidden="true"
			>
				{typeIds.map((typeId, index) => {
					const cardX = startX + index * (cardWidth + cardSpacing);
					const cardCenterX = cardX + cardWidth / 2;
					const cardTopY = startY;

					// Calculate control points for curved path
					const midY = (floorBottomY + cardTopY) / 2;

					const path = `
						M ${floorCenterX} ${floorBottomY}
						C ${floorCenterX} ${midY}, ${cardCenterX} ${midY}, ${cardCenterX} ${cardTopY}
					`;

					return (
						<path
							key={typeId}
							d={path}
							fill="none"
							stroke="#5C9069"
							strokeWidth={2}
							strokeLinecap="round"
							strokeDasharray="4 4"
							className="opacity-60"
						/>
					);
				})}
			</svg>

			{/* Space type cards */}
			{typeIds.map((typeId, index) => {
				const spaceType = spaceTypeMap[typeId];
				if (!spaceType) return null;

				const typeSpaces = groupedSpaces[typeId];
				const cardX = startX + index * (cardWidth + cardSpacing);

				return (
					<SpaceTypeCard
						key={typeId}
						spaceType={spaceType}
						spaces={typeSpaces}
						amenities={amenities}
						groupColors={groupColors}
						selectedSpaceIds={selectedSpaceIds}
						onSelectSpace={onSelectSpace}
						onShiftSelect={onShiftSelect}
						gridSize={gridSize}
						x={cardX}
						y={startY}
						isFilterMode={isFilterMode}
						matchingSpaceIds={matchingSpaceIds}
						sortable={sortingEnabled}
						sortDisabled={!sortingEnabled}
					/>
				);
			})}
		</>
	);
}
