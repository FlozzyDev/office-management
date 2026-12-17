import type { Amenity, Space, SpaceType } from "@/lib/api";
import { cn } from "@/lib/utils";
import type { CardMode } from "@/types/card";
import { useDroppable } from "@dnd-kit/core";
import { useSortable } from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import { GripVertical } from "lucide-react";

// Space-specific card sizes (different from User cards)
export const SPACE_CARD_SIZES = {
	full: { width: 200, height: 120 },
	small: { width: 90, height: 90 },
	mini: { width: 40, height: 40 },
} as const;

interface SpaceCardProps {
	space: Space;
	spaceType?: SpaceType;
	amenities?: Amenity[];
	isSelected?: boolean;
	isDropTarget?: boolean;
	/** Whether the card should appear dimmed (doesn't match current filter) */
	isDimmed?: boolean;
	mode?: CardMode;
	displayIndex?: number;
	x?: number;
	y?: number;
	onClick?: () => void;
	onSelect?: (multiSelect: boolean) => void;
	onShiftSelect?: () => void;
	/** Enable sort drag with grip handle */
	sortable?: boolean;
	/** Disable sort drag (e.g., in filtered/grouped view) */
	sortDisabled?: boolean;
	/** SpaceGroup color to display on mini mode cards */
	groupColor?: string;
}

// Get a color based on space type
function getSpaceTypeColor(spaceType?: SpaceType): string {
	if (!spaceType) return "bg-gray-100";

	// Use the first letter of the type name to generate a consistent color
	const name = spaceType.name.toLowerCase();
	if (name.includes("desk")) return "bg-blue-100";
	if (name.includes("meeting")) return "bg-purple-100";
	if (name.includes("phone")) return "bg-green-100";
	if (name.includes("common")) return "bg-orange-100";
	if (name.includes("office")) return "bg-teal-100";
	return "bg-gray-100";
}

function getSpaceTypeTextColor(spaceType?: SpaceType): string {
	if (!spaceType) return "text-gray-700";

	const name = spaceType.name.toLowerCase();
	if (name.includes("desk")) return "text-blue-700";
	if (name.includes("meeting")) return "text-purple-700";
	if (name.includes("phone")) return "text-green-700";
	if (name.includes("common")) return "text-orange-700";
	if (name.includes("office")) return "text-teal-700";
	return "text-gray-700";
}

// Sub-component for Full mode content
function SpaceCardFull({
	space,
	spaceType,
	amenities = [],
	displayIndex,
}: {
	space: Space;
	spaceType?: SpaceType;
	amenities?: Amenity[];
	displayIndex?: number;
}) {
	// Get space's amenities
	const spaceAmenities = amenities.filter((a) => space.amenity_ids?.includes(a._id));

	return (
		<>
			{/* Index badge - subtle in top right */}
			{displayIndex !== undefined && displayIndex > 0 && (
				<span className="absolute top-2 right-8 text-xs text-muted-foreground tabular-nums">
					#{displayIndex}
				</span>
			)}

			{/* Space info */}
			<div className="flex-1 min-w-0">
				{/* Name and Label */}
				<div className="flex items-start gap-2 mb-1">
					<div className="flex-1 min-w-0">
						<h3 className="font-medium text-foreground text-sm truncate">
							{space.name || space.label}
						</h3>
						{space.name && (
							<code className="text-xs text-muted-foreground font-mono">{space.label}</code>
						)}
					</div>
				</div>

				{/* Type badge and capacity */}
				<div className="flex items-center gap-2 mt-2">
					{spaceType && (
						<span
							className={cn(
								"text-[10px] font-medium px-1.5 py-0.5 rounded-full",
								getSpaceTypeColor(spaceType),
								getSpaceTypeTextColor(spaceType),
							)}
						>
							{spaceType.name}
						</span>
					)}
					{space.capacity && (
						<span className="text-[10px] text-muted-foreground">Cap: {space.capacity}</span>
					)}
				</div>

				{/* Amenities */}
				{spaceAmenities.length > 0 && (
					<div className="flex flex-wrap gap-1 mt-2">
						{spaceAmenities.slice(0, 3).map((amenity) => (
							<span
								key={amenity._id}
								className="text-[9px] px-1 py-0.5 rounded bg-muted text-muted-foreground"
							>
								{amenity.name}
							</span>
						))}
						{spaceAmenities.length > 3 && (
							<span className="text-[9px] text-muted-foreground">+{spaceAmenities.length - 3}</span>
						)}
					</div>
				)}
			</div>

			{/* Availability indicator */}
			<div className="absolute bottom-2 right-2">
				<span
					className={cn(
						"w-2 h-2 rounded-full block",
						space.is_reservable ? "bg-green-500" : "bg-red-500",
					)}
					title={space.is_reservable ? "Reservable" : "Not reservable"}
				/>
			</div>
		</>
	);
}

