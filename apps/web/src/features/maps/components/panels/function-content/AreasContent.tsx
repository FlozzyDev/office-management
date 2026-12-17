import type { SpaceTypeCategory } from "@/lib/api";
import { useAdminCanvasStore } from "../../../store/admin-canvas-store";
import { useEditorUIStore } from "../../../store/editor-ui-store";
import { FeatureHelpIcon } from "../../help";
import type { FunctionContentProps } from "../FunctionPanel";

/** Maps L2 subtab ID → space type category (stable identity, never the display name) */
const L2_TO_CATEGORY: Record<string, SpaceTypeCategory> = {
	"meeting-rooms": "room",
	offices: "office",
	"area-of-interest": "aoi",
};

export function AreasContent({ spaceTypes }: FunctionContentProps) {
	const activeL2 = useEditorUIStore((s) => s.activeL2);
	const activeTool = useAdminCanvasStore((s) => s.activeTool);
	const pendingSpaceArea = useAdminCanvasStore((s) => s.pendingSpaceArea);

	const category = L2_TO_CATEGORY[activeL2] ?? "room";
	const spaceType = spaceTypes.find((st) => st.category === category);

	const isFillActive = activeTool === "fill" && pendingSpaceArea?.category === category;
	const isDrawActive = activeTool === "pen" && pendingSpaceArea?.category === category;

	const handleFill = () => {
		if (!spaceType) return;
		const store = useAdminCanvasStore.getState();
		store.setActiveTool("fill");
		store.setPendingSpaceArea(spaceType._id, category);
	};

	const handleDraw = () => {
		if (!spaceType) return;
		const store = useAdminCanvasStore.getState();
		store.setActiveTool("pen");
		store.setPendingSpaceArea(spaceType._id, category);
	};

	if (!spaceType) {
		// Should never happen — the five space types are seeded
		// constants. Defensive fallback for a partially seeded database.
		return (
			<div className="p-4">
				<p className="text-xs text-gray-400 text-center py-4">
					This space type is missing. Try reseeding the database.
				</p>
			</div>
		);
	}

	return (
		<div className="p-4 space-y-4">
			<h3 className="text-sm font-semibold text-gray-900">{spaceType.name}s</h3>
			<p className="text-xs text-gray-500 leading-relaxed">
				Create {spaceType.name.toLowerCase()} areas using either tool. A space will be automatically
				created and linked to the area.
			</p>
			<div className="border-t border-gray-100" />

			<div className="space-y-2">
				<div className="flex items-center justify-between gap-2">
					<span className="text-xs font-medium text-gray-700">Fill Tool</span>
					<FeatureHelpIcon helpId="areas-fill-tool" label="About Fill Tool" />
				</div>
				<button
					type="button"
					onClick={handleFill}
					className={`w-full px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${
						isFillActive ? "bg-pop-500 text-white" : "bg-pop-50 text-pop-700 hover:bg-pop-100"
					}`}
				>
					{isFillActive ? "Fill Tool Active" : "Fill Tool"}
				</button>
				<p className="text-xs text-gray-400 pl-1">Click inside an enclosed area bounded by walls</p>

				<div className="flex items-center justify-between gap-2 pt-1">
					<span className="text-xs font-medium text-gray-700">Draw Tool</span>
					<FeatureHelpIcon helpId="areas-draw-tool" label="About Draw Tool" />
				</div>
				<button
					type="button"
					onClick={handleDraw}
					className={`w-full px-4 py-2.5 rounded-xl text-sm font-medium transition-all ${
						isDrawActive ? "bg-pop-500 text-white" : "bg-pop-50 text-pop-700 hover:bg-pop-100"
					}`}
				>
					{isDrawActive ? "Draw Tool Active" : "Draw Tool"}
				</button>
				<p className="text-xs text-gray-400 pl-1">Place vertices to draw a custom boundary</p>
			</div>
		</div>
	);
}
