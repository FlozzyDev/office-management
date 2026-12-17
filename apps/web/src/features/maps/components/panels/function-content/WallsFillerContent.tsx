import { DEFAULT_WALL_COLOR } from "@app/map-core";
import { FeatureHelpIcon } from "../../help";
import type { FunctionContentProps } from "../FunctionPanel";
import { useMapDraftStore } from "../../../store/map-draft-store";

/**
 * WALLS → Filler sub-tab.
 *
 * Filler is a decorative polygon drawn with the pen tool that renders in the
 * wall color and sits above the wall layer — used to patch gaps and blank
 * sections that aren't actual rooms. The tool itself is the same pen tool
 * used for areas; entering this tab arms it with sectionType="wall-filler".
 *
 * Color is always sourced from the foundation strokeColor so fillers track
 * any wall-color changes the user makes in Exterior / Interior — there is
 * no separate filler color.
 */
export function WallsFillerContent(_props: FunctionContentProps) {
	const strokeColor = useMapDraftStore((s) => s.doc.foundation?.strokeColor ?? DEFAULT_WALL_COLOR);

	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center gap-1.5">
				<h3 className="text-sm font-semibold text-gray-900">Wall Filler</h3>
				<FeatureHelpIcon helpId="wall-filler" label="About Wall Filler" />
			</div>
			<p className="text-xs text-gray-500 leading-relaxed">
				Draw blank wall sections to patch gaps in your floor plan. Click on the canvas to place
				vertices, click the first vertex (or press Enter) to close the shape. Filler renders in the
				wall color and sits on top of every other shape. It is not interactive in the live view.
			</p>
			<div className="border-t border-gray-100" />

			<div>
				<span className="block text-xs text-gray-500 mb-1.5">Fill Color</span>
				<div className="flex items-center gap-2">
					<div
						className="w-8 h-8 rounded-lg border border-gray-100"
						style={{ backgroundColor: strokeColor }}
						aria-hidden="true"
					/>
					<span className="flex-1 px-2 py-1 text-xs font-mono text-gray-700 border border-gray-100 rounded-lg bg-gray-50">
						{strokeColor}
					</span>
				</div>
				<p className="text-[11px] text-gray-400 mt-1.5 leading-snug">
					Always matches the wall color. Change it from Exterior or Interior.
				</p>
			</div>
		</div>
	);
}