// Sub-component for Small mode content
function SpaceCardSmall({
	space,
	spaceType,
	displayIndex,
}: {
	space: Space;
	spaceType?: SpaceType;
	displayIndex?: number;
}) {
	return (
		<div className="flex flex-col items-center justify-center h-full text-center relative">
			{/* Index badge - small in top left */}
			{displayIndex !== undefined && displayIndex > 0 && (
				<span className="absolute top-0 left-0 px-1.5 py-0.5 rounded text-[10px] font-medium tabular-nums bg-muted text-muted-foreground">
					{displayIndex}
				</span>
			)}

			{/* Label */}
			<code className="text-xs font-mono font-semibold text-foreground mb-1">{space.label}</code>

			{/* Type badge */}
			{spaceType && (
				<span
					className={cn(
						"text-[9px] font-medium px-1.5 py-0.5 rounded-full",
						getSpaceTypeColor(spaceType),
						getSpaceTypeTextColor(spaceType),
					)}
				>
					{spaceType.name}
				</span>
			)}
		</div>
	);
}

// Sub-component for Mini mode content
function SpaceCardMini({
	displayIndex,
	groupColor,
}: {
	displayIndex?: number;
	groupColor?: string;
}) {
	// Use group color if provided, otherwise use subtle dark styling
	const bgStyle = groupColor ? { backgroundColor: groupColor } : undefined;
	const bgClass = groupColor ? "" : "bg-zinc-700";

	return (
		<div
			className={cn(
				"flex items-center justify-center h-full rounded-md border",
				bgClass,
				groupColor ? "border-transparent" : "border-zinc-500",
			)}
			style={bgStyle}
		>
			{displayIndex !== undefined && displayIndex > 0 ? (
				<span
					className={cn(
						"text-sm font-semibold tabular-nums",
						groupColor ? "text-white" : "text-zinc-300",
					)}
				>
					{displayIndex}
				</span>
			) : (
				<span className={groupColor ? "text-white/50" : "text-zinc-400"}>?</span>
			)}
		</div>
	);
}

