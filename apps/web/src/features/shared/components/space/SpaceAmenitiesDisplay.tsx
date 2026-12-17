import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	Input,
} from "@/components";
import { useAmenities } from "@/hooks/useAmenities";
import { Plus, X } from "lucide-react";
import { useMemo, useState } from "react";

interface SpaceAmenitiesDisplayProps {
	/** Currently selected amenity IDs */
	selectedAmenityIds: string[];
	/** Display mode */
	mode: "view" | "edit";
	/** Callback to add an amenity (edit mode only) */
	onAmenityAdd?: (amenityId: string) => void;
	/** Callback to remove an amenity (edit mode only) */
	onAmenityRemove?: (amenityId: string) => void;
}

/**
 * SpaceAmenitiesDisplay - Shows amenities as pills
 * In edit mode, allows adding/removing amenities via dropdown
 */
export function SpaceAmenitiesDisplay({
	selectedAmenityIds,
	mode,
	onAmenityAdd,
	onAmenityRemove,
}: SpaceAmenitiesDisplayProps) {
	const [searchQuery, setSearchQuery] = useState("");
	const [isOpen, setIsOpen] = useState(false);

	const isEditable = mode === "edit";

	// Fetch all amenities
	const { amenities: allAmenities } = useAmenities();

	// Selected amenities
	const selectedAmenities = allAmenities.filter((a) => selectedAmenityIds.includes(a._id));

	// Available amenities (not yet selected, filtered by search)
	const availableAmenities = useMemo(() => {
		const notSelected = allAmenities.filter((a) => !selectedAmenityIds.includes(a._id));
		if (!searchQuery) return notSelected;
		const query = searchQuery.toLowerCase();
		return notSelected.filter((a) => a.name.toLowerCase().includes(query));
	}, [allAmenities, selectedAmenityIds, searchQuery]);

	const handleAdd = (amenityId: string) => {
		onAmenityAdd?.(amenityId);
		setSearchQuery("");
		setIsOpen(false);
	};

	return (
		<div>
			<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
				Amenities
			</h3>

			<div className="flex flex-wrap gap-1.5">
				{/* Amenity pills */}
				{selectedAmenities.map((amenity) => (
					<span
						key={amenity._id}
						className="inline-flex items-center gap-1 px-2 py-0.5 text-xs bg-brand-pop/10 text-brand-pop rounded-full"
					>
						{amenity.name}
						{isEditable && (
							<button
								type="button"
								onClick={() => onAmenityRemove?.(amenity._id)}
								className="hover:bg-brand-pop/20 rounded-full p-0.5"
								aria-label={`Remove ${amenity.name}`}
							>
								<X className="w-3 h-3" aria-hidden="true" />
							</button>
						)}
					</span>
				))}

				{/* Add button with dropdown (edit mode only) */}
				{isEditable && (
					<DropdownMenu open={isOpen} onOpenChange={setIsOpen}>
						<DropdownMenuTrigger asChild>
							<button
								type="button"
								className="inline-flex items-center gap-1 px-2 py-0.5 text-xs bg-muted text-muted-foreground rounded-full hover:bg-muted-foreground/20 transition-colors"
							>
								<Plus className="w-3 h-3" aria-hidden="true" />
								Add
							</button>
						</DropdownMenuTrigger>
						<DropdownMenuContent className="w-56" align="start">
							<div className="p-2">
								<Input
									placeholder="Search amenities..."
									value={searchQuery}
									onChange={(e) => setSearchQuery(e.target.value)}
									className="h-8 text-sm"
									autoFocus
								/>
							</div>
							<div className="max-h-40 overflow-y-auto">
								{availableAmenities.length === 0 ? (
									<p className="text-xs text-muted-foreground text-center py-2">
										{searchQuery ? "No matches" : "All amenities added"}
									</p>
								) : (
									availableAmenities.map((amenity) => (
										<DropdownMenuItem key={amenity._id} onClick={() => handleAdd(amenity._id)}>
											{amenity.name}
										</DropdownMenuItem>
									))
								)}
							</div>
						</DropdownMenuContent>
					</DropdownMenu>
				)}
			</div>

			{selectedAmenities.length === 0 && (
				<p className="text-xs text-muted-foreground mt-2">
					{isEditable ? "No amenities. Click + to add." : "No amenities configured."}
				</p>
			)}
		</div>
	);
}
