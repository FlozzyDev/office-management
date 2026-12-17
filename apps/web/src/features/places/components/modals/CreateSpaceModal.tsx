import {
	AlertBanner,
	Button,
	Card,
	CardContent,
	CardHeader,
	CardTitle,
	TabButtons,
} from "@/components";
import { amenitiesApi, spaceTypesApi, spacesApi } from "@/lib/api";
import type { CreateSpaceRequest } from "@/lib/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { generateDefaultName, generateNextLabels } from "../../utils/labelGeneration";
import { BulkCreationSection } from "../forms/BulkCreationSection";

type CreateMode = "single" | "bulk";

const MODE_OPTIONS: { value: CreateMode; label: string }[] = [
	{ value: "single", label: "Single" },
	{ value: "bulk", label: "Bulk" },
];

interface CreateSpaceModalProps {
	isOpen: boolean;
	onClose: () => void;
	floorId: string;
	onCreated?: (space: {
		_id: string;
		label: string;
		spaceTypeName?: string;
		capacity?: number;
	}) => void;
}

/**
 * CreateSpaceModal - Modal dialog for creating new spaces
 * Supports single creation and bulk creation with auto-generated labels
 */
export function CreateSpaceModal({ isOpen, onClose, floorId, onCreated }: CreateSpaceModalProps) {
	const queryClient = useQueryClient();

	// Mode state
	const [mode, setMode] = useState<CreateMode>("single");

	// Shared state
	const [spaceTypeId, setSpaceTypeId] = useState("");
	const [isReservable, setIsReservable] = useState(true);
	const [selectedAmenities, setSelectedAmenities] = useState<string[]>([]);
	const [error, setError] = useState<string | null>(null);

	// Bulk mode state
	const [bulkQuantity, setBulkQuantity] = useState(1);

	// Fetch space types
	const { data: spaceTypes = [] } = useQuery({
		queryKey: ["spaceTypes"],
		queryFn: spaceTypesApi.list,
		enabled: isOpen,
	});

	// Fetch existing spaces for gap-filling
	const { data: existingSpaces = [] } = useQuery({
		queryKey: ["spaces", floorId],
		queryFn: () => spacesApi.listByPlace(floorId),
		enabled: isOpen,
	});

	// When linking to a section, only allow Meeting Room or Office
	const LINKABLE_TYPES = ["Meeting Room", "Office"];
	const availableSpaceTypes = onCreated
		? spaceTypes.filter((t) => LINKABLE_TYPES.includes(t.name))
		: spaceTypes;

	// Get the selected space type
	const selectedSpaceType = spaceTypes.find((t) => t._id === spaceTypeId);

	// Fetch amenities
	const { data: amenities = [] } = useQuery({
		queryKey: ["amenities"],
		queryFn: amenitiesApi.list,
		enabled: isOpen,
	});

	// Calculate capacity based on SpaceType
	const defaultCapacity = useMemo(() => {
		if (!selectedSpaceType) return 2;
		return selectedSpaceType.is_single_capacity ? 1 : 2;
	}, [selectedSpaceType]);

	// Generate preview for bulk mode
	const bulkPreview = useMemo(() => {
		if (mode !== "bulk" || !selectedSpaceType) return [];
		const labels = generateNextLabels(selectedSpaceType, existingSpaces, bulkQuantity);
		return labels.map((label) => ({
			label,
			name: generateDefaultName(label, selectedSpaceType),
		}));
	}, [mode, selectedSpaceType, existingSpaces, bulkQuantity]);

	const createMutation = useMutation({
		mutationFn: async () => {
			if (!spaceTypeId) {
				throw new Error("Please select a space type.");
			}

			if (mode === "single" && selectedSpaceType) {
				// Single creation - auto-generate label
				const labels = generateNextLabels(selectedSpaceType, existingSpaces, 1);
				const label = labels[0];
				const name = generateDefaultName(label, selectedSpaceType);

				const data: CreateSpaceRequest = {
					place_id: floorId,
					space_type_id: spaceTypeId,
					label,
					name,
					capacity: defaultCapacity,
					amenity_ids: selectedAmenities,
					is_reservable: isReservable,
				};
				return spacesApi.create(data);
			}

			// Bulk creation - create spaces one by one with generated labels
			const results = [];
			for (const item of bulkPreview) {
				const data: CreateSpaceRequest = {
					place_id: floorId,
					space_type_id: spaceTypeId,
					label: item.label,
					name: item.name,
					capacity: defaultCapacity,
					amenity_ids: selectedAmenities,
					is_reservable: isReservable,
				};
				const space = await spacesApi.create(data);
				results.push(space);
			}
			return results;
		},
		onSuccess: (result) => {
			queryClient.invalidateQueries({ queryKey: ["spaces", floorId] });
			if (mode === "single" && result && !Array.isArray(result) && onCreated) {
				onCreated({
					_id: result._id,
					label: result.label,
					spaceTypeName: selectedSpaceType?.name,
					capacity: defaultCapacity,
				});
			}
			handleClose();
		},
		onError: (err: Error) => {
			setError(err.message);
		},
	});

	const handleClose = () => {
		setMode("single");
		setSpaceTypeId("");
		setIsReservable(true);
		setSelectedAmenities([]);
		setError(null);
		setBulkQuantity(1);
		onClose();
	};

	const handleSpaceTypeChange = (newTypeId: string) => {
		setSpaceTypeId(newTypeId);
		// Apply defaults from the selected space type
		const newType = spaceTypes.find((t) => t._id === newTypeId);
		if (newType) {
			setIsReservable(newType.is_reservable_default);
		}
	};

	const toggleAmenity = (amenityId: string) => {
		setSelectedAmenities((prev) =>
			prev.includes(amenityId) ? prev.filter((id) => id !== amenityId) : [...prev, amenityId],
		);
	};

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		setError(null);
		createMutation.mutate();
	};

	if (!isOpen) return null;

	const canSubmit = spaceTypeId && (mode === "single" || (mode === "bulk" && bulkQuantity > 0));

	return (
		<div className="fixed inset-0 bg-black/50 flex items-center justify-center z-50">
			<Card className="w-full max-w-md mx-4 max-h-[90vh] overflow-y-auto">
				<CardHeader>
					<CardTitle>Create Space</CardTitle>
				</CardHeader>
				<CardContent>
					<form onSubmit={handleSubmit} className="space-y-4">
						{error && <AlertBanner variant="error" message={error} />}

						{/* Mode Tabs - hidden when linking to a section (single only) */}
						{!onCreated && (
							<TabButtons<CreateMode> options={MODE_OPTIONS} activeTab={mode} onChange={setMode} />
						)}

						{/* Space Type Selector */}
						<div className="space-y-1">
							<label
								htmlFor="spaceType"
								className="block text-sm font-medium text-muted-foreground"
							>
								Space Type
							</label>
							<select
								id="spaceType"
								value={spaceTypeId}
								onChange={(e) => handleSpaceTypeChange(e.target.value)}
								className="block w-full px-3 py-2 border border-border rounded-lg shadow-sm text-sm bg-input text-foreground focus:outline-none focus:ring-2 focus:ring-brand-pop focus:border-brand-pop"
								required
							>
								<option value="">Select a type...</option>
								{availableSpaceTypes.map((type) => (
									<option key={type._id} value={type._id}>
										{type.name}
									</option>
								))}
							</select>
						</div>

						{/* Bulk Mode Content */}
						{mode === "bulk" && (
							<BulkCreationSection
								floorId={floorId}
								selectedSpaceType={selectedSpaceType}
								quantity={bulkQuantity}
								onQuantityChange={setBulkQuantity}
							/>
						)}

						{/* Single Mode Preview */}
						{mode === "single" && selectedSpaceType && (
							<div className="bg-muted/50 rounded-xl p-3">
								<p className="text-xs text-muted-foreground mb-1">Will create:</p>
								<div className="flex items-center gap-3 text-sm">
									<span className="font-mono text-xs bg-muted px-1.5 py-0.5 rounded">
										{generateNextLabels(selectedSpaceType, existingSpaces, 1)[0]}
									</span>
									<span className="text-muted-foreground">
										{generateDefaultName(
											generateNextLabels(selectedSpaceType, existingSpaces, 1)[0],
											selectedSpaceType,
										)}
									</span>
								</div>
							</div>
						)}

						{/* Capacity Display */}
						{selectedSpaceType && (
							<div className="flex items-center justify-between">
								<span className="text-sm font-medium text-muted-foreground">Capacity</span>
								<span className="text-sm">
									{defaultCapacity}
									{selectedSpaceType.is_single_capacity && (
										<span className="text-xs text-muted-foreground ml-2">(single occupancy)</span>
									)}
								</span>
							</div>
						)}

						{/* Reservable toggle — AOIs are never reservable (server-enforced) */}
						{selectedSpaceType?.category === "aoi" ? (
							<p className="text-xs text-muted-foreground">
								Areas of Interest are informational — they show on the map but can never be booked.
							</p>
						) : (
							<div className="flex items-center justify-between">
								<label htmlFor="isReservable" className="text-sm font-medium text-muted-foreground">
									Reservable
								</label>
								<button
									id="isReservable"
									type="button"
									onClick={() => setIsReservable(!isReservable)}
									className={`relative inline-flex h-6 w-11 items-center rounded-full transition-colors ${
										isReservable ? "bg-brand-pop" : "bg-muted-foreground/30"
									}`}
								>
									<span
										className={`inline-block h-4 w-4 transform rounded-full bg-toggle-knob transition-transform ${
											isReservable ? "translate-x-6" : "translate-x-1"
										}`}
									/>
								</button>
							</div>
						)}

						{/* Amenities multi-select */}
						{amenities.length > 0 && (
							<div className="space-y-2">
								<span className="block text-sm font-medium text-muted-foreground">Amenities</span>
								<div className="flex flex-wrap gap-2">
									{amenities.map((amenity) => {
										const isSelected = selectedAmenities.includes(amenity._id);
										return (
											<button
												key={amenity._id}
												type="button"
												onClick={() => toggleAmenity(amenity._id)}
												className={`text-xs px-3 py-1.5 rounded-full transition-colors ${
													isSelected
														? "bg-brand-pop text-pop-contrast"
														: "bg-muted text-muted-foreground hover:bg-muted-foreground/20"
												}`}
											>
												{amenity.name}
											</button>
										);
									})}
								</div>
							</div>
						)}

						<div className="flex gap-3 pt-2">
							<Button type="button" variant="secondary" className="flex-1" onClick={handleClose}>
								Cancel
							</Button>
							<Button
								type="submit"
								className="flex-1"
								isLoading={createMutation.isPending}
								disabled={!canSubmit}
							>
								{mode === "bulk" && bulkQuantity > 1
									? `Create ${bulkQuantity} Spaces`
									: "Create Space"}
							</Button>
						</div>
					</form>
				</CardContent>
			</Card>
		</div>
	);
}
