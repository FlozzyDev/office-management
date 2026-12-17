import { FeatureHelpIcon } from "../../help";
import type { FunctionContentProps } from "../FunctionPanel";
import { WallThicknessField } from "./WallThicknessField";

/**
 * WALLS → Interior sub-tab.
 *
 * Holds the interior wall thickness of the floor. Wall color lives on the
 * Exterior tab and is shared across both wall types.
 */
export function WallsInteriorContent(_props: FunctionContentProps) {
	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center gap-1.5">
				<h3 className="text-sm font-semibold text-gray-900">Interior Walls</h3>
				<FeatureHelpIcon helpId="interior-walls" label="About Interior Walls" />
			</div>
			<p className="text-xs text-gray-500 leading-relaxed">
				Draw interior walls to divide rooms. Click to place vertices. Interior walls can be
				open-ended.
			</p>
			<div className="border-t border-gray-100" />
			<p className="text-xs text-gray-500 leading-relaxed">
				Use the Pen tool to draw. Walls hold to 45° steps and line up with other corners; hold Shift
				for a free angle. Click a wall segment and press Delete to remove it.
			</p>
			<div className="border-t border-gray-100" />
			<WallThicknessField type="interior" />
		</div>
	);
}
