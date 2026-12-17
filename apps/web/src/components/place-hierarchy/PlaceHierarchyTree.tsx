import { useState, useEffect, useMemo, useCallback } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import {
	DndContext,
	type DragEndEvent,
	closestCenter,
	KeyboardSensor,
	PointerSensor,
	useSensor,
	useSensors,
} from "@dnd-kit/core";
import {
	SortableContext,
	verticalListSortingStrategy,
	sortableKeyboardCoordinates,
} from "@dnd-kit/sortable";
import { CollapsibleGroup, SelectableListItem } from "@/components";
import { placesApi, type Place } from "@/lib/api";
import { Plus } from "lucide-react";
import { SortablePlaceItem } from "./SortablePlaceItem";

interface PlaceHierarchyTreeProps {
	/** Array of all places to build hierarchy from */
	places: Place[];
	/** Currently selected place ID */
	selectedPlaceId: string | null;
	/** Called when a place is selected */
	onSelectPlace: (placeId: string) => void;
	/** Optional callback when a floor is clicked (for tab switching) */
	onFloorClick?: (floorId: string) => void;
	/** If true, disables drag-and-drop reordering (for read-only views like /maps) */
	readOnly?: boolean;
	/** Optional callback to add a building under a site */
	onAddBuilding?: (siteId: string) => void;
	/** Optional callback to add a floor under a building */
	onAddFloor?: (buildingId: string) => void;
}

interface BuildingWithFloors {
	building: Place;
	floors: Place[];
}

interface SiteHierarchy {
	site: Place;
	buildings: BuildingWithFloors[];
}

/**
 * PlaceHierarchyTree - 3-level collapsible hierarchy display
 *
 * Shows places in hierarchical structure:
 * - Site (collapsible)
 *   - Building (collapsible)
 *     - Floor (selectable)
 *
 * Used by both /places and /maps for consistent hierarchy browsing.
 */
