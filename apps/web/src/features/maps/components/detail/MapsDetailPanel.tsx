import {
	AlertBanner,
	Button,
	DetailField,
	DetailPanel,
	DetailSection,
	TabButtons,
} from "@/components";
import { StarIcon } from "@/components/icons";
import { ConfirmModal } from "@/components/modals";
import { getTimezoneLabel } from "@/components/ui/TimezoneSelect";
import { usePermissions, useWorkingHours } from "@/hooks";
import type { Place } from "@/lib/api";
import { placesApi, tracesApi } from "@/lib/api";
import { cn } from "@/lib/utils";
import { formatWorkingDaysDescription } from "@/lib/working-days";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { getEffectiveDisabledState } from "../../utils/place-status";
import { PlaceChildrenList } from "./PlaceChildrenList";
import {
	AmenitiesTab,
	BookingPoliciesTab,
	GeneralTab,
	MapFileTab,
	WorkingHoursTab,
} from "./settings-tabs";

type SettingsTab = "general" | "hours" | "policies" | "amenities" | "map";

interface MapsDetailPanelProps {
	place: Place;
	parent: Place | null;
	/** All places in the organization (for cascade read) */
	places: Place[];
	childrenCount: number;
	onClose: () => void;
	/** Current user's favorite place ID */
	favoritePlaceId?: string;
	/** Callback when user wants to set/change favorite */
	onSetFavorite?: (placeId: string) => void;
	/** Whether favorite update is in progress */
	isUpdatingFavorite?: boolean;
	/** Callback to add a building under a site */
	onAddBuilding?: (siteId: string) => void;
	/** Callback to add a floor under a building */
	onAddFloor?: (buildingId: string) => void;
	/** Callback when a child row in the children list is clicked. */
	onSelectPlace?: (placeId: string) => void;
	/** Whether the settings sub-view is showing (controlled by parent so the
	 *  outer page can widen the panel inset for the auto-fit grid math). */
	settingsMode: boolean;
	onSettingsModeChange: (mode: boolean) => void;
	/** Optional navigation override (MapsPage passes its zoom-forward
	 *  choreography). Falls back to plain navigation when absent. */
	onViewMap?: (path: string, placeId: string) => void;
}

/**
 * MapsDetailPanel - Right sidebar for MapsPage
 *
 * Shows read-only details of the selected place.
 * For floors, shows a "View Map" action button and favorite star.
 */
