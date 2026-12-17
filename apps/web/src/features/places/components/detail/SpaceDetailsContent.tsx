import { Button } from "@/components";
import {
	SpaceAmenitiesDisplay,
	SpaceHeroDisplay,
	SpaceRestrictionsDisplay,
} from "@/features/shared/components/space";
import { useSpaceTypes } from "@/hooks/useSpaceTypes";
import { spaceGroupsApi, spacesApi } from "@/lib/api";
import type { Space } from "@/lib/api";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useCallback, useEffect, useMemo, useState } from "react";

interface SpaceDetailsContentProps {
	spaceId: string;
	floorId: string;
	space: Space;
	onDelete: (spaceId: string) => void;
	isDeleting: boolean;
}

/**
 * Content for the "Details" tab in SpaceDetailPanel.
 * Uses shared space display components in edit mode.
 */
export function SpaceDetailsContent({
	spaceId,
	floorId,
	space,
	onDelete,
	isDeleting,
}: SpaceDetailsContentProps) {
	const queryClient = useQueryClient();
	const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);
	const [isImageLoading, setIsImageLoading] = useState(false);

	// Image upload/remove handlers
	const handleImageUpload = useCallback(
		async (file: File) => {
			setIsImageLoading(true);
			try {
				await spacesApi.uploadImage(spaceId, file);
				queryClient.invalidateQueries({ queryKey: ["space", spaceId] });
				queryClient.invalidateQueries({ queryKey: ["spaces", floorId] });
			} finally {
				setIsImageLoading(false);
			}
		},
		[spaceId, floorId, queryClient],
	);

	const handleImageRemove = useCallback(async () => {
		setIsImageLoading(true);
		try {
			await spacesApi.deleteImage(spaceId);
			queryClient.invalidateQueries({ queryKey: ["space", spaceId] });
			queryClient.invalidateQueries({ queryKey: ["spaces", floorId] });
		} finally {
			setIsImageLoading(false);
		}
	}, [spaceId, floorId, queryClient]);

	// Fetch space types for display
	const { spaceTypes } = useSpaceTypes();

	// Fetch space groups for display
	const { data: spaceGroups = [] } = useQuery({
		queryKey: ["spaceGroups", floorId],
		queryFn: () => spaceGroupsApi.listByPlace(floorId),
	});

	// Local state for editing
	const [name, setName] = useState("");
	const [label, setLabel] = useState("");
	const [isReservable, setIsReservable] = useState(true);
	const [selectedAmenityIds, setSelectedAmenityIds] = useState<string[]>([]);

	// Get space type for display
	const spaceType = spaceTypes.find((t) => t._id === space?.space_type_id);

	// Get space group for display
	const group = spaceGroups.find((g) => g._id === space?.groupId);

	// Sync local state when space data loads
	useEffect(() => {
		if (space) {
			setName(space.name || "");
			setLabel(space.label || "");
			setIsReservable(space.is_reservable);
			setSelectedAmenityIds(space.amenity_ids || []);
		}
	}, [space]);

	// Check if there are unsaved changes
	const hasChanges = useMemo(() => {
		if (!space) return false;

		const newName = name.trim() || undefined;
		const originalName = space.name || undefined;
		const newLabel = label.trim();
		const originalLabel = space.label || "";

		// Compare sorted arrays without mutating originals
		const sortedNewAmenities = [...selectedAmenityIds].sort().join(",");
		const sortedOriginalAmenities = [...(space.amenity_ids || [])].sort().join(",");

		return (
			newName !== originalName ||
			newLabel !== originalLabel ||
			isReservable !== space.is_reservable ||
			sortedNewAmenities !== sortedOriginalAmenities
		);
	}, [space, name, label, isReservable, selectedAmenityIds]);

	// Update mutation
	const updateMutation = useMutation({
		mutationFn: (data: Partial<Space>) => spacesApi.update(spaceId, data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["space", spaceId] });
			queryClient.invalidateQueries({ queryKey: ["spaces", floorId] });
		},
	});

	// Amenity handlers
	const handleAmenityAdd = (amenityId: string) => {
		setSelectedAmenityIds((prev) => [...prev, amenityId]);
	};

	const handleAmenityRemove = (amenityId: string) => {
		setSelectedAmenityIds((prev) => prev.filter((id) => id !== amenityId));
	};

	// Save all changes
	const handleSave = async () => {
		if (!space) return;

		const updates: Partial<Space> = {};

		const newName = name.trim() || undefined;
		const originalName = space.name || undefined;
		if (newName !== originalName) {
			updates.name = newName;
		}

		const newLabel = label.trim();
		const originalLabel = space.label || "";
		if (newLabel !== originalLabel) {
			updates.label = newLabel;
		}

		if (isReservable !== space.is_reservable) {
			updates.is_reservable = isReservable;
		}

		// Compare sorted arrays without mutating originals
		const sortedNewAmenities = [...selectedAmenityIds].sort().join(",");
		const sortedOriginalAmenities = [...(space.amenity_ids || [])].sort().join(",");
		if (sortedNewAmenities !== sortedOriginalAmenities) {
			updates.amenity_ids = selectedAmenityIds;
		}

		if (Object.keys(updates).length > 0) {
			await updateMutation.mutateAsync(updates);
		}
	};

	const handleDelete = () => {
		onDelete(spaceId);
		setShowDeleteConfirm(false);
	};

	const isSaving = updateMutation.isPending;

	return (
		<div className="flex flex-col flex-1 min-h-0">
			{/* Content - no scroll, tabs distribute data */}
			<div className="flex-1">
				<div className="flex flex-col gap-4 p-4">
					{/* Hero Section */}
					<SpaceHeroDisplay
						name={name}
						label={label}
						group={group}
						spaceType={spaceType}
						mode="edit"
						onNameChange={setName}
						onLabelChange={setLabel}
						imageUrl={space.image_url}
						onImageUpload={handleImageUpload}
						onImageRemove={handleImageRemove}
						isImageLoading={isImageLoading}
					/>

					{/* Amenities Section */}
					<SpaceAmenitiesDisplay
						selectedAmenityIds={selectedAmenityIds}
						mode="edit"
						onAmenityAdd={handleAmenityAdd}
						onAmenityRemove={handleAmenityRemove}
					/>

					{/* Restrictions Section — AOIs are never reservable (server-enforced),
					    so the toggle renders read-only for them */}
					<SpaceRestrictionsDisplay
						space={space}
						isReservable={isReservable}
						mode={spaceType?.category === "aoi" ? "view" : "edit"}
						onReservableChange={setIsReservable}
					/>
				</div>
			</div>

			{/* Actions Section - always at bottom */}
			<div className="p-4 border-t border-border">
				<h3 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
					Actions
				</h3>
				<div className="space-y-2">
					<Button
						variant="pop"
						className="w-full"
						onClick={handleSave}
						disabled={!hasChanges || isSaving}
						isLoading={isSaving}
					>
						{hasChanges ? "Save Changes" : "No Changes"}
					</Button>

					{!showDeleteConfirm ? (
						<Button
							variant="danger-outline"
							className="w-full"
							onClick={() => setShowDeleteConfirm(true)}
						>
							Delete Space
						</Button>
					) : (
						<DeleteConfirmation
							spaceId={spaceId}
							onCancel={() => setShowDeleteConfirm(false)}
							onConfirm={handleDelete}
							isDeleting={isDeleting}
						/>
					)}
				</div>
			</div>
		</div>
	);
}

