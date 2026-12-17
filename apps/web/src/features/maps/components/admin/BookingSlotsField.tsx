/**
 * Single / Multi switch of a bookable resource. Multi lets several people
 * book it for the same time; the slots field says how many.
 */

import { Button } from "@/components";
import type { Space } from "@/lib/api";
import type { MapMetrics } from "@app/map-core";
import { updateSpace } from "../../lib/map-draft";
import { editDraft } from "../../store/map-draft-store";
import { PixelField } from "./PixelField";

interface BookingSlotsFieldProps {
	space: Pick<Space, "_id" | "slots">;
	metrics: MapMetrics;
}

export function BookingSlotsField({ space, metrics }: BookingSlotsFieldProps) {
	const slots = space.slots ?? 1;
	const isMulti = slots > 1;
	const setSlots = (next: number) => {
		if (next === slots) return;
		editDraft((draft) => updateSpace(draft, space._id, { slots: next }));
	};

	return (
		<div className="space-y-3">
			<div className="flex gap-2">
				<Button
					variant={isMulti ? "secondary" : "pop"}
					className="flex-1"
					aria-pressed={!isMulti}
					onClick={() => setSlots(1)}
					data-testid="slots-single"
				>
					Single
				</Button>
				<Button
					variant={isMulti ? "pop" : "secondary"}
					className="flex-1"
					aria-pressed={isMulti}
					onClick={() => setSlots(Math.max(slots, metrics.slotLimits.min))}
					data-testid="slots-multi"
				>
					Multi
				</Button>
			</div>
			{isMulti && (
				<PixelField
					label="Slots"
					unit="bookings at the same time"
					value={slots}
					range={metrics.slotLimits}
					onCommit={setSlots}
					testId="slots-count"
				/>
			)}
		</div>
	);
}