export function MapsDetailPanel({
	place,
	parent,
	places,
	childrenCount,
	onClose,
	favoritePlaceId,
	onSetFavorite,
	isUpdatingFavorite,
	onAddBuilding,
	onAddFloor,
	onSelectPlace,
	settingsMode,
	onSettingsModeChange,
	onViewMap,
}: MapsDetailPanelProps) {
	const navigate = useNavigate();
	const queryClient = useQueryClient();
	const [showConfirmModal, setShowConfirmModal] = useState(false);
	const [showDeleteModal, setShowDeleteModal] = useState(false);
	const [activeSettingsTab, setActiveSettingsTab] = useState<SettingsTab>("general");
	const { hasPermission } = usePermissions();
	const canEditPlaces = hasPermission("manage_places");

	// Reset the active settings tab when the user navigates to a different
	// place. (settingsMode itself is reset by the parent.)
	// biome-ignore lint/correctness/useExhaustiveDependencies: place._id is the trigger
	useEffect(() => {
		setActiveSettingsTab("general");
	}, [place._id]);

	const isFloor = place.type === "Floor";

	// Check if this floor has a trace (interactive map)
	const { data: trace, isLoading: isTraceLoading } = useQuery({
		queryKey: ["trace", place._id],
		queryFn: () => tracesApi.getByPlaceId(place._id),
		enabled: isFloor,
		retry: false,
	});

	const hasMap = !!trace?.foundation;

	const isFavorite = place._id === favoritePlaceId;
	const hasExistingFavorite = !!favoritePlaceId && favoritePlaceId !== place._id;

	// Delete mutation
	const deleteMutation = useMutation({
		mutationFn: () => placesApi.delete(place._id),
		onSuccess: () => {
			queryClient.invalidateQueries({ queryKey: ["places"] });
			toast.success(`${place.type} "${place.name}" deleted`);
			onClose();
		},
		onError: (error: Error) => {
			toast.error(error.message || "Failed to delete place");
		},
	});

	// Check if place can be deleted (no children)
	const canDelete = childrenCount === 0;

	// Compute effective disabled state (cascade read)
	const disabledState = useMemo(() => getEffectiveDisabledState(place, places), [place, places]);

	const { config: workingHoursConfig, inheritedFrom: hoursInheritedFrom } = useWorkingHours(
		place._id,
	);

	const handleViewMap = () => {
		if (onViewMap) {
			onViewMap(`/maps/${place._id}`, place._id);
		} else {
			navigate(`/maps/${place._id}`);
		}
	};

	const handleStarClick = () => {
		if (!onSetFavorite) return;

		if (isFavorite) {
			// Clear favorite - no confirmation needed
			onSetFavorite("");
		} else if (hasExistingFavorite) {
			// Show confirmation modal
			setShowConfirmModal(true);
		} else {
			// Set favorite directly
			onSetFavorite(place._id);
		}
	};

	const handleConfirmSwitch = () => {
		if (onSetFavorite) {
			onSetFavorite(place._id);
		}
		setShowConfirmModal(false);
	};

	// Get child type label based on place type
	const getChildLabel = () => {
		switch (place.type) {
			case "Site":
				return "Buildings";
			case "Building":
				return "Floors";
			default:
				return "Children";
		}
	};

	// Title icon for floors - shows the favorite star
	const titleIcon =
		isFloor && onSetFavorite ? (
			<button
				type="button"
				onClick={handleStarClick}
				disabled={isUpdatingFavorite}
				className={cn(
					"p-1 rounded-full transition-all",
					isFavorite
						? "text-orange-500 hover:text-orange-600"
						: "text-muted-foreground hover:text-orange-500",
					isUpdatingFavorite && "opacity-50 cursor-not-allowed",
				)}
				title={isFavorite ? "Remove from favorites" : "Set as favorite"}
			>
				<StarIcon filled={isFavorite} className="w-5 h-5" />
			</button>
		) : undefined;

	// Get status badge content
	const getStatusBadge = () => {
		if (!disabledState.isDisabled) {
			return (
				<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-green-100 text-green-700">
					Active
				</span>
			);
		}

		if (disabledState.isDirectlyDisabled) {
			return (
				<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-badge-neutral text-badge-neutral-foreground">
					Disabled
				</span>
			);
		}

		// Inherited disabled
		return (
			<div className="flex flex-col gap-1">
				<span className="inline-flex items-center px-2 py-0.5 rounded-full text-xs font-medium bg-badge-neutral text-badge-neutral-foreground">
					Disabled
				</span>
				<span className="text-xs text-muted-foreground">
					Inherited from {disabledState.inheritedFrom?.name}
				</span>
			</div>
		);
	};

	// Decide whether the Actions section has any visible buttons. Without
	// this guard, non-admins viewing a Site/Building see a bare "Actions"
	// header with nothing inside it.
	const hasMapActionForFloor = isFloor; // floors always show some map state
	const canAddBuilding = place.type === "Site" && canEditPlaces && !!onAddBuilding;
	const canAddFloor = place.type === "Building" && canEditPlaces && !!onAddFloor;
	const canShowDelete = canEditPlaces;
	const showActionsSection = hasMapActionForFloor || canAddBuilding || canAddFloor || canShowDelete;

	// Render the map action button for floors
	const renderMapAction = () => {
		if (!isFloor) return null;

		// Still loading trace data
		if (isTraceLoading) {
			return (
				<Button disabled className="w-full mb-2">
					View Map
				</Button>
			);
		}

		// Floor has a map — standard "View Map"
		if (hasMap) {
			return (
				<Button onClick={handleViewMap} className="w-full mb-2">
					View Map
				</Button>
			);
		}

		// Floor has NO map
		if (canEditPlaces) {
			// Admin: "Create Map" button — navigates with mode=create to auto-enter admin mode
			return (
				<Button
					variant="warning"
					onClick={() =>
						onViewMap
							? onViewMap(`/maps/${place._id}?mode=create`, place._id)
							: navigate(`/maps/${place._id}?mode=create`)
					}
					className="w-full mb-2"
				>
					Create Map
				</Button>
			);
		}

		// Non-admin: disabled button + alert
		return (
			<div className="flex flex-col gap-2 mb-2">
				<Button disabled className="w-full">
					View Map
				</Button>
				<AlertBanner variant="info" message="This floor does not have an interactive map." />
			</div>
		);
	};

	// Every place gets General + Hours; Buildings add Policies + Amenities,
	// Floors add Map.
	const settingsTabOptions = useMemo<Array<{ value: SettingsTab; label: string }>>(() => {
		const options: Array<{ value: SettingsTab; label: string }> = [
			{ value: "general", label: "General" },
			{ value: "hours", label: "Hours" },
		];
		if (place.type === "Building") {
			options.push(
				{ value: "policies", label: "Policies" },
				{ value: "amenities", label: "Amenities" },
			);
		}
		if (place.type === "Floor") options.push({ value: "map", label: "Map" });
		return options;
	}, [place.type]);

	// If the user switches to a place type that doesn't have the active tab,
	// fall back to general so we never render an empty tab body.
	useEffect(() => {
		const available = settingsTabOptions.map((t) => t.value);
		if (!available.includes(activeSettingsTab)) {
			setActiveSettingsTab("general");
		}
	}, [settingsTabOptions, activeSettingsTab]);

	return (
		<>
			<DetailPanel
				title={settingsMode ? `${place.name} Settings` : place.name}
				titleIcon={settingsMode ? undefined : titleIcon}
				onClose={onClose}
				onSettings={!settingsMode && canEditPlaces ? () => onSettingsModeChange(true) : undefined}
				onBack={settingsMode ? () => onSettingsModeChange(false) : undefined}
				width={settingsMode ? "w-[var(--sidebar-settings-w)]" : undefined}
				floating
			>
				{settingsMode ? (
					/* Settings view — replaces the detail content with editable tabs. */
					<div className="-mx-4 -mt-4">
						{settingsTabOptions.length > 1 && (
							<div className="sticky top-0 z-10 bg-white/90 backdrop-blur-md px-4 pt-3 pb-2 border-b border-gray-100">
								<TabButtons<SettingsTab>
									options={settingsTabOptions}
									activeTab={activeSettingsTab}
									onChange={setActiveSettingsTab}
								/>
							</div>
						)}
						<div className="px-4 py-4">
							{activeSettingsTab === "general" && (
								<GeneralTab
									place={place}
									places={places}
									onSaved={() => onSettingsModeChange(false)}
								/>
							)}
							{activeSettingsTab === "hours" && <WorkingHoursTab place={place} />}
							{activeSettingsTab === "policies" && place.type === "Building" && (
								<BookingPoliciesTab place={place} />
							)}
							{activeSettingsTab === "amenities" && place.type === "Building" && <AmenitiesTab />}
							{activeSettingsTab === "map" && isFloor && canEditPlaces && (
								<MapFileTab place={place} />
							)}
						</div>
					</div>
				) : (
					<>
						{place.display_picture && (
							<div className="mb-4">
								<img
									src={place.display_picture}
									alt={place.name}
									className="w-full h-40 object-cover rounded-xl"
								/>
							</div>
						)}
						<DetailSection title="Information">
							<DetailField label="Type" value={place.type} />
							{parent && <DetailField label="Parent" value={parent.name} />}
						</DetailSection>

						{/* Children list (Site → Buildings, Building → Floors). Floors
						    have no list — only one entry per panel since this is a
						    single-level navigation aid. */}
						{onSelectPlace && (place.type === "Site" || place.type === "Building") && (
							<PlaceChildrenList parent={place} places={places} onSelectPlace={onSelectPlace} />
						)}

						{/* Status Section */}
						<DetailSection title="Status">
							<DetailField label="Status" value={getStatusBadge()} />
						</DetailSection>

						{/* Working Hours Section */}
						<DetailSection
							title={
								hoursInheritedFrom
									? `Working Hours (from ${hoursInheritedFrom.name})`
									: "Working Hours"
							}
						>
							<DetailField
								label="Schedule"
								value={workingHoursConfig ? formatWorkingDaysDescription(workingHoursConfig) : "—"}
							/>
							<DetailField
								label="Timezone"
								value={workingHoursConfig ? getTimezoneLabel(workingHoursConfig.timezone) : "—"}
							/>
						</DetailSection>

						{/* Actions Section — hidden for non-admins on Site/Building since
						    they'd otherwise see a bare "Actions" header with no buttons. */}
						{showActionsSection && (
							<DetailSection title="Actions">
								{renderMapAction()}
								{canAddBuilding && (
									<Button
										variant="pop"
										onClick={() => onAddBuilding?.(place._id)}
										className="w-full mb-2"
									>
										<Plus className="w-4 h-4 mr-1" />
										Add Building
									</Button>
								)}
								{canAddFloor && (
									<Button
										variant="pop"
										onClick={() => onAddFloor?.(place._id)}
										className="w-full mb-2"
									>
										<Plus className="w-4 h-4 mr-1" />
										Add Floor
									</Button>
								)}
								{canShowDelete && (
									<Button
										variant="danger"
										onClick={() => setShowDeleteModal(true)}
										disabled={!canDelete}
										className="w-full"
										title={
											canDelete
												? `Delete this ${place.type.toLowerCase()}`
												: `Cannot delete: ${place.type} has ${childrenCount} ${getChildLabel().toLowerCase()}`
										}
									>
										Delete {place.type}
									</Button>
								)}
							</DetailSection>
						)}
					</>
				)}
			</DetailPanel>

			{/* Confirmation modal for switching favorites */}
			<ConfirmModal
				isOpen={showConfirmModal}
				onClose={() => setShowConfirmModal(false)}
				onConfirm={handleConfirmSwitch}
				title="Change Favorite?"
				message={
					<p>
						You already have a favorite floor set. Do you want to change it to{" "}
						<strong>{place.name}</strong>?
					</p>
				}
				confirmLabel="Change Favorite"
				cancelLabel="Cancel"
				variant="warning"
				isLoading={isUpdatingFavorite}
			/>

			{/* Delete confirmation modal */}
			<ConfirmModal
				isOpen={showDeleteModal}
				onClose={() => setShowDeleteModal(false)}
				onConfirm={() => deleteMutation.mutate()}
				title={`Delete ${place.type}?`}
				message={
					<p>
						Are you sure you want to delete <strong>{place.name}</strong>? This action cannot be
						undone.
					</p>
				}
				confirmLabel={`Delete ${place.type}`}
				cancelLabel="Cancel"
				variant="danger"
				isLoading={deleteMutation.isPending}
			/>
		</>
	);
}
