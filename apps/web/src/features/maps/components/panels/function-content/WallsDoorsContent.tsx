import { TabButtons } from "@/components";
import { DEFAULT_DOOR_COLOR } from "@app/map-core";
import { useDoorEditStore } from "../../../store/door-edit-store";
import { FeatureHelpIcon } from "../../help";
import type { FunctionContentProps } from "../FunctionPanel";
import { ColorField } from "./ColorField";
import { useMapDraftStore } from "../../../store/map-draft-store";

/**
 * WALLS → Doors sub-tab. Door color is ONE value for the whole floor
 * (`trace.door_color`, owner decision 2026-10-02 — never per door); it
 * previews live through `doorEditing.doorColor` and persists on Save Map.
 */
export function WallsDoorsContent(_props: FunctionContentProps) {
	const doorColor = useMapDraftStore((s) => s.doc.doorColor);
	const placeKind = useDoorEditStore((s) => s.placeKind);

	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center gap-1.5">
				<h3 className="text-sm font-semibold text-gray-900">Place Doors</h3>
				<FeatureHelpIcon helpId="doors" label="About Doors" />
			</div>
			<p className="text-xs text-gray-500 leading-relaxed">
				Click on any wall to place a door, or an opening: a gap in the wall with no door in it.
				Select one to set its size.
			</p>
			<TabButtons
				options={[
					{ value: "door", label: "Door" },
					{ value: "opening", label: "Opening" },
				]}
				activeTab={placeKind}
				onChange={(kind) => useDoorEditStore.getState().setPlaceKind(kind)}
			/>
			<div className="border-t border-gray-100" />

			<ColorField
				label="Door Color"
				value={doorColor}
				defaultValue={DEFAULT_DOOR_COLOR}
				onChange={(hex) => useDoorEditStore.getState().setDoorColor(hex)}
			/>
		</div>
	);
}
