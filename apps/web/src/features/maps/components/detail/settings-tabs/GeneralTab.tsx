import { Button, Checkbox, Input } from "@/components";
import { AdminSettingsSection } from "@/components/layout/AdminSettingsPanel";
import { SpaceImageUpload } from "@/features/shared/components/space";
import { placesApi } from "@/lib/api";
import type { Place } from "@/lib/api";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { getEffectiveDisabledState } from "../../../utils/place-status";

interface GeneralTabProps {
	place: Place;
	places: Place[];
	onSaved: () => void;
}

/**
 * GeneralTab - Name, status, and display settings for a place.
 * Manages its own changes state and renders a save/cancel footer.
 */
export function GeneralTab({ place, places, onSaved }: GeneralTabProps) {
	const queryClient = useQueryClient();

	// Track changes locally
	const [changes, setChanges] = useState<{
		name?: string;
		is_hidden?: boolean;
		is_available?: boolean;
	}>({});

	// Mutation for saving place fields
	const placeMutation = useMutation({
		mutationFn: (data: typeof changes) => placesApi.update(place._id, data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["places"] });
			queryClient.invalidateQueries({ queryKey: ["place", place._id] });
			setChanges({});
			onSaved();
		},
	});

	// Mutation for uploading place image
	const uploadMutation = useMutation({
		mutationFn: (file: File) => placesApi.uploadImage(place._id, file),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["places"] });
			queryClient.invalidateQueries({ queryKey: ["place", place._id] });
			toast.success("Image uploaded");
		},
		onError: (error: Error) => {
			toast.error(error.message || "Failed to upload image");
		},
	});

	// Mutation for deleting place image
	const deleteMutation = useMutation({
		mutationFn: () => placesApi.deleteImage(place._id),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["places"] });
			queryClient.invalidateQueries({ queryKey: ["place", place._id] });
			toast.success("Image removed");
		},
		onError: (error: Error) => {
			toast.error(error.message || "Failed to remove image");
		},
	});

	// Compute effective disabled state (cascade read)
	const disabledState = useMemo(() => getEffectiveDisabledState(place, places), [place, places]);

	// Get effective values (changes override original)
	const effectiveName = changes.name ?? place.name;
	const effectiveIsDisabled = changes.is_hidden ?? place.is_hidden;

	const hasChanges = Object.keys(changes).length > 0;
	const isValid = effectiveName.trim().length > 0;
	const isSaving = placeMutation.isPending;
	const isImageLoading = uploadMutation.isPending || deleteMutation.isPending;

	const handleSave = async () => {
		if (!hasChanges || !isValid) return;
		try {
			await placeMutation.mutateAsync(changes);
		} catch {
			// Errors handled by mutation
		}
	};

	const handleNameChange = (name: string) => {
		if (name === place.name) {
			const { name: _, ...rest } = changes;
			setChanges(rest);
		} else {
			setChanges({ ...changes, name });
		}
	};

	const handleDisabledChange = (disabled: boolean) => {
		const newIsHidden = disabled;
		const newIsAvailable = !disabled;

		const matchesOriginal =
			newIsHidden === place.is_hidden && newIsAvailable === place.is_available;

		if (matchesOriginal) {
			const { is_hidden: _h, is_available: _a, ...rest } = changes;
			setChanges(rest);
		} else {
			setChanges({
				...changes,
				is_hidden: newIsHidden,
				is_available: newIsAvailable,
			});
		}
	};

	// Check if disabled is inherited (parent is disabled)
	const isDisabledInherited = disabledState.isDisabled && !disabledState.isDirectlyDisabled;

	return (
		<>
			{/* Name + display picture, stacked rows so each has the full width
			    of the (now wider) settings panel to breathe. */}
			<AdminSettingsSection title="General">
				<div className="mb-5">
					<label htmlFor="place-name" className="block text-sm font-medium text-foreground mb-1.5">
						Name
					</label>
					<Input
						id="place-name"
						value={effectiveName}
						onChange={(e) => handleNameChange(e.target.value)}
						placeholder="Enter place name"
						disabled={isSaving}
					/>
				</div>
				<div>
					<span className="block text-sm font-medium text-foreground mb-1.5">Image</span>
					<div className="max-w-[240px] mx-auto">
						<SpaceImageUpload
							imageUrl={place.display_picture ?? undefined}
							editable={true}
							onUpload={async (file) => {
								await uploadMutation.mutateAsync(file);
							}}
							onRemove={async () => {
								await deleteMutation.mutateAsync();
							}}
							isLoading={isImageLoading}
							aspectClass="aspect-square"
							maxFileSize={5 * 1024 * 1024}
							sizeHint="Max 5MB"
						/>
					</div>
				</div>
			</AdminSettingsSection>

			{/* Status Section */}
			<AdminSettingsSection
				title="Status"
				description="Control access to this place and all its children"
			>
				{isDisabledInherited && (
					<div className="bg-orange-50 border border-orange-200 rounded-xl p-3 mb-4">
						<p className="text-sm text-orange-700">
							<span className="font-medium">Inherited:</span> This {place.type.toLowerCase()} is
							disabled because <strong>{disabledState.inheritedFrom?.name}</strong> (
							{disabledState.inheritedFrom?.type}) is disabled.
						</p>
					</div>
				)}

				<div
					className={`-mx-3 px-3 py-2 rounded-xl transition-colors duration-150 ${
						isSaving || isDisabledInherited ? "" : "hover:bg-orange-50"
					}`}
				>
					<Checkbox
						checked={effectiveIsDisabled}
						onChange={(checked) => handleDisabledChange(checked)}
						disabled={isSaving || isDisabledInherited}
						label="Disable and hide"
						description={
							place.type === "Site"
								? "Hide from members and prevent all bookings. All buildings and floors will also be disabled."
								: `Hide from members and prevent all bookings${place.type === "Building" ? ". All floors will also be disabled." : "."}`
						}
					/>
				</div>

				{effectiveIsDisabled && !isDisabledInherited && (
					<div className="mt-3 bg-gray-50 border border-gray-200 rounded-xl p-3">
						<p className="text-xs text-muted-foreground">
							<span className="font-medium">What happens when disabled:</span>
						</p>
						<ul className="text-xs text-muted-foreground mt-1 ml-4 list-disc">
							<li>Members cannot see this {place.type.toLowerCase()}</li>
							<li>No reservations can be made</li>
							<li>Direct links will not work for members</li>
							{place.type !== "Floor" && (
								<li>
									All {place.type === "Site" ? "buildings and floors" : "floors"} underneath are
									also hidden
								</li>
							)}
							<li>Admins can still view and edit</li>
						</ul>
					</div>
				)}
			</AdminSettingsSection>

			{/* Error display */}
			{placeMutation.isError && (
				<div className="bg-destructive/10 border border-destructive rounded-xl p-3">
					<p className="text-sm text-destructive">Failed to save changes. Please try again.</p>
				</div>
			)}

			{/* Save/Cancel Footer */}
			{hasChanges && (
				<div className="border-t border-border bg-background px-6 py-4 -mx-6 -mb-6 mt-6">
					<div className="max-w-3xl mx-auto flex items-center justify-end gap-3">
						<Button variant="outline" onClick={() => setChanges({})} disabled={isSaving}>
							Discard
						</Button>
						<Button
							variant="pop"
							onClick={handleSave}
							disabled={!isValid || isSaving}
							isLoading={isSaving}
						>
							Save Changes
						</Button>
					</div>
				</div>
			)}
		</>
	);
}
