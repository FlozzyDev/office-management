import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
	AppWindow,
	DoorOpen,
	MousePointerClick,
	PaintBucket,
	Pen,
	PencilRuler,
	Type,
	X,
} from "lucide-react";
import type { ReactNode } from "react";
import { useAdminCanvasStore } from "../../store/admin-canvas-store";
import { useEditorUIStore } from "../../store/editor-ui-store";
import { useFoundationEditStore } from "../../store/foundation-edit-store";
import { useSectionEditStore } from "../../store/section-edit-store";

/**
 * Floating "what's in your hand" pill — edit mode only, top-center under
 * MapOptionsBar. Names the armed tool (the wall pens especially, whose mode
 * is bound to the Exterior/Interior L2 tab and is otherwise invisible), shows
 * a hint while a draw is in progress, and offers an X that puts the tool
 * down: cancels any in-progress chain/placement AND reverts to Select.
 *
 * Wall pen colors mirror the per-mode cursors in useToolCursor: dark walnut +
 * thick bar for exterior, sage + thin bar for interior.
 */

const EXTERIOR_WALL_COLOR = "#7A5C3E";
const INTERIOR_WALL_COLOR = "#5C9069";

interface PillState {
	label: string;
	icon: ReactNode;
	/** Progress hint shown only while a draw/placement is in flight. */
	hint: string | null;
}

/** Pen icon with a wall-thickness bar underneath — echoes the wall cursors. */
function WallPenGlyph({ mode }: { mode: "exterior" | "interior" }) {
	const color = mode === "exterior" ? EXTERIOR_WALL_COLOR : INTERIOR_WALL_COLOR;
	return (
		<span className="flex flex-col items-center gap-[3px]">
			<Pen className="w-3.5 h-3.5" style={{ color }} />
			<span
				className="w-4 rounded-full"
				style={{ backgroundColor: color, height: mode === "exterior" ? 4 : 1.5 }}
			/>
		</span>
	);
}

const PLACING_LABELS = {
	space: "Placing a Space",
	icon: "Placing an Icon",
	object: "Placing an Object",
} as const;

export function ActiveToolPill({ bannerVisible }: { bannerVisible?: boolean }) {
	const isEditMode = useEditorUIStore((s) => s.isEditMode);
	const activeL1 = useEditorUIStore((s) => s.activeL1);
	const activeL2 = useEditorUIStore((s) => s.activeL2);
	const activeTool = useAdminCanvasStore((s) => s.activeTool);
	const wallDrawingMode = useAdminCanvasStore((s) => s.wallDrawingMode);
	const pendingTemplateType = useAdminCanvasStore((s) => s.pendingTemplate?.type ?? null);
	const isFoundationEditMode = useFoundationEditStore((s) => s.isFoundationEditMode);
	const hasWallChain = useFoundationEditStore((s) => s.vertexSelection.activeId !== null);
	const isDrawingSection = useSectionEditStore((s) => s.isDrawingSection);

	if (!isEditMode) return null;

	const state = ((): PillState | null => {
		if (pendingTemplateType) {
			return {
				label: PLACING_LABELS[pendingTemplateType],
				icon: <MousePointerClick className="w-4 h-4 text-pop-600" />,
				hint: "Click the map to drop one · Esc cancels",
			};
		}
		switch (activeTool) {
			case "pen": {
				if (isFoundationEditMode) {
					const exterior = wallDrawingMode === "exterior";
					return {
						label: exterior ? "Exterior Wall Pen" : "Interior Wall Pen",
						icon: <WallPenGlyph mode={wallDrawingMode} />,
						hint: hasWallChain
							? exterior
								? "Click your starting point to close the shape · Esc stops"
								: "Click to keep building the wall · Esc stops"
							: null,
					};
				}
				const isFiller = activeL1 === "walls" && activeL2 === "filler";
				return {
					label: isFiller ? "Filler Pen" : "Area Pen",
					icon: <Pen className="w-4 h-4 text-pop-600" />,
					hint: isDrawingSection ? "Click your starting point to close · Esc cancels" : null,
				};
			}
			case "fill":
				return {
					label: "Area Fill Tool",
					icon: <PaintBucket className="w-4 h-4 text-pop-600" />,
					hint: null,
				};
			case "door":
				// Static hint: clicking empty canvas does nothing (silently),
				// which is a known stall — say where clicks work.
				return {
					label: "Door Tool",
					icon: <DoorOpen className="w-4 h-4 text-pop-600" />,
					hint: "Click on a wall to place a door",
				};
			case "window":
				return {
					label: "Window Tool",
					icon: <AppWindow className="w-4 h-4 text-pop-600" />,
					hint: "Click on a wall to place a window",
				};
			case "shape": {
				const stairs = activeL2 === "stairs";
				return {
					label: stairs ? "Stairs Tool" : "Counter Tool",
					icon: <PencilRuler className="w-4 h-4 text-pop-600" />,
					hint: stairs ? "Click to place stairs" : "Drag to draw a rectangle",
				};
			}
			case "label":
				return {
					label: "Label Tool",
					icon: <Type className="w-4 h-4 text-pop-600" />,
					hint: null,
				};
			default:
				return null;
		}
	})();

	if (!state) return null;

	const putToolDown = () => {
		const foundation = useFoundationEditStore.getState();
		if (
			foundation.vertexSelection.activeId !== null ||
			foundation.vertexSelection.selectedIds.size > 0
		) {
			foundation.clearVertexSelection();
		}
		const sections = useSectionEditStore.getState();
		if (sections.isDrawingSection) {
			sections.cancelDrawingSection();
		}
		// Also clears pendingTemplate (setActiveTool resets it).
		useAdminCanvasStore.getState().setActiveTool("select");
	};

	return (
		<div
			data-testid="active-tool-pill"
			className={cn(
				"max-sm:hidden absolute left-1/2 -translate-x-1/2 z-20 flex items-center gap-2.5 pl-3.5 pr-1.5 py-1.5",
				"bg-white/90 backdrop-blur-md border border-gray-100 rounded-full shadow-lg shadow-black/5",
				"transition-[top] duration-200 ease-out",
				bannerVisible ? "top-[216px]" : "top-[132px]",
			)}
		>
			{state.icon}
			<span className="text-sm font-medium text-gray-700 whitespace-nowrap">{state.label}</span>
			{state.hint && (
				<>
					<span className="w-px h-4 bg-gray-200" />
					<span className="text-xs text-gray-500 whitespace-nowrap">{state.hint}</span>
				</>
			)}
			<Tooltip>
				<TooltipTrigger asChild>
					<button
						type="button"
						aria-label="Put the tool down"
						onClick={putToolDown}
						className="group grid place-items-center w-7 h-7 rounded-full border border-gray-200 bg-white text-gray-400 hover:text-red-600 hover:border-red-200 hover:bg-red-50 hover:scale-110 active:scale-90 transition-all duration-150"
					>
						<X className="w-4 h-4 transition-transform duration-200 group-hover:rotate-90" />
					</button>
				</TooltipTrigger>
				<TooltipContent>Put the tool down</TooltipContent>
			</Tooltip>
		</div>
	);
}