/**
 * Delete confirmation with deletion impact preview.
 * Fetches active reservation count before the admin commits.
 */
function DeleteConfirmation({
	spaceId,
	onCancel,
	onConfirm,
	isDeleting,
}: {
	spaceId: string;
	onCancel: () => void;
	onConfirm: () => void;
	isDeleting: boolean;
}) {
	const { data: impact, isLoading } = useQuery({
		queryKey: ["space-deletion-impact", spaceId],
		queryFn: () => spacesApi.getDeletionImpact(spaceId),
	});

	return (
		<div className="space-y-2">
			{isLoading ? (
				<p className="text-sm text-muted-foreground text-center">Checking impact...</p>
			) : impact && impact.activeReservations > 0 ? (
				<div className="bg-orange-50 border border-orange-200 rounded-lg px-3 py-2 text-xs text-orange-700">
					<p className="font-medium">
						{impact.activeReservations} active reservation
						{impact.activeReservations !== 1 ? "s" : ""} will be cancelled.
					</p>
					{impact.hasGoogleSync && (
						<p className="mt-1">Google Calendar sync will be disconnected.</p>
					)}
				</div>
			) : (
				<p className="text-sm text-red-600 text-center">Delete this space?</p>
			)}
			<div className="flex gap-2">
				<Button variant="secondary" size="sm" className="flex-1" onClick={onCancel}>
					Cancel
				</Button>
				<Button
					variant="danger"
					size="sm"
					className="flex-1"
					onClick={onConfirm}
					isLoading={isDeleting}
					disabled={isLoading}
				>
					Delete
				</Button>
			</div>
		</div>
	);
}
