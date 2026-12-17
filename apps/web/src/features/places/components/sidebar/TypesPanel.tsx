import { FilterByButton, Spinner } from "@/components";
import { useSpaceTypes } from "@/hooks/useSpaceTypes";
import type { Space, SpaceType } from "@/lib/api";
import { cn } from "@/lib/utils";
import { Box, Check } from "lucide-react";
import { useMemo } from "react";
import { usePlacesUIStore } from "../../store";

interface TypesPanelProps {
	spaces: Space[];
	isLoading?: boolean;
	// Filter mode props
	isFilterMode?: boolean;
	selectedFilterIds?: string[];
	onEnterFilterMode?: () => void;
	onSelectFilter?: (typeId: string) => void;
	onClearFilter?: () => void;
}

/**
 * TypesPanel - Space Types list with filter support (no Add button)
 *
 * Features:
 * - FilterByButton to filter spaces by type
 * - Click type to view details
 * - Shows space count per type
 */
export function TypesPanel({
	spaces,
	isLoading = false,
	isFilterMode = false,
	selectedFilterIds = [],
	onEnterFilterMode,
	onSelectFilter,
	onClearFilter,
}: TypesPanelProps) {
	const { openSpaceTypeDetail, detailPanelType, detailPanelId } = usePlacesUIStore();

	// Selected type is the one with its detail panel open
	const selectedTypeId = detailPanelType === "space-type" ? detailPanelId : null;

	// Fetch space types
	const { spaceTypes, isLoading: typesLoading } = useSpaceTypes();

	// Count spaces per type
	const typeCounts = useMemo(() => {
		const counts = new Map<string, number>();
		for (const space of spaces) {
			const typeId = space.space_type_id;
			counts.set(typeId, (counts.get(typeId) || 0) + 1);
		}
		return counts;
	}, [spaces]);

	const hasActiveFilter = isFilterMode && selectedFilterIds.length > 0;

	// Sort types alphabetically
	const sortedTypes = useMemo(() => {
		return [...spaceTypes].sort((a, b) => a.name.localeCompare(b.name));
	}, [spaceTypes]);

	const handleClick = (type: SpaceType) => {
		if (isFilterMode && onSelectFilter) {
			onSelectFilter(type._id);
		} else {
			openSpaceTypeDetail(type._id);
		}
	};

	if (isLoading || typesLoading) {
		return (
			<div className="flex items-center justify-center py-8">
				<Spinner size="sm" />
			</div>
		);
	}

	return (
		<div className="space-y-3">
			{/* Header with filter button only (no Add for types) */}
			<div className="flex items-center justify-between px-1">
				{onEnterFilterMode && onClearFilter ? (
					<FilterByButton
						isFilterMode={isFilterMode}
						hasActiveFilter={hasActiveFilter}
						onEnterFilterMode={onEnterFilterMode}
						onClearFilter={onClearFilter}
					/>
				) : (
					<span className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
						Space Types
					</span>
				)}
			</div>

			{/* Types list */}
			<div className="space-y-1">
				{sortedTypes.length === 0 ? (
					<div className="text-center py-6 text-sm text-muted-foreground">
						No space types defined yet
					</div>
				) : (
					sortedTypes.map((type) => (
						<TypeItem
							key={type._id}
							type={type}
							count={typeCounts.get(type._id) || 0}
							isSelected={selectedTypeId === type._id}
							isFilterMode={isFilterMode}
							isFilterSelected={selectedFilterIds.includes(type._id)}
							onClick={() => handleClick(type)}
						/>
					))
				)}
			</div>

			{/* Info footer */}
			<div className="px-1 pt-2 border-t border-border">
				<p className="text-xs text-muted-foreground">
					{isFilterMode ? "Select a type to filter spaces" : "Click to view type details"}
				</p>
			</div>
		</div>
	);
}

interface TypeItemProps {
	type: SpaceType;
	count: number;
	isSelected: boolean;
	isFilterMode: boolean;
	isFilterSelected: boolean;
	onClick: () => void;
}

function TypeItem({
	type,
	count,
	isSelected,
	isFilterMode,
	isFilterSelected,
	onClick,
}: TypeItemProps) {
	return (
		<button
			type="button"
			className={cn(
				"group flex items-center gap-2 px-2 py-2 rounded-lg w-full text-left",
				"transition-colors duration-150 cursor-pointer",
				"hover:bg-muted",
				isSelected && !isFilterMode && "bg-muted ring-1 ring-brand-pop",
				isFilterSelected && "bg-primary-50 ring-1 ring-primary-300",
			)}
			onClick={onClick}
		>
			{/* Filter mode: Checkbox */}
			{isFilterMode ? (
				<div
					className={cn(
						"w-5 h-5 rounded border-2 flex items-center justify-center transition-all flex-shrink-0",
						isFilterSelected
							? "bg-primary-500 border-primary-500"
							: "border-muted-foreground/40 bg-background group-hover:border-muted-foreground",
					)}
				>
					{isFilterSelected && <Check className="w-3 h-3 text-white" aria-hidden="true" />}
				</div>
			) : (
				<Box className="w-4 h-4 text-muted-foreground flex-shrink-0" aria-hidden="true" />
			)}

			{/* Type info */}
			<div className="flex-1 min-w-0">
				<div className="text-sm font-medium text-foreground truncate">{type.name}</div>
				{type.prefix && <div className="text-xs text-muted-foreground">Prefix: {type.prefix}</div>}
			</div>

			{/* Count */}
			<div className="flex items-center gap-1 text-xs text-muted-foreground flex-shrink-0">
				<span>{count} spaces</span>
			</div>
		</button>
	);
}
