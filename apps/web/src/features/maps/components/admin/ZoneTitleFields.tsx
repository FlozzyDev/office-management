/**
 * Title of a room, office or area of interest as the map draws it: the text
 * over one to three lines, and the size of the name.
 *
 * Both are draft edits. The text goes to the space (`setZoneTitle`), the
 * size to the area's label (`setZoneTitleSize`).
 */

import type { Space } from "@/lib/api";
import {
	type EditableSection,
	type MapMetrics,
	ZONE_TITLE_MAX_LINES,
	calculateGeometricCentroid,
	clampToRange,
	zoneLabelNameSize,
	zoneNameLines,
	zoneTitleLines,
} from "@app/map-core";
import { Minus, Plus } from "lucide-react";
import { type KeyboardEvent, type Ref, useEffect, useMemo, useState } from "react";
import { setZoneTitle, setZoneTitleSize } from "../../lib/map-draft";
import { editDraft, useMapDraftStore } from "../../store/map-draft-store";
import { computeSizedLabel } from "../canvas/pixi/renderers/section-label-sizing";
import { PixelField } from "./PixelField";

interface ZoneTitleFieldsProps {
	space: Pick<Space, "_id" | "label" | "label_lines">;
	section: EditableSection;
	metrics: MapMetrics;
	/** Size of the icon the area's label hangs under, when one stands for it. */
	underIconSize?: number;
	textareaId?: string;
	textareaRef?: Ref<HTMLTextAreaElement>;
}

/** Hold typed text to the line limit: line breaks past the last line become spaces. */
function holdToLineLimit(text: string): string {
	const lines = text.split("\n");
	if (lines.length <= ZONE_TITLE_MAX_LINES) return text;
	return [
		...lines.slice(0, ZONE_TITLE_MAX_LINES - 1),
		lines.slice(ZONE_TITLE_MAX_LINES - 1).join(" "),
	].join("\n");
}

/** The name size the fit-to-zone layout gives this area right now. */
function fittedNameSize(
	section: EditableSection,
	nameLines: string[],
	underIconSize: number | undefined,
	orientation: number,
): number | undefined {
	const vertices = section.rings[0] ?? [];
	if (vertices.length < 3) return undefined;
	const label = section.label;
	const [centerX, centerY] =
		label?.positionOverride && underIconSize === undefined
			? [label.x, label.y]
			: calculateGeometricCentroid(vertices);
	const sized = computeSizedLabel({
		name: nameLines.join(" "),
		nameLines,
		typeName: section.spaceTypeName,
		capacity: section.spaceTypeCategory === "aoi" ? undefined : section.spaceCapacity,
		vertices,
		centerX,
		centerY,
		underIconSize,
		orientation,
	});
	return sized?.lines.find((line) => line.bold)?.fontSize;
}

const STEP_BUTTON_CLASS =
	"p-2 rounded-full border border-gray-200 text-gray-600 hover:bg-gray-50 hover:border-gray-300 cursor-pointer transition-colors disabled:text-gray-300 disabled:cursor-not-allowed disabled:hover:bg-transparent";

export function ZoneTitleFields({
	space,
	section,
	metrics,
	underIconSize,
	textareaId,
	textareaRef,
}: ZoneTitleFieldsProps) {
	const stored = zoneNameLines(space.label ?? "", space.label_lines).join("\n");
	const [text, setText] = useState(stored);

	// Follow the draft (undo, redo, another space) without disturbing typing in progress.
	useEffect(() => {
		setText((current) => (zoneTitleLines(current).join("\n") === stored ? current : stored));
	}, [stored]);

	const handleTextChange = (typed: string) => {
		const next = holdToLineLimit(typed);
		setText(next);
		editDraft((draft) => setZoneTitle(draft, space._id, next), `space-label:${space._id}`);
	};

	const handleTextKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
		if (e.key === "Enter" && text.split("\n").length >= ZONE_TITLE_MAX_LINES) e.preventDefault();
	};

	const limits = metrics.zoneNameSizeLimits;
	const orientation = useMapDraftStore((s) => s.doc.orientation);
	const chosenSize = zoneLabelNameSize(section.label);
	const fittedSize = useMemo(
		() =>
			chosenSize === undefined
				? fittedNameSize(section, stored.split("\n"), underIconSize, orientation)
				: undefined,
		[chosenSize, section, stored, underIconSize, orientation],
	);
	const shownSize = clampToRange(chosenSize ?? fittedSize ?? limits.min, limits);

	const applySize = (size: number | null) =>
		editDraft(
			(draft) => setZoneTitleSize(draft, section.id, size, limits),
			`zone-title-size:${section.id}`,
		);

	return (
		<div className="space-y-3">
			<div>
				<textarea
					id={textareaId}
					ref={textareaRef}
					value={text}
					onChange={(e) => handleTextChange(e.target.value)}
					onKeyDown={handleTextKeyDown}
					onBlur={() => setText(stored)}
					placeholder="Area name"
					rows={Math.min(ZONE_TITLE_MAX_LINES, Math.max(1, text.split("\n").length))}
					className="w-full rounded-xl border border-gray-100 bg-white px-3 py-2 text-sm resize-none focus:outline-none focus:ring-2 focus:ring-primary-500/20 focus:border-primary-500 transition-all duration-150"
					data-testid="zone-title-text"
				/>
				<p className="mt-1 text-xs text-muted-foreground">
					Enter starts a new line on the map, up to {ZONE_TITLE_MAX_LINES}. Lists and bookings show
					the name on one line.
				</p>
			</div>

			<div>
				<div className="flex items-end gap-2">
					<PixelField
						label="Title size"
						value={shownSize}
						range={limits}
						onCommit={applySize}
						testId="zone-title-size"
					/>
					<button
						type="button"
						onClick={() => applySize(shownSize - 1)}
						disabled={shownSize <= limits.min}
						aria-label="Smaller title"
						className={STEP_BUTTON_CLASS}
						data-testid="zone-title-size-down"
					>
						<Minus className="w-3.5 h-3.5" aria-hidden="true" />
					</button>
					<button
						type="button"
						onClick={() => applySize(shownSize + 1)}
						disabled={shownSize >= limits.max}
						aria-label="Larger title"
						className={STEP_BUTTON_CLASS}
						data-testid="zone-title-size-up"
					>
						<Plus className="w-3.5 h-3.5" aria-hidden="true" />
					</button>
				</div>
				<input
					type="range"
					min={limits.min}
					max={limits.max}
					step={1}
					value={shownSize}
					onChange={(e) => applySize(Number(e.target.value))}
					aria-label="Title size"
					className="mt-3 w-full h-1 bg-gray-200 rounded-full appearance-none cursor-pointer accent-pop-600"
					data-testid="zone-title-size-slider"
				/>
				<div className="mt-2 flex items-center justify-between gap-2">
					<p className="text-xs text-muted-foreground" data-testid="zone-title-size-mode">
						{chosenSize === undefined
							? "Auto: fitted to the area"
							: `Set size, ${limits.min} to ${limits.max} px`}
					</p>
					<button
						type="button"
						onClick={() => applySize(null)}
						disabled={chosenSize === undefined}
						className="text-xs font-medium text-pop-700 hover:underline cursor-pointer disabled:text-gray-300 disabled:no-underline disabled:cursor-not-allowed"
						data-testid="zone-title-size-auto"
					>
						Reset to auto
					</button>
				</div>
			</div>
		</div>
	);
}
