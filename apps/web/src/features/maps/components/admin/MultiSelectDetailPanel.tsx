/**
 * MultiSelectDetailPanel - Panel showing shared properties when multiple items are selected
 *
 * Supports:
 * - Spaces: Shows capacity, reservable status, amenities
 * - Icons: Shows shared font size, batch font size editing
 * - Objects: Shows basic selection info
 *
 * All types support:
 * - Count of selected items
 * - Alignment and distribution tools
 * - Clear selection button
 */

import { Button } from "@/components";
import { NumberInput } from "@/features/shared";
import { amenitiesApi, spaceGroupsApi } from "@/lib/api";
import type { FloorObjectTheme, ObjectTemplate, Space, SpaceType } from "@/lib/api";
import { SPACE_GROUP_COLOR_PRESETS } from "@app/core-domain";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
	AlignCenterHorizontal,
	AlignCenterVertical,
	AlignEndVertical,
	AlignHorizontalDistributeCenter,
	AlignLeft,
	AlignRight,
	AlignStartVertical,
	AlignVerticalDistributeCenter,
	RotateCw,
	Trash2,
	X,
} from "lucide-react";
import { useCallback, useMemo, useState } from "react";
import { getApplicableThemes } from "../../lib/object-theme-applicability";
import type { IconInstance, ObjectInstance, SpaceVisualInstance } from "../../types";
import type { AlignDirection } from "../../utils";
import { ObjectFinishSwatches } from "./ObjectFinishSwatches";
import { ObjectVariantGrid } from "./ObjectVariantGrid";
import { SpaceGroupColorSwatches } from "./SpaceGroupColorSwatches";
import { useMapDraftStore } from "../../store/map-draft-store";

interface MultiSelectDetailPanelProps {
	/** IDs of all selected items */
	selectedIds: string[];
	/** Type of items selected */
	selectionType: "space" | "icon" | "object" | "filler" | "label";
	/** All spaces on the floor */
	spaces: Space[];
	/** Placed spaces (position and rotation come from the layout) */
	spaceVisuals?: SpaceVisualInstance[];
	/** All icons on the floor */
	icons?: IconInstance[];
	/** All objects on the floor */
	objects?: ObjectInstance[];
	/** All space types for display */
	spaceTypes: SpaceType[];
	/** Full object template map — family detection + variant listing */
	objectTemplates?: Map<string, ObjectTemplate>;
	/** Apply a finish to every selected object (batch, resolves after invalidation) */
	onBatchObjectTheme?: (ids: string[], theme: FloorObjectTheme) => Promise<void>;
	/** Swap every selected object to a sibling variant template (batch) */
	onBatchObjectVariant?: (ids: string[], newTemplateId: string) => Promise<void>;
	/** Clear selection callback */
	onClearSelection: () => void;
	/** Collapse sidebar callback */
	onCollapse?: () => void;
	/** Alignment callback */
	onAlign?: (direction: AlignDirection) => void;
	/** Distribution callback */
	onDistribute?: (axis: "horizontal" | "vertical") => void;
	/** Batch rotation update for spaces/objects */
	onBatchRotation?: (rotation: number) => void;
	/** Mass delete all selected items (opens a confirm modal). */
	onDeleteAll?: () => void;
}

