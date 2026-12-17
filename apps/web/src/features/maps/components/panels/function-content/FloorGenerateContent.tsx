import { useToast } from "@/components/feedback/Toast";
import { useFoundationEditStore } from "../../../store/foundation-edit-store";
import { FeatureHelpIcon } from "../../help";
import type { FunctionContentProps } from "../FunctionPanel";
import { useMapDraftStore } from "../../../store/map-draft-store";

/**
 * Floor → Generate sub-tab.
 *
 * Lets the user explicitly fill the area enclosed by the traced exterior
 * walls to create the floor polygon. Generation is no longer automatic on
 * save — the user must click Generate / Re-generate here for the floor to
 * update.
 *
 * Once a floor exists, a secondary "Hide Floor" / "Show Floor" button
 * appears below Generate. It shares the persistent floor-visibility state
 * with the eye icon on the Floor L1 tab — local-first, persists to
 * `trace.floor_visible` on edit-mode exit. The Floor L1 tab shows an
 * EyeOff badge while the floor is hidden so the user always knows the
 * layer is muted.
 */
export function FloorGenerateContent({
	floorVisible = true,
	onToggleFloorVisibility,
}: FunctionContentProps) {
	const { showToast } = useToast();

	const workingFloorPolygon = useMapDraftStore((s) => s.doc.floorPolygon);
	const hasFloor = workingFloorPolygon !== null && workingFloorPolygon.length > 0;

	const handleGenerate = () => {
		const result = useFoundationEditStore.getState().generateFloorPolygon();
		if (!result.success) {
			showToast(
				result.reason ?? "Close the shape of your exterior walls before generating the floor.",
				"error",
			);
		}
	};

	return (
		<div className="p-4 space-y-4">
			<div className="flex items-center gap-1.5">
				<h3 className="text-sm font-semibold text-gray-900">Generate Floor</h3>
				<FeatureHelpIcon helpId="generate-floor" label="About Generate Floor" />
			</div>
			<p className="text-xs text-gray-500 leading-relaxed">
				Click Generate to fill the area enclosed by your traced exterior walls and create the floor.
			</p>
			{hasFloor && (
				<p className="text-xs text-gray-500 leading-relaxed">
					If you change your exterior walls, click Re-generate to update the floor to match.
				</p>
			)}
			<div className="border-t border-gray-100" />

			<button
				type="button"
				onClick={handleGenerate}
				className="w-full px-4 py-3 rounded-xl bg-pop-500 hover:bg-pop-600 text-white text-sm font-medium transition-colors"
			>
				{hasFloor ? "Re-generate" : "Generate"}
			</button>

			{hasFloor && onToggleFloorVisibility && (
				<button
					type="button"
					onClick={onToggleFloorVisibility}
					className="w-full px-4 py-3 rounded-xl border border-gray-200 text-gray-700 hover:bg-gray-50 hover:border-gray-300 text-sm font-medium transition-colors"
				>
					{floorVisible ? "Hide Floor" : "Show Floor"}
				</button>
			)}
		</div>
	);
}
