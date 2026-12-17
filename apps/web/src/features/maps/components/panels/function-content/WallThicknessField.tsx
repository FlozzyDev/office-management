import type { WallType } from "@app/map-core";
import { useDraftMetrics } from "../../../hooks/useDraftMetrics";
import { setWallThickness } from "../../../lib/draft-structure";
import { editDraft } from "../../../store/map-draft-store";
import { PixelField } from "../../admin/PixelField";

/** Thickness of every wall of one type on this floor. */
export function WallThicknessField({ type }: { type: WallType }) {
	const metrics = useDraftMetrics();
	const { min, max } = metrics.wallThicknessLimits;
	return (
		<div>
			<PixelField
				label="Wall thickness"
				value={metrics.wallThickness[type]}
				range={metrics.wallThicknessLimits}
				onCommit={(value) => editDraft((draft) => setWallThickness(draft, type, value))}
				testId={`wall-thickness-${type}`}
			/>
			<p className="mt-1 text-xs text-muted-foreground">
				{min} to {max} px, for every {type} wall on this floor.
			</p>
		</div>
	);
}
