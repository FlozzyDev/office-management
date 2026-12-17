import type { Amenity, Space, SpaceType } from "@/lib/api";
import { SortableContext, rectSortingStrategy } from "@dnd-kit/sortable";
import { usePlacesUIStore } from "../../store";
import { SpaceCard } from "./SpaceCard";

interface SpaceTypeCardProps {
	spaceType: SpaceType;
	spaces: Space[];
	amenities?: Amenity[];
	/** Map of space ID to SpaceGroup color (for mini card styling) */
	groupColors?: Map<string, string>;
	selectedSpaceIds: string[];
	onSelectSpace: (spaceId: string, multiSelect?: boolean, spaceTypeId?: string) => void;
	onShiftSelect?: (spaceId: string) => void;
	gridSize: number;
	x: number;
	y: number;
	/** Whether filter mode is active */
	isFilterMode?: boolean;
	/** IDs of spaces that match the current filter */
	matchingSpaceIds?: Set<string>;
	/** Enable sort drag with grip handle */
	sortable?: boolean;
	/** Disable sort drag (e.g., in filtered/grouped view) */
	sortDisabled?: boolean;
}

/**
 * SpaceTypeCard - Card component for space type grouping
 * Shows the type name with a grid of space cards below
 * Card modes are read from the store (mini by default)
 */
export function SpaceTypeCard({
	spaceType,
	spaces,
	amenities = [],
	groupColors = new Map(),
	selectedSpaceIds,
	onSelectSpace,
	onShiftSelect,
	gridSize,
	x,
	y,
	isFilterMode = false,
	matchingSpaceIds = new Set(),
	sortable = false,
	sortDisabled = false,
}: SpaceTypeCardProps) {
	const { getSpaceCardMode } = usePlacesUIStore();

	// Card dimensions: 5 grid units wide, 2 grid units tall
	const cardWidth = gridSize * 5.5;
	const cardHeight = gridSize * 2.5;

	// Calculate space card layout based on mode
	// For simplicity, use the first space's mode to determine layout (or default)
	const sampleMode = spaces[0] ? getSpaceCardMode(spaces[0]._id) : "mini";
	const cardGap = sampleMode === "mini" ? 4 : sampleMode === "small" ? 6 : 8;

	// Calculate max width for wrapping
	const maxRowWidth = cardWidth + gridSize * 4;

	return (
		<div
			className="absolute"
			style={{
				left: x,
				top: y,
			}}
		>
			{/* Type card header */}
			<div
				className="bg-pop-50 border border-pop-200 rounded-lg shadow-sm flex items-center justify-center"
				style={{
					width: cardWidth,
					height: cardHeight,
				}}
			>
				<span className="text-xs font-medium text-pop-700 truncate px-2">
					{`${spaceType.name}s`}
				</span>
				<span className="text-[10px] text-pop-600 ml-1">({spaces.length})</span>
			</div>

			{/* Space cards grid below the type card */}
			<SortableContext
				items={spaces.map((s) => s._id)}
				strategy={rectSortingStrategy}
				disabled={!sortable || sortDisabled}
			>
				<div
					className="flex flex-wrap mt-2"
					style={{
						gap: cardGap,
						maxWidth: maxRowWidth,
					}}
				>
					{spaces.map((space, index) => {
						const mode = getSpaceCardMode(space._id);
						const isSelected = selectedSpaceIds.includes(space._id);
						// When filtering, dim spaces that don't match
						const isDimmed =
							isFilterMode && matchingSpaceIds.size > 0 && !matchingSpaceIds.has(space._id);

						return (
							<SpaceCard
								key={space._id}
								space={space}
								spaceType={spaceType}
								amenities={amenities}
								isSelected={isSelected}
								isDimmed={isDimmed}
								mode={mode}
								displayIndex={index + 1}
								onClick={() => onSelectSpace(space._id, false, spaceType._id)}
								onSelect={(multiSelect) => onSelectSpace(space._id, multiSelect, spaceType._id)}
								onShiftSelect={() => onShiftSelect?.(space._id)}
								sortable={sortable}
								sortDisabled={sortDisabled || isFilterMode}
								groupColor={groupColors.get(space._id)}
							/>
						);
					})}
				</div>
			</SortableContext>
		</div>
	);
}
