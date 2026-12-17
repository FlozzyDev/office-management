/**
 * LabelDetailsPanel — admin mode floating panel for a drilled-in space label.
 *
 * Opens when the user clicks a space's label after the space is selected.
 * Hosts: label text editing (live preview), background, drag hint. For a
 * room, office or area of interest the text is the title over one to three
 * lines with its size (`ZoneTitleFields`).
 * "Back" demotes selection from entityLabel → entities[space], reopening
 * SpaceEditPanel without losing the parent space selection.
 *
 * Drag-on-canvas itself lives in the renderer and is gated on this
 * selection — see `features/maps/components/canvas/pixi/renderers/spaces/create.ts`.
 */

import { Checkbox, DetailPanel, DetailSection, Input } from "@/components";
import type { Space, SpaceType } from "@/lib/api";
import type { MapMetrics } from "@app/map-core";
import {
	type KeyboardEvent,
	useCallback,
	useEffect,
	useId,
	useMemo,
	useRef,
	useState,
} from "react";
import { useSectionEditStore } from "../../store/section-edit-store";
import { useSelectionStore } from "../../store/selection-store";
import type { SpaceVisualInstance } from "../../types";
import { patchPositions, updateSpace } from "../../lib/map-draft";
import { LabelBackgroundSwatches } from "./LabelBackgroundSwatches";
import { ZoneTitleFields } from "./ZoneTitleFields";
import { checkpointDraft, editDraft, useMapDraftStore } from "../../store/map-draft-store";

interface LabelDetailsPanelProps {
	space: Space;
	spaceType: SpaceType | null;
	spaceVisual: SpaceVisualInstance | undefined;
	metrics: MapMetrics;
	/** Size of the icon the area's label hangs under, when one stands for the area. */
	labelUnderIconSize?: number;
}

