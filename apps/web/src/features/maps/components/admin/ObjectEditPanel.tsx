/**
 * ObjectEditPanel — admin mode floating panel for floor objects.
 *
 * Name + type + size + delete. The Size fields mirror the canvas SE-corner
 * resize handle: pixels, aspect ratio locked, clamped to the limits.
 */

import { Button, DetailPanel, DetailSection, Input } from "@/components";
import type { FloorObjectTheme, ObjectTemplate, Space, SpaceType } from "@/lib/api";
import type { MapMetrics } from "@app/map-core";
import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useId, useMemo, useState } from "react";
import { BookingSlotsField } from "./BookingSlotsField";
import { FlipButton } from "./FlipButton";
import { SizeFields } from "./SizeFields";
import { getApplicableThemes } from "../../lib/object-theme-applicability";
import {
	makeObjectBookable,
	newRecordId,
	removeObjectBooking,
	updateObject,
} from "../../lib/map-draft";
import { editDraft } from "../../store/map-draft-store";
import type { ObjectInstance } from "../../types";
import { ObjectFinishSwatches } from "./ObjectFinishSwatches";
import { ObjectVariantGrid } from "./ObjectVariantGrid";

interface ObjectEditPanelProps {
	object: ObjectInstance;
	template?: ObjectTemplate;
	/** Full template map — used to offer sibling variants of the same family. */
	objectTemplates?: Map<string, ObjectTemplate>;
	onClose: () => void;
	onDelete: (objectId: string) => void;
	metrics: MapMetrics;
	/** Apply a new size (mirrors the canvas resize handle). */
	onSizeChange: (objectId: string, size: { width: number; height: number }) => void;
	/** Swap to a sibling variant template. */
	onVariantChange?: (objectId: string, newTemplateId: string) => void;
	/** The space that makes this object bookable, when it is. */
	linkedSpace?: Space;
	/** The Spot type a bookable object's space is created with. */
	spotType?: SpaceType;
}

export function ObjectEditPanel({
	object,
	template,
	objectTemplates,
	onClose,
	onDelete,
	metrics,
	onSizeChange,
	onVariantChange,
	linkedSpace,
	spotType,
}: ObjectEditPanelProps) {
	const nameInputId = useId();

	const [name, setName] = useState(object.name ?? "");

	// biome-ignore lint/correctness/useExhaustiveDependencies: intentionally syncs on object.id change
	useEffect(() => {
		setName(object.name ?? "");
	}, [object.id]);

	const handleNameBlur = useCallback(() => {
		if (name === (object.name ?? "")) return;
		editDraft((draft) => updateObject(draft, object.id, { name }));
	}, [name, object.id, object.name]);

	// Applicable finishes for this template (single-material objects get
	// only "grey" and therefore no Finish section at all).
	const applicableThemes = getApplicableThemes({
		name: template?.name,
		category: template?.category,
	});
	const currentTheme = object.theme ?? "grey";

	// The renderer swaps the themed texture on the next render pass.
	const handleThemeChange = useCallback(
		(theme: FloorObjectTheme) => {
			editDraft((draft) => updateObject(draft, object.id, { theme }));
		},
		[object.id],
	);

	// Sibling variants of this object's family (same type+category, all with a
	// variant id). Custom uploads have no variant → empty list → no section.
	// Deprecated variants are hidden EXCEPT the one currently applied, so an
	// object on removed art still shows what it is.
	const familyVariants = useMemo(() => {
		if (!template?.variant || !objectTemplates) return [];
		return [...objectTemplates.values()]
			.filter(
				(t) =>
					t.variant &&
					t.type === template.type &&
					t.category === template.category &&
					(!t.deprecated || t._id === template._id),
			)
			.sort((a, b) => (a.order ?? 0) - (b.order ?? 0));
	}, [objectTemplates, template?.variant, template?.type, template?.category, template?._id]);

	const handleVariantPick = useCallback(
		(newTemplate: ObjectTemplate) => {
			if (newTemplate._id === template?._id) return;
			onVariantChange?.(object.id, newTemplate._id);
		},
		[object.id, onVariantChange, template?._id],
	);

	const displayName = object.name || template?.name || "Object";

	const canBeBookable = !!template?.reservable_option && (!!spotType || !!linkedSpace);
	const handleToggleBookable = useCallback(() => {
		if (linkedSpace) {
			editDraft((draft) => removeObjectBooking(draft, object.id));
		} else if (spotType) {
			editDraft((draft) =>
				makeObjectBookable(draft, object.id, { spaceId: newRecordId(), spaceType: spotType }),
			);
		}
	}, [linkedSpace, spotType, object.id]);

	return (
		<DetailPanel title={displayName} onClose={onClose} closeStyle="back" width="w-full">
			<DetailSection title="Details">
				<div className="space-y-3">
					<div>
						<label
							htmlFor={nameInputId}
							className="block text-xs font-medium text-muted-foreground mb-1"
						>
							Name
						</label>
						<Input
							id={nameInputId}
							value={name}
							onChange={(e) => setName(e.target.value)}
							onBlur={handleNameBlur}
							placeholder="Optional label"
							className="text-sm"
						/>
					</div>

					{template?.name && (
						<div>
							<span className="block text-xs font-medium text-muted-foreground mb-1">Type</span>
							<div className="text-sm text-foreground py-2 px-3 bg-muted rounded-lg">
								{template.name}
							</div>
						</div>
					)}
				</div>
			</DetailSection>

			{familyVariants.length > 1 && onVariantChange && (
				<DetailSection title="Variant">
					<ObjectVariantGrid
						variants={familyVariants}
						activeTemplateId={template?._id ?? null}
						previewTheme={currentTheme}
						familyName={template?.name}
						onPick={handleVariantPick}
					/>
				</DetailSection>
			)}

			{template && (
				<DetailSection title="Size">
					<SizeFields
						id={object.id}
						kind="object"
						position={object}
						template={template}
						metrics={metrics}
						onSizeChange={onSizeChange}
					/>
					<FlipButton id={object.id} flipped={object.flip ?? false} />
				</DetailSection>
			)}

			{canBeBookable && (
				<DetailSection title="Booking">
					<div className="space-y-3">
						<Button
							variant={linkedSpace ? "pop" : "secondary"}
							className="w-full"
							aria-pressed={!!linkedSpace}
							onClick={handleToggleBookable}
							data-testid="object-bookable-toggle"
						>
							{linkedSpace ? "Bookable" : "Make bookable"}
						</Button>
						{linkedSpace && <BookingSlotsField space={linkedSpace} metrics={metrics} />}
					</div>
				</DetailSection>
			)}

			{applicableThemes.length > 1 && (
				<DetailSection title="Finish">
					<ObjectFinishSwatches
						themes={applicableThemes}
						activeTheme={currentTheme}
						onPick={handleThemeChange}
					/>
				</DetailSection>
			)}

			<DetailSection title="Actions">
				<div className="space-y-2">
					<Button variant="danger" className="w-full" onClick={() => onDelete(object.id)}>
						<Trash2 className="w-4 h-4 mr-2" />
						Delete
					</Button>
				</div>
			</DetailSection>
		</DetailPanel>
	);
}