export function MultiSelectDetailPanel({
	selectedIds,
	selectionType,
	spaces,
	spaceVisuals = [],
	icons = [],
	objects = [],
	spaceTypes,
	objectTemplates,
	onBatchObjectTheme,
	onBatchObjectVariant,
	onClearSelection,
	onCollapse,
	onAlign,
	onDistribute,
	onBatchRotation,
	onDeleteAll,
}: MultiSelectDetailPanelProps) {
	const queryClient = useQueryClient();

	// Fetch amenities for display (only used for spaces)
	const { data: amenities = [] } = useQuery({
		queryKey: ["amenities"],
		queryFn: amenitiesApi.list,
		enabled: selectionType === "space",
	});

	// Get the selected items based on type
	const selectedSpaces = useMemo(
		() => (selectionType === "space" ? spaces.filter((s) => selectedIds.includes(s._id)) : []),
		[spaces, selectedIds, selectionType],
	);

	// ── Space Group assignment ("Add to group") ─────────────────────────
	const placeId = selectedSpaces[0]?.place_id;
	const [targetGroupId, setTargetGroupId] = useState("");
	const [creatingGroup, setCreatingGroup] = useState(false);
	const [newGroupName, setNewGroupName] = useState("");
	const [newGroupColor, setNewGroupColor] = useState(SPACE_GROUP_COLOR_PRESETS[0].hex);

	const { data: floorGroups = [] } = useQuery({
		queryKey: ["spaceGroups", placeId],
		queryFn: () => spaceGroupsApi.listByPlace(placeId as string),
		enabled: selectionType === "space" && !!placeId,
	});

	// A space that exists only in the draft has no stored record to put in a group.
	const storedSpaces = useMapDraftStore((s) => s.base.spaces);
	const hasUnsavedSpace = useMemo(() => {
		const stored = new Set(storedSpaces.map((space) => space._id));
		return selectionType === "space" && selectedIds.some((id) => !stored.has(id));
	}, [storedSpaces, selectedIds, selectionType]);

	const invalidateGroupData = useCallback(() => {
		queryClient.invalidateQueries({ queryKey: ["spaceGroups", placeId] });
		queryClient.invalidateQueries({ queryKey: ["spaces", placeId] });
		queryClient.invalidateQueries({ queryKey: ["spaceViewerAccess", placeId] });
	}, [queryClient, placeId]);

	const addToGroupMutation = useMutation({
		mutationFn: (groupId: string) => spaceGroupsApi.addMembers(groupId, selectedIds),
		onSuccess: () => {
			invalidateGroupData();
			setTargetGroupId("");
		},
	});

	const createGroupMutation = useMutation({
		mutationFn: async () => {
			const group = await spaceGroupsApi.create({
				place_id: placeId as string,
				name: newGroupName.trim(),
				color: newGroupColor,
			});
			return spaceGroupsApi.addMembers(group._id, selectedIds);
		},
		onSuccess: () => {
			invalidateGroupData();
			setCreatingGroup(false);
			setNewGroupName("");
		},
	});

	const selectedIcons = useMemo(
		() => (selectionType === "icon" ? icons.filter((i) => selectedIds.includes(i.id)) : []),
		[icons, selectedIds, selectionType],
	);

	const selectedObjects = useMemo(
		() => (selectionType === "object" ? objects.filter((o) => selectedIds.includes(o.id)) : []),
		[objects, selectedIds, selectionType],
	);

	// ── Object family: shared theme + variant (same-family selections) ──
	// Representative template when EVERY selected object resolves to the
	// same family (type + category); null on mixed families or any missing
	// template — the Variant/Finish sections simply don't render then.
	const sharedFamily = useMemo(() => {
		if (selectionType !== "object" || selectedObjects.length === 0 || !objectTemplates) {
			return null;
		}
		const templates = selectedObjects.map((o) => objectTemplates.get(o.templateId));
		const first = templates[0];
		if (!first) return null;
		const allSame = templates.every(
			(t) => t && t.type === first.type && t.category === first.category,
		);
		return allSame ? first : null;
	}, [selectionType, selectedObjects, objectTemplates]);

	const isMixedObjectFamily =
		selectionType === "object" &&
		selectedObjects.length > 0 &&
		objectTemplates !== undefined &&
		sharedFamily === null;

	// Shared finish across the selection (unset theme = grey base); null = mixed.
	const sharedTheme = useMemo(() => {
		if (selectedObjects.length === 0) return null;
		const first = selectedObjects[0].theme ?? "grey";
		return selectedObjects.every((o) => (o.theme ?? "grey") === first) ? first : null;
	}, [selectedObjects]);

	// Shared variant template across the selection; null = mixed.
	const sharedTemplateId = useMemo(() => {
		if (selectedObjects.length === 0) return null;
		const first = selectedObjects[0].templateId;
		return selectedObjects.every((o) => o.templateId === first) ? first : null;
	}, [selectedObjects]);

	// Same filter as ObjectEditPanel: deprecated variants are hidden unless
	// ALL selected objects currently use one (sharedTemplateId match).
	const familyVariants = useMemo(() => {
		if (!sharedFamily?.variant || !objectTemplates) return [];
		return [...objectTemplates.values()]
			.filter(
				(t) =>
					t.variant &&
					t.type === sharedFamily.type &&
					t.category === sharedFamily.category &&
					(!t.deprecated || t._id === sharedTemplateId),
			)
			.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
	}, [objectTemplates, sharedFamily, sharedTemplateId]);

	const applicableObjectThemes = sharedFamily
		? getApplicableThemes({ name: sharedFamily.name, category: sharedFamily.category })
		: [];

	// The batch handlers own their errors/toasts and always resolve — these
	// mutations exist purely for isPending (explicit loading state).
	const batchThemeMutation = useMutation({
		mutationFn: ({ ids, theme }: { ids: string[]; theme: FloorObjectTheme }) =>
			onBatchObjectTheme?.(ids, theme) ?? Promise.resolve(),
	});
	const batchVariantMutation = useMutation({
		mutationFn: ({ ids, templateId }: { ids: string[]; templateId: string }) =>
			onBatchObjectVariant?.(ids, templateId) ?? Promise.resolve(),
	});
	const batchBusy = batchThemeMutation.isPending || batchVariantMutation.isPending;

	// Get the common space type (if all same type) - only for spaces
	const commonSpaceType = useMemo(() => {
		if (selectionType !== "space" || selectedSpaces.length === 0) return null;
		const firstTypeId = selectedSpaces[0].space_type_id;
		const allSameType = selectedSpaces.every((s) => s.space_type_id === firstTypeId);
		if (!allSameType) return null;
		return spaceTypes.find((t) => t._id === firstTypeId) ?? null;
	}, [selectedSpaces, spaceTypes, selectionType]);

	// Calculate shared capacity (null if mixed) - only for spaces
	const sharedCapacity = useMemo(() => {
		if (selectionType !== "space" || selectedSpaces.length === 0) return null;
		const capacities = selectedSpaces.map((s) => s.capacity ?? null);
		const firstCapacity = capacities[0];
		return capacities.every((c) => c === firstCapacity) ? firstCapacity : null;
	}, [selectedSpaces, selectionType]);

	// Calculate shared reservable status (null if mixed) - only for spaces
	const sharedReservable = useMemo(() => {
		if (selectionType !== "space" || selectedSpaces.length === 0) return null;
		const values = selectedSpaces.map((s) => s.is_reservable ?? true);
		const firstValue = values[0];
		return values.every((v) => v === firstValue) ? firstValue : null;
	}, [selectedSpaces, selectionType]);

	// Calculate amenity counts: Map<amenityId, count> - only for spaces
	const amenityCounts = useMemo(() => {
		const counts = new Map<string, number>();
		if (selectionType !== "space") return counts;
		for (const space of selectedSpaces) {
			for (const amenityId of space.amenity_ids || []) {
				counts.set(amenityId, (counts.get(amenityId) || 0) + 1);
			}
		}
		return counts;
	}, [selectedSpaces, selectionType]);

	// Get amenity name by ID
	const getAmenityName = (amenityId: string): string => {
		return amenities.find((a) => a._id === amenityId)?.name ?? amenityId;
	};

	// Calculate shared rotation for spaces/objects (null if mixed)
	const sharedRotation = useMemo(() => {
		if (selectionType === "space") {
			if (selectedSpaces.length === 0) return null;
			const rotations = selectedSpaces.map(
				(s) => spaceVisuals.find((v) => v.spaceId === s._id)?.rotation ?? 0,
			);
			const first = rotations[0];
			return rotations.every((r) => r === first) ? first : null;
		}
		if (selectionType === "object") {
			if (selectedObjects.length === 0) return null;
			const rotations = selectedObjects.map((o) => o.rotation ?? 0);
			const first = rotations[0];
			return rotations.every((r) => r === first) ? first : null;
		}
		return null;
	}, [selectionType, selectedSpaces, spaceVisuals, selectedObjects]);

	// Calculate shared label position for selected Desk spaces (null if mixed).
	// Reads live preview overrides first so the panel reflects in-flight changes,
	// Local state for custom batch rotation
	const [batchRotation, setBatchRotation] = useState<number>(sharedRotation ?? 0);

	// Apply custom batch rotation
	const handleApplyBatchRotation = useCallback(() => {
		onBatchRotation?.(batchRotation);
	}, [onBatchRotation, batchRotation]);

	// Total items on the floor by type
	const totalOfType = useMemo(() => {
		if (selectionType === "space") {
			if (!commonSpaceType) return spaces.length;
			return spaces.filter((s) => s.space_type_id === commonSpaceType._id).length;
		}
		if (selectionType === "icon") return icons.length;
		if (selectionType === "object") return objects.length;
		return 0;
	}, [selectionType, spaces, icons, objects, commonSpaceType]);

	// Type name for display
	const typeName = useMemo(() => {
		if (selectionType === "space") {
			return commonSpaceType?.name ?? "Items";
		}
		if (selectionType === "icon") return selectedIds.length === 1 ? "Icon" : "Icons";
		if (selectionType === "object") return selectedIds.length === 1 ? "Object" : "Objects";
		return "Items";
	}, [selectionType, commonSpaceType, selectedIds.length]);

	// Get display name for an item
	const getItemDisplayName = (id: string): string => {
		if (selectionType === "space") {
			const space = selectedSpaces.find((s) => s._id === id);
			return space?.label || space?.name || id;
		}
		if (selectionType === "icon") {
			const icon = selectedIcons.find((i) => i.id === id);
			return icon?.name || id;
		}
		if (selectionType === "object") {
			const obj = selectedObjects.find((o) => o.id === id);
			return obj?.name || id;
		}
		return id;
	};

	// Two-tab layout: "details" (alignment/rotation/shared props/amenities)
	// vs "items" (the scrollable selection list). Splitting keeps the panel
	// short enough to clear the EditDrawer at the bottom of the screen.
	const [activeTab, setActiveTab] = useState<"details" | "items">("details");

	return (
		<div className="w-full h-full bg-card border-l border-border flex flex-col overflow-hidden">
			{/* Header */}
			<div className="p-4 border-b border-border flex items-center justify-between">
				<h3 className="font-semibold text-foreground text-sm">
					{selectedIds.length} {typeName} Selected
				</h3>
				<div className="flex items-center gap-1">
					<button
						type="button"
						onClick={onClearSelection}
						className="p-1 rounded hover:bg-muted transition-colors"
						aria-label="Clear selection"
						title="Clear selection"
					>
						<X className="w-4 h-4 text-muted-foreground" aria-hidden="true" />
					</button>
					{onCollapse && (
						<button
							type="button"
							onClick={onCollapse}
							className="p-1 rounded hover:bg-muted transition-colors"
							aria-label="Collapse sidebar"
							title="Collapse sidebar"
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
									d="M9 5l7 7-7 7"
								/>
							</svg>
						</button>
					)}
				</div>
			</div>

			{/* Tab bar */}
			<div className="flex border-b border-border flex-shrink-0">
				<button
					type="button"
					onClick={() => setActiveTab("details")}
					className={`flex-1 px-3 py-2 text-xs font-medium transition-colors ${
						activeTab === "details"
							? "text-foreground border-b-2 border-pop-500 -mb-px"
							: "text-muted-foreground hover:text-foreground"
					}`}
				>
					Details
				</button>
				<button
					type="button"
					onClick={() => setActiveTab("items")}
					className={`flex-1 px-3 py-2 text-xs font-medium transition-colors ${
						activeTab === "items"
							? "text-foreground border-b-2 border-pop-500 -mb-px"
							: "text-muted-foreground hover:text-foreground"
					}`}
				>
					Items ({selectedIds.length})
				</button>
			</div>

			{/* Details tab */}
			{activeTab === "details" && (
				<div className="flex-1 overflow-y-auto p-4 space-y-4">
					{/* Selection Summary */}
					<div className="space-y-1">
						<h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
							Selection
						</h4>
						<p className="text-sm text-foreground">
							{selectedIds.length} of {totalOfType} {typeName.toLowerCase()} selected
						</p>
						{selectionType === "space" && !commonSpaceType && selectedIds.length > 0 && (
							<p className="text-xs text-orange-600">Mixed types selected</p>
						)}
						{isMixedObjectFamily && (
							<p className="text-xs text-muted-foreground">
								Mixed object types — select one kind to change variant or finish
							</p>
						)}
					</div>

					{/* Alignment Tools */}
					{onAlign && (
						<div className="space-y-2">
							<h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
								Align
							</h4>
							<div className="grid grid-cols-3 gap-1">
								<Button
									variant="outline"
									size="sm"
									onClick={() => onAlign("left")}
									title="Align Left (Shift+A)"
									className="h-8"
								>
									<AlignLeft className="w-4 h-4" aria-hidden="true" />
								</Button>
								<Button
									variant="outline"
									size="sm"
									onClick={() => onAlign("centerH")}
									title="Center Horizontally (Shift+Q)"
									className="h-8"
								>
									<AlignCenterHorizontal className="w-4 h-4" aria-hidden="true" />
								</Button>
								<Button
									variant="outline"
									size="sm"
									onClick={() => onAlign("right")}
									title="Align Right (Shift+D)"
									className="h-8"
								>
									<AlignRight className="w-4 h-4" aria-hidden="true" />
								</Button>
								<Button
									variant="outline"
									size="sm"
									onClick={() => onAlign("top")}
									title="Align Top (Shift+W)"
									className="h-8"
								>
									<AlignStartVertical className="w-4 h-4" aria-hidden="true" />
								</Button>
								<Button
									variant="outline"
									size="sm"
									onClick={() => onAlign("centerV")}
									title="Center Vertically (Shift+E)"
									className="h-8"
								>
									<AlignCenterVertical className="w-4 h-4" aria-hidden="true" />
								</Button>
								<Button
									variant="outline"
									size="sm"
									onClick={() => onAlign("bottom")}
									title="Align Bottom (Shift+S)"
									className="h-8"
								>
									<AlignEndVertical className="w-4 h-4" aria-hidden="true" />
								</Button>
							</div>
						</div>
					)}

					{/* Distribution Tools (only show when 3+ items selected) */}
					{onDistribute && selectedIds.length >= 3 && (
						<div className="space-y-2">
							<h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
								Distribute
							</h4>
							<div className="grid grid-cols-2 gap-1">
								<Button
									variant="outline"
									size="sm"
									onClick={() => onDistribute("horizontal")}
									title="Distribute Horizontally (Shift+H)"
									className="h-8"
								>
									<AlignHorizontalDistributeCenter className="w-4 h-4 mr-1" aria-hidden="true" />
									<span className="text-xs">Horizontal</span>
								</Button>
								<Button
									variant="outline"
									size="sm"
									onClick={() => onDistribute("vertical")}
									title="Distribute Vertically (Shift+V)"
									className="h-8"
								>
									<AlignVerticalDistributeCenter className="w-4 h-4 mr-1" aria-hidden="true" />
									<span className="text-xs">Vertical</span>
								</Button>
							</div>
						</div>
					)}

					{/* Rotation (spaces and objects only) */}
					{onBatchRotation && (selectionType === "space" || selectionType === "object") && (
						<div className="space-y-2">
							<h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider flex items-center gap-1">
								<RotateCw className="w-3 h-3" aria-hidden="true" />
								Rotation
							</h4>
							<p className="text-xs text-muted-foreground">
								{sharedRotation !== null ? `All selected: ${sharedRotation}°` : "Mixed rotations"}
							</p>
							<div className="grid grid-cols-4 gap-1">
								{[0, 90, 180, 270].map((preset) => (
									<Button
										key={preset}
										variant={sharedRotation === preset ? "primary" : "outline"}
										size="sm"
										onClick={() => onBatchRotation(preset)}
										className="h-8"
									>
										{preset}°
									</Button>
								))}
							</div>
							{selectionType !== "space" && (
								<div className="flex items-center gap-2">
									<NumberInput
										label="Custom angle"
										value={batchRotation}
										onChange={setBatchRotation}
										min={0}
										max={359}
										step={1}
										suffix="°"
									/>
									<Button
										variant="pop"
										size="sm"
										className="flex-shrink-0"
										onClick={handleApplyBatchRotation}
									>
										Apply
									</Button>
								</div>
							)}
						</div>
					)}

					{/* Object-specific: Variant (same-family selections only) */}
					{selectionType === "object" && onBatchObjectVariant && familyVariants.length > 1 && (
						<div className="space-y-2">
							<h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
								Variant
							</h4>
							{batchVariantMutation.isPending && (
								<p className="text-xs text-muted-foreground">Applying…</p>
							)}
							<ObjectVariantGrid
								variants={familyVariants}
								activeTemplateId={sharedTemplateId}
								previewTheme={sharedTheme ?? "grey"}
								familyName={sharedFamily?.name}
								disabled={batchBusy}
								onPick={(t) => {
									if (t._id === sharedTemplateId) return;
									batchVariantMutation.mutate({ ids: selectedIds, templateId: t._id });
								}}
							/>
						</div>
					)}

					{/* Object-specific: Finish (same-family selections only) */}
					{selectionType === "object" &&
						onBatchObjectTheme &&
						sharedFamily &&
						applicableObjectThemes.length > 1 && (
							<div className="space-y-2">
								<h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
									Finish
								</h4>
								{batchThemeMutation.isPending && (
									<p className="text-xs text-muted-foreground">Applying…</p>
								)}
								<ObjectFinishSwatches
									themes={applicableObjectThemes}
									activeTheme={sharedTheme}
									disabled={batchBusy}
									onPick={(theme) => {
										if (theme === sharedTheme) return;
										batchThemeMutation.mutate({ ids: selectedIds, theme });
									}}
								/>
							</div>
						)}

					{/* Space-specific: Shared Properties */}
					{selectionType === "space" && (
						<div className="space-y-2">
							<h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
								Shared Properties
							</h4>
							<div className="space-y-2 text-sm">
								{/* Capacity */}
								<div className="flex justify-between items-center">
									<span className="text-muted-foreground">Capacity</span>
									<span className="font-medium text-foreground">
										{sharedCapacity !== null ? sharedCapacity : "Mixed"}
									</span>
								</div>

								{/* Reservable */}
								<div className="flex justify-between items-center">
									<span className="text-muted-foreground">Reservable</span>
									<span className="font-medium text-foreground">
										{sharedReservable !== null ? (sharedReservable ? "Yes" : "No") : "Mixed"}
									</span>
								</div>
							</div>
						</div>
					)}

					{/* Space-specific: Add to Space Group */}
					{selectionType === "space" && selectedSpaces.length > 0 && (
						<div className="space-y-2">
							<h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
								Group
							</h4>
							{hasUnsavedSpace ? (
								<p data-testid="save-map-first" className="text-sm text-muted-foreground">
									Save the map first. New spaces can join a group once they are stored.
								</p>
							) : creatingGroup ? (
								<div className="space-y-2">
									<input
										type="text"
										value={newGroupName}
										onChange={(e) => setNewGroupName(e.target.value)}
										placeholder="Group name"
										className="w-full px-3 py-1.5 text-sm border border-border rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
									/>
									<SpaceGroupColorSwatches value={newGroupColor} onChange={setNewGroupColor} />
									<div className="flex gap-2">
										<Button
											variant="secondary"
											size="sm"
											className="flex-1"
											onClick={() => setCreatingGroup(false)}
										>
											Cancel
										</Button>
										<Button
											size="sm"
											className="flex-1"
											isLoading={createGroupMutation.isPending}
											disabled={!newGroupName.trim()}
											onClick={() => createGroupMutation.mutate()}
										>
											Create & Add
										</Button>
									</div>
								</div>
							) : (
								<div className="space-y-2">
									<select
										value={targetGroupId}
										onChange={(e) => {
											if (e.target.value === "__new__") {
												setCreatingGroup(true);
											} else {
												setTargetGroupId(e.target.value);
											}
										}}
										className="w-full px-3 py-1.5 text-sm border border-border rounded-xl bg-white focus:outline-none focus:ring-2 focus:ring-pop-500/20 focus:border-pop-500"
									>
										<option value="">Choose a group…</option>
										{floorGroups.map((g) => (
											<option key={g._id} value={g._id}>
												{g.name}
											</option>
										))}
										<option value="__new__">+ New group…</option>
									</select>
									{targetGroupId && (
										<Button
											size="sm"
											className="w-full"
											isLoading={addToGroupMutation.isPending}
											onClick={() => addToGroupMutation.mutate(targetGroupId)}
										>
											Add {selectedIds.length} {selectedIds.length === 1 ? "space" : "spaces"} to
											group
										</Button>
									)}
								</div>
							)}
						</div>
					)}

					{/* Space-specific: Amenities */}
					{selectionType === "space" && amenityCounts.size > 0 && (
						<div className="space-y-2">
							<h4 className="text-xs font-medium text-muted-foreground uppercase tracking-wider">
								Amenities
							</h4>
							<div className="space-y-1">
								{Array.from(amenityCounts.entries())
									.sort((a, b) => b[1] - a[1]) // Sort by count descending
									.map(([amenityId, count]) => (
										<div key={amenityId} className="flex justify-between text-sm">
											<span className="text-muted-foreground truncate">
												{getAmenityName(amenityId)}
											</span>
											<span className="text-foreground font-medium ml-2 flex-shrink-0">
												{count}/{selectedIds.length}
											</span>
										</div>
									))}
							</div>
						</div>
					)}
				</div>
			)}

			{/* Items tab — scrollable list, fills remaining height */}
			{activeTab === "items" && (
				<div className="flex-1 overflow-y-auto p-4 space-y-1">
					{selectedIds.map((id) => (
						<div
							key={id}
							className="text-sm px-2 py-1 bg-muted rounded border border-border text-foreground truncate"
						>
							{getItemDisplayName(id)}
						</div>
					))}
				</div>
			)}

			{/* Footer Actions */}
			<div className="p-4 border-t border-border flex-shrink-0 space-y-2">
				{onDeleteAll && (
					<Button variant="danger" className="w-full" onClick={onDeleteAll} disabled={batchBusy}>
						<Trash2 className="w-4 h-4 mr-2" aria-hidden="true" />
						Delete {selectedIds.length} {typeName}
					</Button>
				)}
				<Button variant="secondary" className="w-full" onClick={onClearSelection}>
					Clear Selection
				</Button>
			</div>
		</div>
	);
}
