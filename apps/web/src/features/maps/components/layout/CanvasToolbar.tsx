import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui";
import { cn } from "@/lib/utils";
import {
	AppWindow,
	DoorOpen,
	Hand,
	Magnet,
	MousePointer2,
	Pen,
	Redo2,
	PencilRuler,
	Type,
	Undo2,
} from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { redoDraft, undoDraft } from "../../lib/draft-history";
import { useAdminCanvasStore } from "../../store/admin-canvas-store";
import { useEditorUIStore } from "../../store/editor-ui-store";
import { selectCanRedo, selectCanUndo, useMapDraftStore } from "../../store/map-draft-store";

/**
 * Editor-mode toolbar with context-aware tool buttons.
 *
 * **Editor-mode only** — the parent (`MapPage`) gates the render with
 * `{isEditMode && <CanvasToolbar />}` so this component never mounts in
 * viewer mode. Viewer mode uses a dynamic pan/select system driven by
 * hover (Pan as default, click anything selectable to select it), so a
 * dedicated tool toolbar is unnecessary there.
 *
 * Shows different context-specific tools based on the active L1+L2 tab
 * combination (Pen for walls, Door for walls→doors).
 */
export function CanvasToolbar() {
	const activeL1 = useEditorUIStore((s) => s.activeL1);
	const activeL2 = useEditorUIStore((s) => s.activeL2);
	const activeTool = useAdminCanvasStore((s) => s.activeTool);
	const snapEnabled = useAdminCanvasStore((s) => s.snapEnabled);
	const canUndo = useMapDraftStore(selectCanUndo);
	const canRedo = useMapDraftStore(selectCanRedo);

	// One-shot gold "poof" on the newly active tool button, fired on EVERY
	// tool change regardless of source (toolbar click, hotkey, spacebar-pan)
	// — trains users that the toolbar mirrors what's in their hand.
	const [poofTick, setPoofTick] = useState(0);
	const prevToolRef = useRef(activeTool);
	useEffect(() => {
		if (prevToolRef.current === activeTool) return;
		prevToolRef.current = activeTool;
		setPoofTick((t) => t + 1);
	}, [activeTool]);

	// Determine which context-specific tools to show based on L1+L2
	const showPen = activeL1 === "walls" && (activeL2 === "exterior" || activeL2 === "interior");
	const showDoor = activeL1 === "walls" && activeL2 === "doors";
	const showWindow = activeL1 === "walls" && activeL2 === "windows";
	const showLabel = activeL1 === "design" && activeL2 === "labels";
	const showShape = activeL1 === "design" && (activeL2 === "counters" || activeL2 === "stairs");

	return (
		<div
			data-testid="canvas-toolbar"
			className={cn(
				"flex items-center gap-1 ml-3 my-1.5 px-2 py-1 bg-pop-500 border border-pop-600 rounded-2xl shadow-md shadow-pop-500/30",
			)}
		>
			{/* Select */}
			<ToolButton
				icon={<MousePointer2 className="w-4 h-4" />}
				title="Select (V)"
				active={activeTool === "select"}
				poofTick={poofTick}
				onClick={() => useAdminCanvasStore.getState().setActiveTool("select")}
			/>

			{/* Pan — click to toggle, or hold spacebar */}
			<ToolButton
				icon={<Hand className="w-4 h-4" />}
				title="Pan (toggle, or hold Space)"
				active={activeTool === "pan"}
				poofTick={poofTick}
				onClick={() =>
					useAdminCanvasStore.getState().setActiveTool(activeTool === "pan" ? "select" : "pan")
				}
			/>

			<div className="w-px h-5 bg-white/25 mx-1" />

			{/* Undo */}
			<ToolButton
				icon={<Undo2 className="w-4 h-4" />}
				title="Undo (Ctrl+Z)"
				active={false}
				disabled={!canUndo}
				onClick={undoDraft}
			/>
			{/* Redo */}
			<ToolButton
				icon={<Redo2 className="w-4 h-4" />}
				title="Redo (Ctrl+Shift+Z)"
				active={false}
				disabled={!canRedo}
				onClick={redoDraft}
			/>

			{/* Context-specific tools */}
			{showPen && (
				<ToolButton
					icon={<Pen className="w-4 h-4" />}
					title="Draw (P)"
					active={activeTool === "pen"}
					poofTick={poofTick}
					onClick={() => useAdminCanvasStore.getState().setActiveTool("pen")}
				/>
			)}
			{showDoor && (
				<ToolButton
					icon={<DoorOpen className="w-4 h-4" />}
					title="Door (D)"
					active={activeTool === "door"}
					poofTick={poofTick}
					onClick={() => useAdminCanvasStore.getState().setActiveTool("door")}
				/>
			)}
			{showWindow && (
				<ToolButton
					icon={<AppWindow className="w-4 h-4" />}
					title="Window (W)"
					active={activeTool === "window"}
					poofTick={poofTick}
					onClick={() => useAdminCanvasStore.getState().setActiveTool("window")}
				/>
			)}
			{showShape && (
				<ToolButton
					icon={<PencilRuler className="w-4 h-4" />}
					title={activeL2 === "stairs" ? "Place stairs" : "Draw counter"}
					active={activeTool === "shape"}
					poofTick={poofTick}
					onClick={() => useAdminCanvasStore.getState().setActiveTool("shape")}
				/>
			)}
			{showLabel && (
				<ToolButton
					icon={<Type className="w-4 h-4" />}
					title="Label (2)"
					active={activeTool === "label"}
					poofTick={poofTick}
					onClick={() =>
						useAdminCanvasStore
							.getState()
							.setActiveTool(activeTool === "label" ? "select" : "label")
					}
				/>
			)}

			<div className="w-px h-5 bg-white/25 mx-1" />
			<ToolButton
				icon={<Magnet className="w-4 h-4" />}
				title="Toggle Snap"
				active={snapEnabled}
				onClick={() => useAdminCanvasStore.getState().setSnapEnabled(!snapEnabled)}
			/>
		</div>
	);
}

function ToolButton({
	icon,
	title,
	active,
	disabled,
	onClick,
	poofTick,
}: {
	icon: React.ReactNode;
	title: string;
	active: boolean;
	disabled?: boolean;
	onClick?: () => void;
	/** Tool-change counter — when this button is ACTIVE and the counter has
	 * advanced, the button remounts with the one-shot gold poof animation.
	 * Pass only on tool buttons (not toggles like snap). */
	poofTick?: number;
}) {
	// Keying the button on the tick (active buttons only) remounts it when a
	// tool change lands here, restarting the CSS animation each time.
	const poofKey = active && poofTick ? poofTick : 0;
	return (
		<Tooltip>
			<TooltipTrigger asChild>
				<button
					key={poofKey}
					type="button"
					aria-label={title}
					onClick={onClick}
					disabled={disabled}
					className={cn(
						"p-2 rounded-xl transition-colors",
						active
							? "bg-white text-pop-700 shadow-sm"
							: "text-white/75 hover:text-white hover:bg-white/15",
						poofKey > 0 && "tool-poof",
						disabled && "opacity-40 cursor-not-allowed hover:bg-transparent hover:text-white/75",
					)}
				>
					{icon}
				</button>
			</TooltipTrigger>
			<TooltipContent>{title}</TooltipContent>
		</Tooltip>
	);
}
