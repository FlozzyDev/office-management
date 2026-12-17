import { cn } from "@/lib/utils";
import { Check } from "lucide-react";
import { useEditorUIStore } from "../../store/editor-ui-store";
import { CanvasToolbar } from "./CanvasToolbar";
import { L1Tabs } from "./L1Tabs";
import { L2Tabs } from "./L2Tabs";

interface EditDrawerProps {
	onExitEdit: () => void;
	hasFloorplan?: boolean;
	floorplanVisible?: boolean;
	onToggleFloorplanVisibility?: () => void;
	floorVisible?: boolean;
	onToggleFloorVisibility?: () => void;
}

export function EditDrawer({
	onExitEdit,
	hasFloorplan,
	floorplanVisible,
	onToggleFloorplanVisibility,
	floorVisible,
	onToggleFloorVisibility,
}: EditDrawerProps) {
	const isEditMode = useEditorUIStore((s) => s.isEditMode);

	return (
		<div
			data-fit-inset={isEditMode ? "bottom" : undefined}
			className={cn(
				"fixed bottom-0 left-0 right-0 z-30 bg-white border-t border-gray-100 transition-transform duration-300 ease-out",
				isEditMode ? "translate-x-0" : "-translate-x-full",
			)}
		>
			{/* L2 row (top) + close button. CanvasToolbar floats at the
			    left and the EDIT button at the right via flex
			    justify-between, while L2Tabs is absolutely centered to the
			    drawer's full width — so the sub-tabs stay at the viewport
			    centerline no matter how the side controls grow or shrink. */}
			<div className="relative flex items-center justify-between border-b border-gray-50">
				<CanvasToolbar />
				<div className="pointer-events-none absolute inset-x-0 flex justify-center">
					<div className="pointer-events-auto">
						<L2Tabs />
					</div>
				</div>
				{/* Exiting edit mode saves the map, so the button says what it
				    does. */}
				<button
					type="button"
					data-testid="edit-close-button"
					onClick={onExitEdit}
					className="flex items-center gap-1.5 bg-pop-500 hover:bg-pop-600 text-white px-5 py-2 rounded-full text-sm font-semibold shadow-md shadow-pop-500/20 mr-4 transition-colors"
				>
					<Check className="w-4 h-4" />
					Save Map
				</button>
			</div>

			{/* L1 row (bottom) */}
			<div className="pb-2">
				<L1Tabs
					hasFloorplan={hasFloorplan}
					floorplanVisible={floorplanVisible}
					onToggleFloorplanVisibility={onToggleFloorplanVisibility}
					floorVisible={floorVisible}
					onToggleFloorVisibility={onToggleFloorVisibility}
				/>
			</div>
		</div>
	);
}
