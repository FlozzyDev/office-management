/**
 * Admin mode floating panels for the drawn elements: a counter, cabinet or
 * panel (RectEditPanel) and a stair (StairEditPanel). Every field writes the
 * map draft through the drawn-edit store.
 */

import { Button, DetailPanel, DetailSection, TabButtons } from "@/components";
import type { TraceStair } from "@/lib/api/places";
import {
	type Range,
	type RectKind,
	type StairKind,
	type StairUp,
	isRoundStair,
} from "@app/map-core";
import { Copy, Trash2 } from "lucide-react";
import { useDraftMetrics } from "../../hooks/useDraftMetrics";
import { useDrawnEditStore } from "../../store/drawn-edit-store";
import { useMapDraftStore } from "../../store/map-draft-store";
import { PixelField } from "./PixelField";

const RECT_KIND_OPTIONS: Array<{ value: RectKind; label: string }> = [
	{ value: "counter", label: "Counter" },
	{ value: "cabinet", label: "Cabinet" },
	{ value: "panel", label: "Panel" },
];

const STAIR_KIND_OPTIONS: Array<{ value: StairKind; label: string }> = [
	{ value: "switchback", label: "Switchback" },
	{ value: "straight", label: "Straight" },
	{ value: "curved", label: "Curved" },
	{ value: "spiral", label: "Spiral" },
];

const SIDE_OPTIONS: Array<{ value: StairUp; label: string }> = [
	{ value: "n", label: "Up" },
	{ value: "e", label: "Right" },
	{ value: "s", label: "Down" },
	{ value: "w", label: "Left" },
];

const TURN_OPTIONS: Array<{ value: StairUp; label: string }> = [
	{ value: "cw", label: "Clockwise" },
	{ value: "ccw", label: "Anticlockwise" },
];

const POSITION_RANGE: Range = { min: -100000, max: 100000 };
const ROTATION_RANGE: Range = { min: 0, max: 359 };
const ANGLE_RANGE: Range = { min: -720, max: 720 };

interface DrawnPanelProps {
	id: string;
	onClose: () => void;
}

function DeleteButton({ onClick }: { onClick: () => void }) {
	return (
		<Button variant="danger" className="w-full" onClick={onClick}>
			<Trash2 className="w-4 h-4 mr-2" />
			Delete
		</Button>
	);
}

export function RectEditPanel({ id, onClose }: DrawnPanelProps) {
	const rect = useMapDraftStore((s) => s.doc.rects.find((r) => r.id === id));
	const metrics = useDraftMetrics();
	const store = useDrawnEditStore.getState();
	if (!rect) return null;
	const kindName = RECT_KIND_OPTIONS.find((o) => o.value === rect.kind)?.label ?? "Counter";

	return (
		<DetailPanel title={kindName} onClose={onClose} closeStyle="back" width="w-full">
			<DetailSection title="Details">
				<div className="space-y-3">
					<TabButtons
						options={RECT_KIND_OPTIONS}
						activeTab={rect.kind}
						onChange={(kind) => store.updateRect(id, { kind })}
					/>
					<div className="flex gap-2">
						<PixelField
							label="Width"
							value={rect.width}
							range={metrics.rectLimits}
							onCommit={(width) => store.updateRect(id, { width })}
							testId="rect-width-input"
						/>
						<PixelField
							label="Height"
							value={rect.height}
							range={metrics.rectLimits}
							onCommit={(height) => store.updateRect(id, { height })}
							testId="rect-height-input"
						/>
					</div>
					<PixelField
						label="Rotation"
						unit="°"
						value={rect.rotation ?? 0}
						range={ROTATION_RANGE}
						onCommit={(rotation) => store.updateRect(id, { rotation })}
						testId="rect-rotation-input"
					/>
					<p className="text-xs text-muted-foreground">
						Sides from {metrics.rectLimits.min} to {metrics.rectLimits.max} px. Drag the handles to
						resize, the top handle to rotate (Shift for a free angle), R turns it 90°.
					</p>
				</div>
			</DetailSection>
			<DetailSection title="Actions">
				<div className="space-y-2">
					<Button variant="secondary" className="w-full" onClick={() => store.duplicateRect(id)}>
						<Copy className="w-4 h-4 mr-2" />
						Duplicate
					</Button>
					<DeleteButton onClick={() => store.remove("rect", id)} />
				</div>
			</DetailSection>
		</DetailPanel>
	);
}

