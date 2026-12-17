/**
 * DoorEditPanel — admin mode floating panel for one selected door or opening:
 * door or opening, its length (three presets and a pixel field), single or
 * double, delete. Door color is one value for the whole floor (Walls → Doors).
 */

import { Button, Checkbox, DetailPanel, DetailSection, TabButtons } from "@/components";
import { doorLengthPreset, resolveDoorLength } from "@app/map-core";
import { Trash2 } from "lucide-react";
import { useDraftMetrics } from "../../hooks/useDraftMetrics";
import { useDoorEditStore } from "../../store/door-edit-store";
import { useMapDraftStore } from "../../store/map-draft-store";
import { useSelectionStore } from "../../store/selection-store";
import { PixelField } from "./PixelField";

interface DoorEditPanelProps {
	doorId: string;
	onClose: () => void;
}

export function DoorEditPanel({ doorId, onClose }: DoorEditPanelProps) {
	const door = useMapDraftStore((s) => s.doc.doors.get(doorId));
	const metrics = useDraftMetrics();
	const { updateDoor, removeDoor } = useDoorEditStore.getState();
	if (!door) return null;

	const isOpening = door.kind === "opening";
	const length = resolveDoorLength(metrics, door);

	return (
		<DetailPanel
			title={isOpening ? "Opening" : "Door"}
			onClose={onClose}
			closeStyle="back"
			width="w-full"
		>
			<DetailSection title="Details">
				<div className="space-y-3">
					<TabButtons
						options={[
							{ value: "door", label: "Door" },
							{ value: "opening", label: "Opening" },
						]}
						activeTab={isOpening ? "opening" : "door"}
						onChange={(kind) => updateDoor(doorId, { kind })}
					/>
					<TabButtons
						options={[
							{ value: "small", label: "Small" },
							{ value: "medium", label: "Medium" },
							{ value: "large", label: "Large" },
						]}
						activeTab={doorLengthPreset(metrics, length) ?? "custom"}
						onChange={(preset) => {
							if (preset !== "custom") updateDoor(doorId, { length: metrics.doorLength[preset] });
						}}
					/>
					<PixelField
						label="Length"
						value={length}
						range={metrics.doorLengthLimits}
						onCommit={(value) => updateDoor(doorId, { length: value })}
						testId="door-length-input"
					/>
					{!isOpening && (
						<Checkbox
							checked={door.double ?? false}
							onChange={(double) => updateDoor(doorId, { double })}
							label="Double door"
							description="Two leaves that share the length."
						/>
					)}
					<p className="text-xs text-muted-foreground">
						Use the arrow keys to slide it along its wall.
					</p>
				</div>
			</DetailSection>

			<DetailSection title="Actions">
				<Button
					variant="danger"
					className="w-full"
					onClick={() => {
						removeDoor(doorId);
						useSelectionStore.getState().clearSelection();
					}}
				>
					<Trash2 className="w-4 h-4 mr-2" />
					Delete
				</Button>
			</DetailSection>
		</DetailPanel>
	);
}
