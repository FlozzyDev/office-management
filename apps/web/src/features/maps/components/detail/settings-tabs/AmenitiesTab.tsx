import { Button, Input } from "@/components";
import { useAmenities } from "@/hooks/useAmenities";
import { amenitiesApi, spacesApi } from "@/lib/api";
import type { Amenity } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Plus, Sparkles, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";

/**
 * AmenitiesTab - Inline amenity management with expand/collapse editing.
 * Amenities are org-wide. All operations live-save.
 */
export function AmenitiesTab() {
	const queryClient = useQueryClient();

	const [expandedId, setExpandedId] = useState<string | null>(null);
	const [showCreate, setShowCreate] = useState(false);

	// Editing state for expanded amenity
	const [editName, setEditName] = useState("");
	const [editDescription, setEditDescription] = useState("");

	// Create form state
	const [createName, setCreateName] = useState("");
	const [createDescription, setCreateDescription] = useState("");

	// Fetch amenities
	const { amenities, isLoading: amenitiesLoading } = useAmenities();

	// Fetch all spaces to count amenity usage
	const { data: allSpaces = [] } = useQuery({
		queryKey: ["spaces"],
		queryFn: spacesApi.list,
	});

	// Count amenity usage
	const amenityCounts = useMemo(() => {
		const counts = new Map<string, number>();
		for (const space of allSpaces) {
			for (const amenityId of space.amenity_ids ?? []) {
				counts.set(amenityId, (counts.get(amenityId) ?? 0) + 1);
			}
		}
		return counts;
	}, [allSpaces]);

	// Create amenity mutation
	const createMutation = useMutation({
		mutationFn: (data: { name: string; description?: string }) => amenitiesApi.create(data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["amenities"] });
			setShowCreate(false);
			setCreateName("");
			setCreateDescription("");
			toast.success("Amenity created");
		},
		onError: (error: Error) => {
			toast.error(error.message || "Failed to create amenity");
		},
	});

	// Update amenity mutation
	const updateMutation = useMutation({
		mutationFn: ({ id, data }: { id: string; data: Partial<Amenity> }) =>
			amenitiesApi.update(id, data),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["amenities"] });
			setExpandedId(null);
			toast.success("Amenity updated");
		},
		onError: (error: Error) => {
			toast.error(error.message || "Failed to update amenity");
		},
	});

	// Delete amenity mutation
	const deleteMutation = useMutation({
		mutationFn: (id: string) => amenitiesApi.delete(id),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["amenities"] });
			queryClient.invalidateQueries({ queryKey: ["spaces"] });
			setExpandedId(null);
			toast.success("Amenity deleted");
		},
		onError: (error: Error) => {
			toast.error(error.message || "Failed to delete amenity");
		},
	});

	const handleExpand = (amenity: Amenity) => {
		if (expandedId === amenity._id) {
			setExpandedId(null);
		} else {
			setExpandedId(amenity._id);
			setEditName(amenity.name);
			setEditDescription(amenity.description ?? "");
		}
	};

	const handleSaveEdit = () => {
		if (!expandedId || !editName.trim()) return;
		updateMutation.mutate({
			id: expandedId,
			data: {
				name: editName.trim(),
				description: editDescription.trim() || undefined,
			},
		});
	};

	const handleCreate = () => {
		if (!createName.trim()) return;
		createMutation.mutate({
			name: createName.trim(),
			description: createDescription.trim() || undefined,
		});
	};

	const handleDelete = (id: string, name: string) => {
		const count = amenityCounts.get(id) ?? 0;
		const message =
			count > 0
				? `Delete "${name}"? It will be removed from ${count} space${count === 1 ? "" : "s"}.`
				: `Delete "${name}"?`;
		if (confirm(message)) {
			deleteMutation.mutate(id);
		}
	};

	if (amenitiesLoading) {
		return (
			<div className="flex items-center justify-center py-12">
				<div className="w-6 h-6 border-2 border-muted-foreground/30 border-t-foreground rounded-full animate-spin" />
			</div>
		);
	}

	return (
		<div className="space-y-4">
			{/* Note */}
			<p className="text-xs text-muted-foreground bg-muted/50 rounded-lg px-3 py-2">
				Amenities are shared across your entire organization. Changes here affect all buildings and
				floors.
			</p>

			{/* Add Amenity Button / Inline Create Form */}
			{showCreate ? (
				<div className="border border-border rounded-lg p-4 space-y-3 bg-muted/30">
					<div className="space-y-1">
						<label
							htmlFor="create-amenity-name"
							className="text-xs font-medium text-muted-foreground"
						>
							Name
						</label>
						<Input
							id="create-amenity-name"
							value={createName}
							onChange={(e) => setCreateName(e.target.value)}
							placeholder="e.g., Power Outlet"
							autoFocus
						/>
					</div>
					<div className="space-y-1">
						<label
							htmlFor="create-amenity-desc"
							className="text-xs font-medium text-muted-foreground"
						>
							Description (optional)
						</label>
						<textarea
							id="create-amenity-desc"
							value={createDescription}
							onChange={(e) => setCreateDescription(e.target.value)}
							placeholder="Describe this amenity..."
							rows={2}
							className={cn(
								"w-full px-3 py-2 rounded-lg border border-border bg-background text-sm",
								"focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500",
								"resize-none",
							)}
						/>
					</div>
					<div className="flex justify-end gap-2">
						<Button
							variant="outline"
							size="sm"
							onClick={() => {
								setShowCreate(false);
								setCreateName("");
								setCreateDescription("");
							}}
						>
							Cancel
						</Button>
						<Button
							size="sm"
							onClick={handleCreate}
							disabled={!createName.trim() || createMutation.isPending}
							isLoading={createMutation.isPending}
						>
							Create
						</Button>
					</div>
				</div>
			) : (
				<Button
					variant="secondary"
					size="sm"
					onClick={() => setShowCreate(true)}
					className="w-full"
				>
					<Plus className="w-3 h-3 mr-1" />
					Add Amenity
				</Button>
			)}

			{/* Amenities List */}
			{amenities.length === 0 ? (
				<div className="text-center py-8 text-sm text-muted-foreground">
					No amenities defined yet
				</div>
			) : (
				<div className="space-y-2">
					{amenities.map((amenity) => {
						const count = amenityCounts.get(amenity._id) ?? 0;
						const isExpanded = expandedId === amenity._id;

						return (
							<div key={amenity._id} className="border border-border rounded-lg overflow-hidden">
								{/* Row header */}
								<button
									type="button"
									onClick={() => handleExpand(amenity)}
									className="w-full flex items-center justify-between px-4 py-3 hover:bg-muted/50 transition-colors"
								>
									<div className="flex items-center gap-3">
										<Sparkles className="w-4 h-4 text-orange-500 shrink-0" />
										<div className="text-left">
											<div className="font-medium text-foreground text-sm">{amenity.name}</div>
											{amenity.description && (
												<div className="text-xs text-muted-foreground">{amenity.description}</div>
											)}
										</div>
									</div>
									<div className="flex items-center gap-2">
										<span className="text-xs text-muted-foreground">
											{count} {count === 1 ? "space" : "spaces"}
										</span>
										<ChevronDown
											className={cn(
												"w-4 h-4 text-muted-foreground transition-transform",
												isExpanded && "rotate-180",
											)}
										/>
									</div>
								</button>

								{/* Expanded edit form */}
								{isExpanded && (
									<div className="px-4 pb-4 border-t border-border bg-muted/30 space-y-3">
										<div className="pt-3 space-y-1">
											<label
												htmlFor={`edit-name-${amenity._id}`}
												className="text-xs font-medium text-muted-foreground"
											>
												Name
											</label>
											<Input
												id={`edit-name-${amenity._id}`}
												value={editName}
												onChange={(e) => setEditName(e.target.value)}
											/>
										</div>
										<div className="space-y-1">
											<label
												htmlFor={`edit-desc-${amenity._id}`}
												className="text-xs font-medium text-muted-foreground"
											>
												Description
											</label>
											<textarea
												id={`edit-desc-${amenity._id}`}
												value={editDescription}
												onChange={(e) => setEditDescription(e.target.value)}
												rows={2}
												className={cn(
													"w-full px-3 py-2 rounded-lg border border-border bg-background text-sm",
													"focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500",
													"resize-none",
												)}
											/>
										</div>
										<div className="flex items-center justify-between pt-1">
											<button
												type="button"
												onClick={() => handleDelete(amenity._id, amenity.name)}
												disabled={deleteMutation.isPending}
												className="flex items-center gap-1 text-xs text-red-600 hover:text-red-700 transition-colors"
											>
												<Trash2 className="w-3 h-3" />
												Delete
											</button>
											<div className="flex gap-2">
												<Button variant="outline" size="sm" onClick={() => setExpandedId(null)}>
													Cancel
												</Button>
												<Button
													size="sm"
													onClick={handleSaveEdit}
													disabled={!editName.trim() || updateMutation.isPending}
													isLoading={updateMutation.isPending}
												>
													Save
												</Button>
											</div>
										</div>
									</div>
								)}
							</div>
						);
					})}
				</div>
			)}
		</div>
	);
}
