import { cn } from "@/lib/utils";
import { type L2Tab, L2_TABS, useEditorUIStore } from "../../store/editor-ui-store";
import { useMapDraftStore } from "../../store/map-draft-store";

export function L2Tabs() {
	const activeL1 = useEditorUIStore((s) => s.activeL1);
	const activeL2 = useEditorUIStore((s) => s.activeL2);
	const setActiveL2 = useEditorUIStore((s) => s.setActiveL2);
	// Texture is meaningless without a floor — disabled until one is
	// generated (reactive: enables the moment Generate fills the polygon).
	const hasFloor = useMapDraftStore((s) => (s.doc.floorPolygon?.length ?? 0) >= 3);

	const tabs = L2_TABS[activeL1];

	// A lone sub-tab is not a choice.
	if (tabs.length <= 1) return null;

	return (
		<div className="flex justify-center items-center w-full py-2">
			<div className="inline-flex bg-gray-200 p-1 gap-px rounded-xl">
				{tabs.map((tab) => {
					const isActive = tab.id === activeL2;
					const disabled = tab.id === "texture" && !hasFloor;
					return (
						<button
							key={tab.id}
							type="button"
							aria-disabled={disabled || undefined}
							onClick={() => {
								if (disabled) return;
								setActiveL2(tab.id as L2Tab);
							}}
							className={cn(
								"px-10 py-2.5 text-sm rounded-lg transition-colors duration-150",
								isActive
									? "bg-white text-foreground font-medium"
									: "text-gray-500 hover:text-gray-700 hover:bg-gray-100",
								disabled && "opacity-30 cursor-not-allowed pointer-events-none",
							)}
						>
							{tab.label}
						</button>
					);
				})}
			</div>
		</div>
	);
}
