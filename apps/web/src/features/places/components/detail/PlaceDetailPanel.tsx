import { useState, useEffect } from "react";
import { useNavigate } from "react-router-dom";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { DetailPanel, DetailSection, DetailField, Button, Input } from "@/components";
import { placesApi, type Place } from "@/lib/api";

interface PlaceDetailPanelProps {
	place: Place;
	parent: Place | null;
	childPlaces: Place[];
	onClose: () => void;
	onDelete: (placeId: string) => void;
	onAddChild: (parentId: string, childType: "Building" | "Floor") => void;
	onAddSpace?: () => void;
	isDeleting: boolean;
}

// WE NEED TO ADD THE NEW SVG ICONS HERE INSTEAD OF COLOR - LOCATED IN PUBLIC ASSETS
const PLACE_TYPE_COLORS: Record<string, string> = {
	Site: "bg-purple-500",
	Building: "bg-blue-500",
	Floor: "bg-green-500",
};

/**
 * PlaceDetailPanel - Shows details for a selected place
 */
export function PlaceDetailPanel({
	place,
	parent,
	childPlaces,
	onClose,
	onDelete,
	onAddChild,
	onAddSpace,
	isDeleting,
}: PlaceDetailPanelProps) {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [showDeleteConfirm, setShowDeleteConfirm] = useState(false);

	// Editing state
	const [isEditing, setIsEditing] = useState(false);
	const [editName, setEditName] = useState(place.name);

	// Reset state when place changes
	// biome-ignore lint/correctness/useExhaustiveDependencies: place._id is needed to reset when a different place is selected
	useEffect(() => {
		setEditName(place.name);
		setIsEditing(false);
	}, [place._id, place.name]);

	// Update mutation for name
	const updateNameMutation = useMutation({
		mutationFn: (name: string) => placesApi.update(place._id, { name }),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["places"] });
			setIsEditing(false);
		},
	});

	const handleSave = () => {
		const trimmedName = editName.trim();
		if (trimmedName && trimmedName !== place.name) {
			updateNameMutation.mutate(trimmedName);
		} else {
			setIsEditing(false);
			setEditName(place.name);
		}
	};

	const handleCancel = () => {
		setIsEditing(false);
		setEditName(place.name);
	};

	const handleKeyDown = (e: React.KeyboardEvent) => {
		if (e.key === "Enter") {
			handleSave();
		} else if (e.key === "Escape") {
			handleCancel();
		}
	};

	const titleIcon = <span className={`w-4 h-4 rounded-sm ${PLACE_TYPE_COLORS[place.type]}`} />;

	const handleDelete = () => {
		onDelete(place._id);
		setShowDeleteConfirm(false);
	};

	return (
		<DetailPanel title={place.name} titleIcon={titleIcon} onClose={onClose}>
			{/* Name editing section */}
			<DetailSection title="Name">
				{isEditing ? (
					<div className="space-y-2">
						<Input
							value={editName}
							onChange={(e) => setEditName(e.target.value)}
							onKeyDown={handleKeyDown}
							placeholder="Enter name"
							autoFocus
						/>
						<div className="flex gap-2">
							<Button
								variant="secondary"
								size="sm"
								className="flex-1"
								onClick={handleCancel}
								disabled={updateNameMutation.isPending}
							>
								Cancel
							</Button>
							<Button
								variant="primary"
								size="sm"
								className="flex-1"
								onClick={handleSave}
								isLoading={updateNameMutation.isPending}
								disabled={!editName.trim()}
							>
								Save
							</Button>
						</div>
					</div>
				) : (
					<div className="flex items-center justify-between gap-2">
						<span className="text-sm text-foreground">{place.name}</span>
						<Button variant="ghost" size="sm" onClick={() => setIsEditing(true)}>
							Edit
						</Button>
					</div>
				)}
			</DetailSection>

			{/* Place Details */}
			<DetailSection title="Details">
				<dl className="space-y-2">
					<DetailField label="Type" value={place.type} />
					{parent && <DetailField label="Parent" value={parent.name} />}
					<DetailField label="ID" value={place._id} mono />
				</dl>
			</DetailSection>

			{/* Children */}
			{childPlaces.length > 0 && (
				<DetailSection title={place.type === "Site" ? "Buildings" : "Floors"}>
					<ul className="space-y-1">
						{childPlaces.map((child) => (
							<li key={child._id} className="text-sm text-foreground py-1 px-2 bg-muted rounded">
								{child.name}
							</li>
						))}
					</ul>
				</DetailSection>
			)}

			{/* Actions */}
			<div className="space-y-2 pt-4 border-t border-border">
				{place.type === "Site" && (
					<Button
						variant="outline"
						className="w-full"
						onClick={() => onAddChild(place._id, "Building")}
					>
						Add Building
					</Button>
				)}

				{place.type === "Building" && (
					<Button
						variant="outline"
						className="w-full"
						onClick={() => onAddChild(place._id, "Floor")}
					>
						Add Floor
					</Button>
				)}

				{place.type === "Floor" && (
					<>
						<Button
							variant="outline"
							className="w-full"
							onClick={() => navigate(`/maps/${place._id}`)}
						>
							View Map
						</Button>
						<Button
							variant="outline"
							className="w-full"
							onClick={() => navigate(`/maps/builder/${place._id}`)}
						>
							Edit Map
						</Button>
						{onAddSpace && (
							<Button variant="outline" className="w-full" onClick={onAddSpace}>
								Add Space
							</Button>
						)}
					</>
				)}

				{!showDeleteConfirm ? (
					<Button variant="danger" className="w-full" onClick={() => setShowDeleteConfirm(true)}>
						Delete
					</Button>
				) : (
					<div className="space-y-2">
						<p className="text-sm text-red-600">
							Are you sure you want to delete this {place.type.toLowerCase()}?
							{childPlaces.length > 0 && (
								<span className="block mt-1 font-medium">
									This will also delete {childPlaces.length}{" "}
									{childPlaces.length === 1 ? "child" : "children"}.
								</span>
							)}
						</p>
						<div className="flex gap-2">
							<Button
								variant="secondary"
								size="sm"
								className="flex-1"
								onClick={() => setShowDeleteConfirm(false)}
							>
								Cancel
							</Button>
							<Button
								variant="danger"
								size="sm"
								className="flex-1"
								onClick={handleDelete}
								isLoading={isDeleting}
							>
								Delete
							</Button>
						</div>
					</div>
				)}
			</div>
		</DetailPanel>
	);
}
