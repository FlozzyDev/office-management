import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { cn } from "@/lib/utils";
import { Button, Input, Spinner, DetailPanel } from "@/components";
import { Sparkles, Layers } from "lucide-react";
import { amenitiesApi, spacesApi } from "@/lib/api";
import type { Amenity } from "@/lib/api";

interface AmenityDetailPanelProps {
	amenityId: string;
	onClose: () => void;
}

export function AmenityDetailPanel({ amenityId, onClose }: AmenityDetailPanelProps) {
	const queryClient = useQueryClient();
	const [isEditing, setIsEditing] = useState(false);
	const [editedName, setEditedName] = useState("");
	const [editedDescription, setEditedDescription] = useState("");

	// Fetch amenity details
	const { data: amenity, isLoading } = useQuery({
		queryKey: ["amenity", amenityId],
		queryFn: () => amenitiesApi.getById(amenityId),
	});

	// Fetch spaces that have this amenity (to show count)
	const { data: allSpaces = [] } = useQuery({
		queryKey: ["spaces"],
		queryFn: spacesApi.list,
	});

	// Count spaces with this amenity
	const spacesWithAmenity = allSpaces.filter((s) => s.amenity_ids?.includes(amenityId));

	// Update amenity mutation
	const updateAmenityMutation = useMutation({
		mutationFn: (data: Partial<Amenity>) => amenitiesApi.update(amenityId, data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["amenities"] });
			queryClient.invalidateQueries({ queryKey: ["amenity", amenityId] });
			setIsEditing(false);
		},
	});

	// Delete amenity mutation
	const deleteAmenityMutation = useMutation({
		mutationFn: () => amenitiesApi.delete(amenityId),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["amenities"] });
			queryClient.invalidateQueries({ queryKey: ["spaces"] });
			onClose();
		},
	});

	const handleStartEdit = () => {
		setEditedName(amenity?.name || "");
		setEditedDescription(amenity?.description || "");
		setIsEditing(true);
	};

	const handleSave = () => {
		if (editedName.trim()) {
			updateAmenityMutation.mutate({
				name: editedName.trim(),
				description: editedDescription.trim() || undefined,
			});
		}
	};

	const handleDelete = () => {
		if (
			confirm(
				`Are you sure you want to delete the "${amenity?.name}" amenity? This will remove it from all spaces.`,
			)
		) {
			deleteAmenityMutation.mutate();
		}
	};

	// Title icon
	const titleIcon = <Sparkles className="w-4 h-4 text-muted-foreground" />;

	if (isLoading) {
		return (
			<DetailPanel title="Amenity Details" titleIcon={titleIcon} onClose={onClose}>
				<div className="flex items-center justify-center py-8">
					<Spinner />
				</div>
			</DetailPanel>
		);
	}

	if (!amenity) {
		return (
			<DetailPanel title="Amenity Details" titleIcon={titleIcon} onClose={onClose}>
				<div className="flex items-center justify-center py-8 text-muted-foreground">
					Amenity not found
				</div>
			</DetailPanel>
		);
	}

	return (
		<DetailPanel title="Amenity Details" titleIcon={titleIcon} onClose={onClose}>
			<div className="space-y-6">
				{/* Amenity Name & Description */}
				<div>
					{isEditing ? (
						<div className="space-y-3">
							<div>
								<label
									htmlFor="amenity-name"
									className="block text-sm font-medium text-foreground mb-1"
								>
									Name
								</label>
								<Input
									id="amenity-name"
									value={editedName}
									onChange={(e) => setEditedName(e.target.value)}
									autoFocus
								/>
							</div>
							<div>
								<label
									htmlFor="amenity-description"
									className="block text-sm font-medium text-foreground mb-1"
								>
									Description
								</label>
								<textarea
									id="amenity-description"
									value={editedDescription}
									onChange={(e) => setEditedDescription(e.target.value)}
									rows={3}
									className={cn(
										"w-full px-3 py-2 rounded-lg border border-border bg-background",
										"focus:outline-none focus:ring-2 focus:ring-brand-pop/30",
										"transition-colors resize-none",
									)}
								/>
							</div>
							<div className="flex gap-2">
								<Button size="sm" onClick={handleSave} disabled={updateAmenityMutation.isPending}>
									Save
								</Button>
								<Button size="sm" variant="outline" onClick={() => setIsEditing(false)}>
									Cancel
								</Button>
							</div>
						</div>
					) : (
						<>
							<div className="flex items-center justify-between">
								<div className="flex items-center gap-2">
									<Sparkles className="w-5 h-5 text-orange-500" />
									<h3 className="text-xl font-semibold text-foreground">{amenity.name}</h3>
								</div>
								<button
									type="button"
									onClick={handleStartEdit}
									className="p-1 hover:bg-muted rounded transition-colors"
									aria-label="Edit amenity"
								>
									<svg
										className="w-4 h-4 text-muted-foreground"
										fill="none"
										viewBox="0 0 24 24"
										stroke="currentColor"
										aria-hidden="true"
									>
										<path
											strokeLinecap="round"
											strokeLinejoin="round"
											strokeWidth={2}
											d="M15.232 5.232l3.536 3.536m-2.036-5.036a2.5 2.5 0 113.536 3.536L6.5 21.036H3v-3.572L16.732 3.732z"
										/>
									</svg>
								</button>
							</div>
							{amenity.description && (
								<p className="text-sm text-muted-foreground mt-1">{amenity.description}</p>
							)}
						</>
					)}
				</div>

				{/* Usage Stats */}
				<div>
					<h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">
						Usage
					</h4>
					<div className="flex items-center gap-2 bg-muted/50 rounded-lg px-3 py-3">
						<Layers className="w-4 h-4 text-muted-foreground" />
						<span className="text-sm text-foreground">
							{spacesWithAmenity.length} {spacesWithAmenity.length === 1 ? "space" : "spaces"}
						</span>
					</div>
					{spacesWithAmenity.length > 0 && (
						<p className="text-xs text-muted-foreground mt-2">
							Deleting this amenity will remove it from all assigned spaces.
						</p>
					)}
				</div>

				{/* Amenity Info */}
				<div>
					<h4 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">
						Info
					</h4>
					<div className="space-y-2 text-sm">
						{amenity.created_at && (
							<div className="flex justify-between">
								<span className="text-muted-foreground">Created</span>
								<span>{new Date(amenity.created_at).toLocaleDateString()}</span>
							</div>
						)}
					</div>
				</div>

				{/* Footer Actions */}
				<div className="pt-4 border-t border-border">
					<Button
						variant="danger-outline"
						className="w-full"
						onClick={handleDelete}
						disabled={deleteAmenityMutation.isPending}
					>
						{deleteAmenityMutation.isPending ? "Deleting..." : "Delete Amenity"}
					</Button>
				</div>
			</div>
		</DetailPanel>
	);
}

