/**
 * SpaceEditPanel — admin mode floating panel for a single selected Space.
 *
 * Covers all space types (workspaces, parking, Meeting Rooms, Offices,
 * Areas of Interest). For area-backed spaces (those with a linked section),
 * an "Edit Area Shape" button is surfaced so admins can enter section
 * vertex edit mode directly from this panel — there is no separate area
 * details panel anymore.
 */

import { Button, DetailPanel, DetailSection, Input } from "@/components";
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import type { Space, SpaceType, SpaceVisualObject } from "@/lib/api";
import type { MapMetrics } from "@app/map-core";
import { cn } from "@/lib/utils";
import { Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useCallback, useId, useMemo } from "react";
import { useSectionEditStore } from "../../store/section-edit-store";
import { useSelectionStore } from "../../store/selection-store";
import type { SpaceVisualInstance } from "../../types";
import { BookingSlotsField } from "./BookingSlotsField";
import { FlipButton } from "./FlipButton";
import { SizeFields } from "./SizeFields";
import { ZoneTitleFields } from "./ZoneTitleFields";
import { patchPositions } from "../../lib/map-draft";
import { checkpointDraft, editDraft, useMapDraftStore } from "../../store/map-draft-store";

interface SpaceEditPanelProps {
	space: Space;
	spaceType?: SpaceType;
	placeId: string | undefined;
	onClose: () => void;
	onDelete: (spaceId: string) => void;
	/** Visual instance for this space (when placed on the map). */
	spaceVisual?: SpaceVisualInstance;
	/** Template of the placed piece: the size fields show when both are present. */
	template?: SpaceVisualObject;
	metrics: MapMetrics;
	onSizeChange: (spaceId: string, size: { width: number; height: number }) => void;
	/** Size of the icon the area's label hangs under, when one stands for the area. */
	labelUnderIconSize?: number;
}