export function StairEditPanel({ id, onClose }: DrawnPanelProps) {
	const stair = useMapDraftStore((s) => s.doc.stairs.find((st) => st.stair_id === id));
	const metrics = useDraftMetrics();
	const store = useDrawnEditStore.getState();
	if (!stair) return null;
	const round = isRoundStair(stair);
	const limits = metrics.stairLimits;
	const set = (updates: Partial<TraceStair>) => store.updateStair({ ...stair, ...updates });

	return (
		<DetailPanel title="Stairs" onClose={onClose} closeStyle="back" width="w-full">
			<DetailSection title="Details">
				<div className="space-y-3">
					<TabButtons
						size="sm"
						options={STAIR_KIND_OPTIONS}
						activeTab={stair.kind}
						onChange={(kind) => store.setStairKindOf(id, kind)}
					/>
					<div>
						<span className="block text-xs font-medium text-muted-foreground mb-1">
							Up direction
						</span>
						<TabButtons
							options={round ? TURN_OPTIONS : SIDE_OPTIONS}
							activeTab={stair.up}
							onChange={(up) => {
								// Turning a run on its side turns its box with it.
								const turned = !round && "ns".includes(up) !== "ns".includes(stair.up);
								set(turned ? { up, width: stair.height, height: stair.width } : { up });
							}}
						/>
					</div>
					{stair.kind === "switchback" && (
						<div>
							<span className="block text-xs font-medium text-muted-foreground mb-1">
								Starts on
							</span>
							<TabButtons
								options={[
									{ value: "left", label: "Left flight" },
									{ value: "right", label: "Right flight" },
								]}
								activeTab={stair.start ?? "right"}
								onChange={(start) => set({ start })}
							/>
						</div>
					)}
					{round ? (
						<>
							<div className="flex gap-2">
								<PixelField
									label="Centre X"
									value={stair.centre?.[0] ?? 0}
									range={POSITION_RANGE}
									onCommit={(x) => set({ centre: [x, stair.centre?.[1] ?? 0] })}
								/>
								<PixelField
									label="Centre Y"
									value={stair.centre?.[1] ?? 0}
									range={POSITION_RANGE}
									onCommit={(y) => set({ centre: [stair.centre?.[0] ?? 0, y] })}
								/>
							</div>
							<div className="flex gap-2">
								<PixelField
									label="Inner radius"
									value={stair.r?.[0] ?? 0}
									range={limits.radius}
									onCommit={(inner) => set({ r: [inner, stair.r?.[1] ?? inner] })}
									testId="stair-inner-input"
								/>
								<PixelField
									label="Outer radius"
									value={stair.r?.[1] ?? 0}
									range={limits.radius}
									onCommit={(outer) => set({ r: [stair.r?.[0] ?? 0, outer] })}
									testId="stair-outer-input"
								/>
							</div>
							<div className="flex gap-2">
								<PixelField
									label="From angle"
									unit="°"
									value={stair.angles?.[0] ?? 0}
									range={ANGLE_RANGE}
									onCommit={(from) => set({ angles: [from, stair.angles?.[1] ?? from] })}
								/>
								<PixelField
									label="To angle"
									unit="°"
									value={stair.angles?.[1] ?? 0}
									range={ANGLE_RANGE}
									onCommit={(to) => set({ angles: [stair.angles?.[0] ?? 0, to] })}
								/>
							</div>
							<p className="text-xs text-muted-foreground">
								Radius {limits.radius.min} to {limits.radius.max} px, sweep {limits.sweep.min}° to{" "}
								{limits.sweep.max}°. 0° points right, 90° down.
							</p>
						</>
					) : (
						<>
							<div className="flex gap-2">
								<PixelField
									label="Width"
									value={stair.width ?? 0}
									range={limits.side}
									onCommit={(width) => set({ width })}
									testId="stair-width-input"
								/>
								<PixelField
									label="Height"
									value={stair.height ?? 0}
									range={limits.side}
									onCommit={(height) => set({ height })}
									testId="stair-height-input"
								/>
							</div>
							<p className="text-xs text-muted-foreground">
								Sides from {limits.side.min} to {limits.side.max} px.
							</p>
						</>
					)}
				</div>
			</DetailSection>
			<DetailSection title="Actions">
				<DeleteButton onClick={() => store.remove("stair", id)} />
			</DetailSection>
		</DetailPanel>
	);
}
