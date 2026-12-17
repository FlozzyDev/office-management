import { DEFAULT_WALL_COLOR } from "@app/map-core";
import { useFoundationEditStore } from "../../../store/foundation-edit-store";
import { FeatureHelpIcon } from "../../help";
import type { FunctionContentProps } from "../FunctionPanel";
import { ColorField } from "./ColorField";
import { WallThicknessField } from "./WallThicknessField";
import { useMapDraftStore } from "../../../store/map-draft-store";

/**
 * WALLS → Exterior sub-tab.
 *
 * Holds the exterior wall thickness of the floor and the wall color picker
 * (color is shared across exterior + interior walls).
 */
export function WallsExteriorContent(_props: FunctionContentProps) {
	const strokeColor = useMapDraftStore((s) => s.doc.foundation?.strokeColor ?? DEFAULT_WALL_COLOR);

	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center gap-1.5">
				<h3 className="text-sm font-semibold text-gray-900">Exterior Walls</h3>
				<FeatureHelpIcon helpId="exterior-walls" label="About Exterior Walls" />
			</div>
			<p className="text-xs text-gray-500 leading-relaxed">
				Draw the building's outer boundary. Click to place vertices, close the shape to complete.
				Walls hold to 45° steps and line up with other corners; hold Shift for a free angle.
			</p>
			<div className="border-t border-gray-100" />

			<WallThicknessField type="exterior" />

			<ColorField
				label="Wall Color"
				value={strokeColor}
				defaultValue={DEFAULT_WALL_COLOR}
				onChange={(hex) => useFoundationEditStore.getState().setStrokeColor(hex)}
			/>
		</div>
	);
}