export function SpaceEditPanel({
	space,
	spaceType: _spaceType,
	placeId: _placeId,
	onClose,
	onDelete,
	spaceVisual,
	template,
	metrics,
	onSizeChange,
	labelUnderIconSize,
}: SpaceEditPanelProps) {
	const labelInputId = useId();

	// Reverse-lookup the section linked to this space — when present, the
	// space is area-backed (Meeting Room / Office / Area of Interest) and the
	// "Edit Area Shape" affordance is shown so admins can edit the polygon's
	// vertex handles directly on the canvas.
	const sections = useMapDraftStore((s) => s.doc.sections);
	const editingSectionId = useSectionEditStore((s) => s.editingSectionId);
	const enterSectionEditMode = useSectionEditStore((s) => s.enterSectionEditMode);
	const exitSectionEditMode = useSectionEditStore((s) => s.exitSectionEditMode);
	const linkedSectionId = useMemo(() => {
		for (const [id, section] of sections) {
			if (section.spaceId === space._id) return id;
		}
		return null;
	}, [sections, space._id]);
	const isEditingShape = linkedSectionId !== null && editingSectionId === linkedSectionId;

	const handleToggleShapeEdit = useCallback(() => {
		if (!linkedSectionId) return;
		if (isEditingShape) {
			exitSectionEditMode();
		} else {
			enterSectionEditMode(linkedSectionId);
		}
	}, [linkedSectionId, isEditingShape, enterSectionEditMode, exitSectionEditMode]);

	// Label reset has two flavors depending on the space kind:
	//  - Area-backed (linkedSection): clear the section label's manual position
	//    so the renderer falls back to the polygon centroid.
	//  - Visual-backed (e.g. desks via spaceVisual): clear the manual drag
	//    offset AND demote the 1/2/3 slot back to the rotation-based default.
	const updateSectionLabel = useSectionEditStore((s) => s.updateSectionLabel);
	const linkedSection = linkedSectionId ? sections.get(linkedSectionId) : null;
	const hasSectionLabelOverride = linkedSection?.label?.positionOverride === true;
	const hasVisualLabelOffset =
		!!spaceVisual &&
		!!spaceVisual.labelOffset &&
		(spaceVisual.labelOffset.dx !== 0 || spaceVisual.labelOffset.dy !== 0);
	const hasManualLabelCustomization = hasSectionLabelOverride || hasVisualLabelOffset;

	const handleResetLabelPosition = useCallback(() => {
		if (linkedSectionId) {
			checkpointDraft();
			updateSectionLabel(linkedSectionId, { positionOverride: false });
		}
		if (spaceVisual) {
			editDraft((draft) =>
				patchPositions(draft, { [spaceVisual.spaceId]: { labelOffset: { dx: 0, dy: 0 } } }),
			);
		}
	}, [linkedSectionId, updateSectionLabel, spaceVisual]);

	// Both desk-style (spaceVisual) and area-backed (linkedSectionId) spaces
	// route into LabelDetailsPanel for text editing.
	const canEditLabel = !!spaceVisual || !!linkedSectionId;
	const handleEditLabel = useCallback(() => {
		if (!canEditLabel) return;
		useSelectionStore.getState().selectEntityLabel("space", space._id);
	}, [canEditLabel, space._id]);

	const displayName = space.label || space.name || "Space";

	return (
		<DetailPanel title={displayName} onClose={onClose} closeStyle="back" width="w-full">
			<DetailSection title="Details">
				<div className="space-y-3">
					<div>
						<div className="flex items-center justify-between mb-1">
							<label htmlFor={labelInputId} className="text-xs font-medium text-muted-foreground">
								Label
							</label>
							<div className="flex items-center gap-1">
								<Tooltip>
									<TooltipTrigger asChild>
										<button
											type="button"
											onClick={handleResetLabelPosition}
											disabled={!hasManualLabelCustomization}
											aria-label="Reset label position to default"
											className={cn(
												"p-1 rounded-full border border-gray-200 transition-colors",
												hasManualLabelCustomization
													? "text-gray-600 hover:bg-gray-50 hover:border-gray-300 cursor-pointer"
													: "text-gray-300 cursor-not-allowed",
											)}
										>
											<RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
										</button>
									</TooltipTrigger>
									<TooltipContent>
										{hasManualLabelCustomization
											? "Reset label position to default"
											: "Label is at its default position"}
									</TooltipContent>
								</Tooltip>
								{canEditLabel && (
									<Tooltip>
										<TooltipTrigger asChild>
											<button
												type="button"
												onClick={handleEditLabel}
												aria-label="Edit label"
												className="p-1 rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50 hover:border-gray-300 cursor-pointer transition-colors"
											>
												<Pencil className="w-3.5 h-3.5" aria-hidden="true" />
											</button>
										</TooltipTrigger>
										<TooltipContent>Edit label (text, position, drag)</TooltipContent>
									</Tooltip>
								)}
							</div>
						</div>
						{linkedSection ? (
							<ZoneTitleFields
								space={space}
								section={linkedSection}
								metrics={metrics}
								underIconSize={labelUnderIconSize}
								textareaId={labelInputId}
							/>
						) : (
							<Input
								id={labelInputId}
								value={space.label ?? ""}
								disabled
								placeholder="e.g., D-001"
								className="text-sm font-mono opacity-70"
							/>
						)}
					</div>

					{_spaceType?.name && (
						<div>
							<span className="block text-xs font-medium text-muted-foreground mb-1">Type</span>
							<span className="inline-block text-sm text-foreground py-1.5 px-3 bg-muted rounded-full">
								{_spaceType.name}
							</span>
						</div>
					)}
				</div>
			</DetailSection>

			{spaceVisual && template && (
				<DetailSection title="Size">
					<SizeFields
						id={spaceVisual.spaceId}
						kind="desk"
						position={spaceVisual}
						template={template}
						metrics={metrics}
						onSizeChange={onSizeChange}
					/>
					<FlipButton id={spaceVisual.spaceId} flipped={spaceVisual.flip ?? false} />
				</DetailSection>
			)}

			{space.is_reservable && _spaceType?.category !== "aoi" && (
				<DetailSection title="Booking">
					<BookingSlotsField space={space} metrics={metrics} />
				</DetailSection>
			)}

			<DetailSection title="Actions">
				<div className="space-y-2">
					{linkedSectionId && (
						<Button
							variant={isEditingShape ? "pop" : "secondary"}
							className="w-full"
							onClick={handleToggleShapeEdit}
						>
							<Pencil className="w-4 h-4 mr-2" />
							{isEditingShape ? "Done Editing Shape" : "Edit Area Shape"}
						</Button>
					)}
					<Button variant="danger" className="w-full" onClick={() => onDelete(space._id)}>
						<Trash2 className="w-4 h-4 mr-2" />
						Delete
					</Button>
				</div>
			</DetailSection>
		</DetailPanel>
	);
}