export function PlaceHierarchyTree({
	places,
	selectedPlaceId,
	onSelectPlace,
	onFloorClick,
	readOnly = false,
	onAddBuilding,
	onAddFloor,
}: PlaceHierarchyTreeProps) {
	const [expandedGroups, setExpandedGroups] = useState<Set<string>>(new Set());

	const queryClient = useQueryClient();

	// DnD sensors
	const sensors = useSensors(
		useSensor(PointerSensor, {
			activationConstraint: {
				distance: 8,
			},
		}),
		useSensor(KeyboardSensor, {
			coordinateGetter: sortableKeyboardCoordinates,
		}),
	);

	// Reposition mutation with optimistic updates
	const repositionMutation = useMutation({
		mutationFn: ({
			placeId,
			newPosition,
		}: {
			placeId: string;
			newPosition: number;
			// These are passed for optimistic update but not sent to API
			oldIndex?: number;
			newIndex?: number;
			siblings?: Place[];
		}) => placesApi.reposition(placeId, newPosition),
		onMutate: async ({ oldIndex, newIndex, siblings }) => {
			// Cancel outgoing refetches
			await queryClient.cancelQueries({ queryKey: ["places"] });

			// Snapshot previous value
			const previousPlaces = queryClient.getQueryData<Place[]>(["places"]);

			// Optimistically update the cache
			if (previousPlaces && siblings && oldIndex !== undefined && newIndex !== undefined) {
				// Calculate new orderKeys by swapping positions
				const movedPlace = siblings[oldIndex];
				const targetPlace = siblings[newIndex];

				if (movedPlace && targetPlace) {
					// Swap orderKeys optimistically
					const updatedPlaces = previousPlaces.map((p) => {
						if (p._id === movedPlace._id) {
							return { ...p, orderKey: targetPlace.orderKey };
						}
						if (p._id === targetPlace._id) {
							return { ...p, orderKey: movedPlace.orderKey };
						}
						return p;
					});
					queryClient.setQueryData(["places"], updatedPlaces);
				}
			}

			return { previousPlaces };
		},
		onError: (_err, _vars, context) => {
			// Rollback on error
			if (context?.previousPlaces) {
				queryClient.setQueryData(["places"], context.previousPlaces);
			}
		},
		onSettled: () => {
			// Always refetch to ensure sync with server
			queryClient.invalidateQueries({ queryKey: ["places"] });
		},
	});

	// Sort helper - by orderKey if available, else by name
	const sortByOrderKey = useCallback((a: Place, b: Place) => {
		if (a.orderKey && b.orderKey) {
			return a.orderKey.localeCompare(b.orderKey);
		}
		return a.name.localeCompare(b.name);
	}, []);

	// Build hierarchy: Site → Building → Floor (sorted by orderKey)
	const hierarchy = useMemo((): SiteHierarchy[] => {
		const sites = places.filter((p) => p.type === "Site").sort(sortByOrderKey);

		return sites.map((site) => {
			const buildings = places
				.filter((p) => p.type === "Building" && p.parent_id === site._id)
				.sort(sortByOrderKey);

			const buildingsWithFloors = buildings.map((building) => {
				const floors = places
					.filter((p) => p.type === "Floor" && p.parent_id === building._id)
					.sort(sortByOrderKey);
				return { building, floors };
			});

			return { site, buildings: buildingsWithFloors };
		});
	}, [places, sortByOrderKey]);

	// Handle drag end for reordering
	const handleDragEnd = useCallback(
		(event: DragEndEvent, siblings: Place[]) => {
			const { active, over } = event;
			if (!over || active.id === over.id) return;

			const oldIndex = siblings.findIndex((p) => p._id === active.id);
			const newIndex = siblings.findIndex((p) => p._id === over.id);

			if (oldIndex === -1 || newIndex === -1) return;

			// newPosition is 1-based
			const newPosition = newIndex + 1;
			repositionMutation.mutate({
				placeId: active.id as string,
				newPosition,
				oldIndex,
				newIndex,
				siblings,
			});
		},
		[repositionMutation],
	);

	// Get all group keys for initial expansion
	const groupKeys = useMemo(() => {
		const keys: string[] = [];
		for (const { site, buildings } of hierarchy) {
			keys.push(`site-${site._id}`);
			for (const { building } of buildings) {
				keys.push(`building-${building._id}`);
			}
		}
		return keys.join(",");
	}, [hierarchy]);

	// Initialize all groups as expanded
	useEffect(() => {
		if (groupKeys) {
			setExpandedGroups(new Set(groupKeys.split(",")));
		}
	}, [groupKeys]);

	const toggleGroup = (key: string) => {
		setExpandedGroups((prev) => {
			const next = new Set(prev);
			if (next.has(key)) {
				next.delete(key);
			} else {
				next.add(key);
			}
			return next;
		});
	};

	const handleFloorClick = (floorId: string) => {
		onSelectPlace(floorId);
		onFloorClick?.(floorId);
	};

	if (places.length === 0) {
		return (
			<div className="flex items-center justify-center p-4">
				<p className="text-sm text-muted-foreground text-center">No places defined</p>
			</div>
		);
	}

	// Get all sites as a flat array for DnD
	const allSites = useMemo(() => hierarchy.map((h) => h.site), [hierarchy]);

	// Render floor items - either sortable or read-only
	const renderFloors = (floors: Place[]) => {
		if (floors.length === 0) {
			return <p className="text-xs text-muted-foreground px-2 py-1">No floors</p>;
		}

		if (readOnly) {
			return floors.map((floor, index) => (
				<SelectableListItem
					key={floor._id}
					name={floor.name}
					index={index + 1}
					isSelected={floor._id === selectedPlaceId}
					onClick={() => handleFloorClick(floor._id)}
				/>
			));
		}

		return floors.map((floor, index) => (
			<SortablePlaceItem
				key={floor._id}
				place={floor}
				index={index + 1}
				isSelected={floor._id === selectedPlaceId}
				onClick={() => handleFloorClick(floor._id)}
			/>
		));
	};

	// Inline add button for tree headers
	const renderAddButton = (label: string, onClick: () => void) => (
		<button
			type="button"
			onClick={onClick}
			className="inline-flex items-center gap-0.5 text-xs text-muted-foreground hover:text-foreground transition-colors"
		>
			<Plus className="w-3 h-3" aria-hidden="true" />
			{label}
		</button>
	);

	// Read-only version without DnD
	if (readOnly) {
		return (
			<div className="space-y-1">
				{hierarchy.map(({ site, buildings }) => (
					<CollapsibleGroup
						key={site._id}
						title={site.name}
						count={buildings.reduce((sum, b) => sum + b.floors.length, 0)}
						expanded={expandedGroups.has(`site-${site._id}`)}
						onToggle={() => toggleGroup(`site-${site._id}`)}
						action={
							onAddBuilding ? renderAddButton("Building", () => onAddBuilding(site._id)) : undefined
						}
					>
						<div className="space-y-1">
							{buildings.map(({ building, floors }) => (
								<CollapsibleGroup
									key={building._id}
									title={building.name}
									count={floors.length}
									expanded={expandedGroups.has(`building-${building._id}`)}
									onToggle={() => toggleGroup(`building-${building._id}`)}
									action={
										onAddFloor
											? renderAddButton("Floor", () => onAddFloor(building._id))
											: undefined
									}
								>
									<div className="space-y-0.5">{renderFloors(floors)}</div>
								</CollapsibleGroup>
							))}
							{buildings.length === 0 && (
								<p className="text-xs text-muted-foreground px-2 py-1">No buildings</p>
							)}
						</div>
					</CollapsibleGroup>
				))}
			</div>
		);
	}

	// Editable version with DnD
	return (
		<div className="space-y-1">
			{/* Sites level - sortable */}
			<DndContext
				sensors={sensors}
				collisionDetection={closestCenter}
				onDragEnd={(e) => handleDragEnd(e, allSites)}
			>
				<SortableContext items={allSites.map((s) => s._id)} strategy={verticalListSortingStrategy}>
					{hierarchy.map(({ site, buildings }) => (
						<CollapsibleGroup
							key={site._id}
							title={site.name}
							count={buildings.reduce((sum, b) => sum + b.floors.length, 0)}
							expanded={expandedGroups.has(`site-${site._id}`)}
							onToggle={() => toggleGroup(`site-${site._id}`)}
						>
							<div className="space-y-1">
								{/* Buildings level - sortable within site */}
								<DndContext
									sensors={sensors}
									collisionDetection={closestCenter}
									onDragEnd={(e) =>
										handleDragEnd(
											e,
											buildings.map((b) => b.building),
										)
									}
								>
									<SortableContext
										items={buildings.map((b) => b.building._id)}
										strategy={verticalListSortingStrategy}
									>
										{buildings.map(({ building, floors }) => (
											<CollapsibleGroup
												key={building._id}
												title={building.name}
												count={floors.length}
												expanded={expandedGroups.has(`building-${building._id}`)}
												onToggle={() => toggleGroup(`building-${building._id}`)}
											>
												{/* Floors level - sortable within building */}
												<DndContext
													sensors={sensors}
													collisionDetection={closestCenter}
													onDragEnd={(e) => handleDragEnd(e, floors)}
												>
													<SortableContext
														items={floors.map((f) => f._id)}
														strategy={verticalListSortingStrategy}
													>
														<div className="space-y-0.5">{renderFloors(floors)}</div>
													</SortableContext>
												</DndContext>
											</CollapsibleGroup>
										))}
									</SortableContext>
								</DndContext>
								{buildings.length === 0 && (
									<p className="text-xs text-muted-foreground px-2 py-1">No buildings</p>
								)}
							</div>
						</CollapsibleGroup>
					))}
				</SortableContext>
			</DndContext>
		</div>
	);
}