// Create Amenity Panel
interface CreateAmenityPanelProps {
	onClose: () => void;
	onSuccess?: () => void;
}

export function CreateAmenityPanel({ onClose, onSuccess }: CreateAmenityPanelProps) {
	const queryClient = useQueryClient();
	const [name, setName] = useState("");
	const [description, setDescription] = useState("");

	const createAmenityMutation = useMutation({
		mutationFn: (data: { name: string; description?: string }) => amenitiesApi.create(data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["amenities"] });
			onSuccess?.();
			onClose();
		},
	});

	const handleSubmit = (e: React.FormEvent) => {
		e.preventDefault();
		if (name.trim()) {
			createAmenityMutation.mutate({
				name: name.trim(),
				description: description.trim() || undefined,
			});
		}
	};

	// Title icon
	const titleIcon = <Sparkles className="w-4 h-4 text-muted-foreground" />;

	return (
		<DetailPanel title="Create Amenity" titleIcon={titleIcon} onClose={onClose}>
			<form onSubmit={handleSubmit} className="space-y-6">
				{/* Name */}
				<div>
					<label htmlFor="amenity-name" className="block text-sm font-medium text-foreground mb-1">
						Amenity Name
					</label>
					<Input
						id="amenity-name"
						value={name}
						onChange={(e) => setName(e.target.value)}
						placeholder="e.g., Power Outlet"
						required
					/>
				</div>

				{/* Description */}
				<div>
					<label
						htmlFor="amenity-description"
						className="block text-sm font-medium text-foreground mb-1"
					>
						Description (optional)
					</label>
					<textarea
						id="amenity-description"
						value={description}
						onChange={(e) => setDescription(e.target.value)}
						placeholder="Describe this amenity..."
						rows={3}
						className={cn(
							"w-full px-3 py-2 rounded-lg border border-border bg-background",
							"focus:outline-none focus:ring-2 focus:ring-brand-pop/30",
							"transition-colors resize-none",
						)}
					/>
				</div>

				{/* Submit */}
				<div className="pt-4">
					<Button
						type="submit"
						className="w-full"
						disabled={!name.trim() || createAmenityMutation.isPending}
					>
						{createAmenityMutation.isPending ? "Creating..." : "Create Amenity"}
					</Button>
				</div>
			</form>
		</DetailPanel>
	);
}