export function SpaceCard({
	space,
	spaceType,
	amenities = [],
	isSelected = false,
	isDropTarget = false,
	isDimmed = false,
	mode = "mini",
	displayIndex,
	x,
	y,
	onClick,
	onSelect,
	onShiftSelect,
	sortable = false,
	sortDisabled = false,
	groupColor,
}: SpaceCardProps) {
	// Make this card a drop target for amenities/groups
	const {
		setNodeRef: setDroppableRef,
		isOver,
		active,
	} = useDroppable({
		id: `space:${space._id}`,
		data: {
			type: "space",
			spaceId: space._id,
		},
	});

	// Sortable for reordering (handle only)
	const {
		attributes: sortableAttributes,
		listeners: sortableListeners,
		setNodeRef: setSortableRef,
		transform: sortableTransform,
		transition: sortableTransition,
		isDragging: isSortDragging,
	} = useSortable({
		id: space._id,
		disabled: !sortable || sortDisabled,
	});

	// Check what's being dragged over this card
	const dragType = active?.data?.current?.type as string | undefined;
	const isValidDrop = isOver && (dragType === "amenity" || dragType === "group");

	// Get dimensions based on mode
	const cardWidth = SPACE_CARD_SIZES[mode].width;
	const cardHeight = SPACE_CARD_SIZES[mode].height;

	// Merge refs for both droppable and sortable
	const setNodeRef = (node: HTMLElement | null) => {
		setDroppableRef(node);
		setSortableRef(node);
	};

	const handleClick = (e: React.MouseEvent) => {
		e.stopPropagation();
		if (e.shiftKey) {
			// Shift+click = range select
			e.preventDefault();
			onShiftSelect?.();
		} else if (e.metaKey || e.ctrlKey) {
			// Ctrl/Cmd+click = toggle in selection
			e.preventDefault();
			onSelect?.(true);
		} else {
			// Normal click = single select
			onClick?.();
		}
	};

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === "Enter" || e.key === " ") {
			e.preventDefault();
			onClick?.();
		}
	};

	// Padding and corner rounding based on mode
	const modeStyles = {
		full: "p-3 rounded-xl",
		small: "p-1 rounded-lg",
		mini: "rounded-md overflow-hidden",
	};

	// Position style (only if x, y provided)
	const positionStyle =
		x !== undefined && y !== undefined ? { position: "absolute" as const, left: x, top: y } : {};

	// Sortable style
	const sortableStyle = {
		transform: CSS.Transform.toString(sortableTransform),
		transition: sortableTransition,
		zIndex: isSortDragging ? 100 : undefined,
	};

	return (
		<div
			ref={setNodeRef}
			data-space-id={space._id}
			onClick={handleClick}
			onKeyDown={handleKeyDown}
			// biome-ignore lint/a11y/noNoninteractiveTabindex: div is interactive (card with click and keyboard handlers)
			tabIndex={0}
			className={cn(
				"bg-card border border-border select-none",
				modeStyles[mode],
				"transition-all duration-150 ease-out",
				"hover:shadow-md hover:border-border/80 hover:scale-105",
				"focus:outline-none focus:ring-2 focus:ring-brand-pop focus:ring-offset-2",
				"cursor-pointer group",
				isSelected && "ring-2 ring-primary ring-offset-2 ring-offset-background",
				// Valid drop target highlight
				isValidDrop && "ring-2 ring-brand-pop bg-brand-pop/10 scale-105",
				// Bulk drop target highlight (for multi-selection)
				isDropTarget && !isValidDrop && "ring-2 ring-primary/60 bg-primary/5",
				// Dim non-matching spaces when filtering
				isDimmed && "opacity-30 grayscale hover:opacity-60 hover:grayscale-0",
				// Sort dragging state
				isSortDragging && "opacity-50 shadow-lg",
			)}
			style={{
				...positionStyle,
				...sortableStyle,
				width: cardWidth,
				height: cardHeight,
			}}
			aria-selected={isSelected}
			aria-label={`${space.name || space.label}${spaceType ? `, ${spaceType.name}` : ""}`}
		>
			{/* Sort handle - only show in full mode when sortable */}
			{sortable && mode === "full" && !sortDisabled && (
				<div
					{...sortableAttributes}
					{...sortableListeners}
					className={cn(
						"absolute top-2 left-2 p-1 rounded cursor-grab active:cursor-grabbing z-10",
						"opacity-40 group-hover:opacity-100 transition-opacity",
						"hover:bg-muted-foreground/10",
					)}
					onClick={(e) => e.stopPropagation()}
				>
					<GripVertical className="w-3 h-3 text-muted-foreground" aria-hidden="true" />
				</div>
			)}

			{/* Selection checkbox - only show in full mode */}
			{mode === "full" && (
				<div
					className={cn(
						"absolute top-2 right-2 transition-opacity z-10",
						isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100",
					)}
				>
					<button
						type="button"
						onClick={(e) => {
							e.stopPropagation();
							onSelect?.(true);
						}}
						className={cn(
							"w-5 h-5 rounded border-2 flex items-center justify-center transition-colors",
							isSelected
								? "bg-primary border-primary text-primary-foreground"
								: "border-muted-foreground/40 hover:border-muted-foreground",
						)}
						aria-label={isSelected ? "Deselect space" : "Select space"}
					>
						{isSelected && (
							<svg className="w-3 h-3" fill="currentColor" viewBox="0 0 20 20" aria-hidden="true">
								<path
									fillRule="evenodd"
									d="M16.707 5.293a1 1 0 010 1.414l-8 8a1 1 0 01-1.414 0l-4-4a1 1 0 011.414-1.414L8 12.586l7.293-7.293a1 1 0 011.414 0z"
									clipRule="evenodd"
								/>
							</svg>
						)}
					</button>
				</div>
			)}

			{/* Drop indicator - only in full and small modes */}
			{isValidDrop && mode !== "mini" && (
				<div className="absolute inset-0 rounded-xl border-2 border-dashed border-brand-pop bg-brand-pop/5 flex items-center justify-center pointer-events-none z-20">
					<span className="text-xs font-medium text-brand-pop bg-card px-2 py-1 rounded">
						Drop to assign {dragType}
					</span>
				</div>
			)}

			{/* Mode-specific content */}
			{mode === "full" && (
				<SpaceCardFull
					space={space}
					spaceType={spaceType}
					amenities={amenities}
					displayIndex={displayIndex}
				/>
			)}
			{mode === "small" && (
				<SpaceCardSmall space={space} spaceType={spaceType} displayIndex={displayIndex} />
			)}
			{mode === "mini" && <SpaceCardMini displayIndex={displayIndex} groupColor={groupColor} />}
		</div>
	);
}