export function LabelDetailsPanel({
	space,
	spaceType,
	spaceVisual,
	metrics,
	labelUnderIconSize,
}: LabelDetailsPanelProps) {
	const labelInputId = useId();
	const firstInputRef = useRef<HTMLInputElement | null>(null);
	const titleRef = useRef<HTMLTextAreaElement | null>(null);
	const isDesk = spaceType?.name === "Desk";
	const isMeetingRoom = spaceType?.category === "room";

	// Area-backed spaces (Meeting Rooms, Offices, Areas of Interest) render
	// their label via the section; the draft keeps the two in step.
	const sections = useMapDraftStore((s) => s.doc.sections);
	const updateSectionLabelOnSection = useSectionEditStore((s) => s.updateSectionLabel);
	const linkedSectionId = useMemo(() => {
		for (const [id, section] of sections) {
			if (section.spaceId === space._id) return id;
		}
		return null;
	}, [sections, space._id]);

	// Auto-focus + select the label text on mount so the user can press L (or
	// click Edit Label), start typing immediately, hit Enter, and be done.
	useEffect(() => {
		const field = firstInputRef.current ?? titleRef.current;
		field?.focus();
		field?.select();
	}, []);

	const initialLines: string[] = space.label_lines?.length
		? [...space.label_lines]
		: [space.label ?? ""];
	const [label, setLabel] = useState<string>(space.label ?? "");
	const [lines, setLines] = useState<string[]>(initialLines);

	// The background pill lives on the position for desks and on the section
	// label for area-backed spaces.
	const linkedSection = linkedSectionId ? sections.get(linkedSectionId) : undefined;
	const hasBackground = linkedSectionId
		? (linkedSection?.label?.hasBackground ?? false)
		: (spaceVisual?.labelHasBackground ?? false);
	const backgroundColor = linkedSectionId
		? linkedSection?.label?.backgroundColor
		: spaceVisual?.labelBackgroundColor;

	// Reset local state when switching between labels.
	useEffect(() => {
		setLabel((current) => (current.trim() === (space.label ?? "") ? current : (space.label ?? "")));
		setLines(space.label_lines?.length ? [...space.label_lines] : [space.label ?? ""]);
	}, [space.label, space.label_lines]);

	const setBackground = useCallback(
		(next: boolean, color?: string) => {
			if (linkedSectionId) {
				checkpointDraft();
				updateSectionLabelOnSection(linkedSectionId, {
					hasBackground: next,
					...(color ? { backgroundColor: color } : {}),
				});
			} else if (spaceVisual) {
				editDraft((draft) =>
					patchPositions(draft, {
						[spaceVisual.spaceId]: {
							labelHasBackground: next,
							...(color ? { labelBackgroundColor: color } : {}),
						},
					}),
				);
			}
		},
		[spaceVisual, linkedSectionId, updateSectionLabelOnSection],
	);
	const handleBackgroundChange = useCallback(
		(next: boolean) => setBackground(next),
		[setBackground],
	);
	// Picking a color implies the background should be on.
	const handleBackgroundColorChange = useCallback(
		(hex: string) => setBackground(true, hex),
		[setBackground],
	);

	const handleBack = useCallback(() => {
		useSelectionStore.getState().demoteEntityLabelToParent();
	}, []);

	// Typing edits the draft as it goes (one undo step per burst). An empty
	// label is never written: leaving the field empty puts the old text back.
	const handleLabelChange = useCallback(
		(next: string) => {
			setLabel(next);
			if (!next.trim()) return;
			editDraft(
				(draft) => updateSpace(draft, space._id, { label: next.trim() }),
				`space-label:${space._id}`,
			);
		},
		[space._id],
	);

	const handleLabelCommit = useCallback(() => {
		if (!label.trim()) setLabel(space.label ?? "");
	}, [label, space.label]);

	const handleLineChange = useCallback(
		(index: number, next: string) => {
			const newLines = [...lines];
			newLines[index] = next;
			setLines(newLines);
			const joined = newLines.filter((l) => l.trim()).join(" ");
			if (!joined) return;
			editDraft(
				(draft) => updateSpace(draft, space._id, { label_lines: newLines, label: joined }),
				`space-label:${space._id}`,
			);
		},
		[lines, space._id],
	);

	const handleLinesCommit = useCallback(() => {
		if (lines.every((l) => !l.trim())) {
			setLines(space.label_lines?.length ? [...space.label_lines] : [space.label ?? ""]);
		}
	}, [lines, space.label, space.label_lines]);

	const offset = spaceVisual?.labelOffset;
	const hasManualNudge = !!offset && (offset.dx !== 0 || offset.dy !== 0);

	// Enter acts as a "commit + back" affordance inside the label inputs:
	// commits the current edit (same as blur), then demotes selection to the
	// parent space so SpaceDetails reopens. Faster round-trip than blur → click X.
	const handleSingleLineKeyDown = useCallback(
		(e: KeyboardEvent<HTMLInputElement>) => {
			if (e.key !== "Enter") return;
			e.preventDefault();
			handleLabelCommit();
			handleBack();
		},
		[handleLabelCommit, handleBack],
	);
	const handleMultiLineKeyDown = useCallback(
		(e: KeyboardEvent<HTMLInputElement>) => {
			if (e.key !== "Enter") return;
			e.preventDefault();
			handleLinesCommit();
			handleBack();
		},
		[handleLinesCommit, handleBack],
	);

	return (
		<DetailPanel title="Label" onClose={handleBack} closeStyle="back" width="w-full">
			<DetailSection title="Text">
				{linkedSection ? (
					<ZoneTitleFields
						space={space}
						section={linkedSection}
						metrics={metrics}
						underIconSize={labelUnderIconSize}
						textareaRef={titleRef}
					/>
				) : isMeetingRoom ? (
					<div className="space-y-2">
						{lines.map((line, i) => (
							<Input
								key={i}
								ref={i === 0 ? firstInputRef : undefined}
								value={line}
								onChange={(e) => handleLineChange(i, e.target.value)}
								onBlur={handleLinesCommit}
								onKeyDown={handleMultiLineKeyDown}
								placeholder={i === 0 ? "Room name" : "Subtitle"}
								className="text-sm"
							/>
						))}
					</div>
				) : (
					<Input
						id={labelInputId}
						ref={firstInputRef}
						value={label}
						onChange={(e) => handleLabelChange(e.target.value)}
						onBlur={handleLabelCommit}
						onKeyDown={handleSingleLineKeyDown}
						placeholder="e.g., D-001"
						className="text-sm"
					/>
				)}
			</DetailSection>

			{(spaceVisual || linkedSectionId) && (
				<DetailSection title="Background">
					<Checkbox
						checked={hasBackground}
						onChange={handleBackgroundChange}
						label="Show background"
						description="Adds a soft pill behind the label for legibility over busy floor textures."
					/>
					{hasBackground && (
						<div className="pt-2">
							<LabelBackgroundSwatches
								value={backgroundColor}
								onChange={handleBackgroundColorChange}
							/>
						</div>
					)}
				</DetailSection>
			)}

			{isDesk && spaceVisual && (
				<DetailSection title="Position">
					<p className="text-xs text-muted-foreground leading-snug">
						Drag the label on the canvas to position it. Lands on whole pixels and stays put when
						the desk rotates. Arrow keys nudge 1 px (Shift+arrow = 10 px) while the label is
						selected.
						{hasManualNudge ? (
							<span className="block mt-1 text-pop-600">Manual position set.</span>
						) : null}
					</p>
				</DetailSection>
			)}
		</DetailPanel>
	);
}
