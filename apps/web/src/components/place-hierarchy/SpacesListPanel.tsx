import { Button, CollapsibleGroup, SelectableListItem, Spinner } from "@/components";
import { useSpaceTypes } from "@/hooks/useSpaceTypes";
import type { Place, Space, SpaceType } from "@/lib/api";
import { Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";

interface SpacesListPanelProps {
	/** Array of all places (Sites, Buildings, Floors) to build the hierarchy */
	places: Place[];
	/** Currently selected floor ID */
	selectedFloorId: string | null;
	/** Called when floor selection changes */
	onFloorChange: (floorId: string) => void;
	/** Array of spaces for the selected floor */
	spaces: Space[];
	/** Currently selected space ID */
	selectedSpaceId: string | null;
	/** Called when a space is selected */
	onSelectSpace: (spaceId: string) => void;
	/** When true, disables edit-related actions (for maps read-only view) */
	readOnly?: boolean;
	/** Called when user clicks "Create Space" — only rendered when provided */
	onCreateSpace?: () => void;
}

interface BuildingWithFloors {
	building: Place;
	floors: Place[];
}

/**
 * SpacesListPanel - Floor selector with grouped spaces list
 *
 * Features:
 * - Floor dropdown at top grouped by Building (using optgroups)
 * - Spaces grouped by space type with collapsible sections
 * - Empty state when no floor is selected
 * - Supports readOnly mode for non-editable views
 *
 * Used by both /places and /maps sidebars.
 */
export function SpacesListPanel({
	places,
	selectedFloorId,
	onFloorChange,
	spaces,
	selectedSpaceId,
	onSelectSpace,
	readOnly: _readOnly = false,
	onCreateSpace,
}: SpacesListPanelProps) {
	// Note: _readOnly is available for future use (e.g., hiding edit buttons)
	const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

	const { spaceTypes, isLoading: typesLoading } = useSpaceTypes();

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
			.filter((b) => b.floors.length > 0) // Only show buildings that have floors
			.sort((a, b) => a.building.name.localeCompare(b.building.name));
	}, [places]);

	// Group spaces by space_type_id
	const groupedSpaces = spaces.reduce(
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

	// Create a map of space type IDs to types
	const spaceTypeMap = spaceTypes.reduce(
		(acc, type) => {
			acc[type._id] = type;
			return acc;
		},
		{} as Record<string, SpaceType>,
	);

	const toggleGroup = (typeId: string) => {
		setExpandedGroups((prev) => {
			const next = new Set(prev);
			if (next.has(typeId)) {
				next.delete(typeId);
			} else {
				next.add(typeId);
			}
			return next;
		});
	};

	// Initialize all groups as expanded when spaces change
	useEffect(() => {
		// Calculate group keys directly from spaces to avoid dependency issues
		const typeIds = new Set(spaces.map((s) => s.space_type_id));
		if (typeIds.size > 0) {
			setExpandedGroups(typeIds);
		}
	}, [spaces]);

	// Sort types by name for consistent ordering
	const sortedTypeIds = Object.keys(groupedSpaces).sort((a, b) => {
		const nameA = spaceTypeMap[a]?.name || "Unknown";
		const nameB = spaceTypeMap[b]?.name || "Unknown";
		return nameA.localeCompare(nameB);
	});

	// Empty state - no floor selected
	if (!selectedFloorId) {
		return (
			<div className="space-y-3">
				{/* Floor dropdown */}
				<div>
					<label
						htmlFor="floor-select"
						className="block text-xs font-medium text-muted-foreground mb-1"
					>
						Select Floor
					</label>
					<select
						id="floor-select"
						value=""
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

				{/* Empty state message */}
				<div className="flex items-center justify-center py-8">
					<p className="text-sm text-muted-foreground text-center">Select a floor to view spaces</p>
				</div>
			</div>
		);
	}

	return (
		<div className="space-y-3">
			{/* Floor dropdown */}
			<div>
				<label
					htmlFor="floor-select-main"
					className="block text-xs font-medium text-muted-foreground mb-1"
				>
					Floor
				</label>
				<select
					id="floor-select-main"
					value={selectedFloorId}
					onChange={(e) => onFloorChange(e.target.value)}
					className="block w-full px-3 py-2 border border-border rounded-lg shadow-sm text-sm bg-input text-foreground focus:outline-none focus:ring-2 focus:ring-brand-pop focus:border-brand-pop"
				>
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

			{/* Create Space button */}
			{onCreateSpace && (
				<Button variant="secondary" size="sm" onClick={onCreateSpace} className="w-full text-xs">
					<Plus className="w-3 h-3 mr-1" />
					Create Space
				</Button>
			)}

			{/* Spaces list */}
			{typesLoading ? (
				<div className="flex items-center justify-center py-4">
					<Spinner size="sm" />
				</div>
			) : spaces.length === 0 ? (
				<div className="text-center py-4 text-sm text-muted-foreground">No spaces defined</div>
			) : (
				<div className="space-y-1">
					{sortedTypeIds.map((typeId) => {
						const spaceType = spaceTypeMap[typeId];
						const typeName = spaceType?.name || "Unknown Type";
						const typeSpaces = groupedSpaces[typeId];

						return (
							<CollapsibleGroup
								key={typeId}
								title={typeName}
								count={typeSpaces.length}
								expanded={expandedGroups.has(typeId)}
								onToggle={() => toggleGroup(typeId)}
							>
								<div className="space-y-0.5">
									{typeSpaces.map((space, index) => (
										<SelectableListItem
											key={space._id}
											name={space.label}
											index={index + 1}
											isSelected={space._id === selectedSpaceId}
											onClick={() => onSelectSpace(space._id)}
										/>
									))}
								</div>
							</CollapsibleGroup>
						);
					})}
				</div>
			)}
		</div>
	);
}
