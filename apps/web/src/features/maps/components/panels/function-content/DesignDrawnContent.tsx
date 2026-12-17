import { TabButtons } from "@/components";
import type { RectKind, StairKind } from "@app/map-core";
import { useDrawnEditStore } from "../../../store/drawn-edit-store";
import type { FunctionContentProps } from "../FunctionPanel";

const RECT_OPTIONS: Array<{ value: RectKind; label: string }> = [
	{ value: "counter", label: "Counter" },
	{ value: "cabinet", label: "Cabinet" },
	{ value: "panel", label: "Panel" },
];

const STAIR_OPTIONS: Array<{ value: StairKind; label: string }> = [
	{ value: "switchback", label: "Switchback" },
	{ value: "straight", label: "Straight" },
	{ value: "curved", label: "Curved" },
	{ value: "spiral", label: "Spiral" },
];

/** Design → Counters: what the shape tool draws next. */
export function DesignCountersContent(_props: FunctionContentProps) {
	const rectKind = useDrawnEditStore((s) => s.rectKind);
	return (
		<div className="p-4 space-y-4">
			<h3 className="text-sm font-semibold text-gray-900">Counters</h3>
			<p className="text-xs text-gray-500 leading-relaxed">
				With the Draw tool active, drag on the map to draw a counter, cabinet or panel. Pieces that
				touch join into one shape, so an L-shaped counter is two rectangles. Switch to Select to
				move, resize, rotate or duplicate (Alt+drag) one.
			</p>
			<TabButtons
				options={RECT_OPTIONS}
				activeTab={rectKind}
				onChange={(kind) => useDrawnEditStore.getState().setRectKind(kind)}
			/>
		</div>
	);
}

/** Design → Stairs: what the shape tool places next. */
export function DesignStairsContent(_props: FunctionContentProps) {
	const stairKind = useDrawnEditStore((s) => s.stairKind);
	return (
		<div className="p-4 space-y-4">
			<h3 className="text-sm font-semibold text-gray-900">Stairs</h3>
			<p className="text-xs text-gray-500 leading-relaxed">
				With the Draw tool active, click on the map to place a stair. Switch to Select to move it
				and drag its handles to resize.
			</p>
			<TabButtons
				size="sm"
				options={STAIR_OPTIONS}
				activeTab={stairKind}
				onChange={(kind) => useDrawnEditStore.getState().setStairKind(kind)}
			/>
		</div>
	);
}
