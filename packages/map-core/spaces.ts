/**
 * Space → visual-instance parsing.
 *
 * A space is drawn when it names a library piece (`template_id`) and the
 * floor layout holds a position for it. The layout position is the only
 * place a space's position is stored.
 */

import type { LayoutPositionData, SpaceVisualInstance, SpaceWithPositionLike } from "./types";

export function parseSpacesWithPosition(
	spaces: ReadonlyArray<SpaceWithPositionLike>,
	layoutPositions?: Record<string, LayoutPositionData>,
): SpaceVisualInstance[] {
	const result: SpaceVisualInstance[] = [];
	for (const s of spaces) {
		const layoutPos = layoutPositions?.[s._id];
		if (!layoutPos || !s.template_id) continue;
		result.push({
			id: `space_visual_${s._id}`,
			spaceId: s._id,
			templateId: s.template_id,
			x: layoutPos.x,
			y: layoutPos.y,
			rotation: layoutPos.rotation ?? 0,
			width: layoutPos.width,
			height: layoutPos.height,
			flip: layoutPos.flip,
			slots: s.slots,
			label: s.label,
			labelLines: s.label_lines?.length ? s.label_lines : undefined,
			labelOffset: layoutPos.labelOffset,
			labelHasBackground: layoutPos.labelHasBackground,
			labelBackgroundColor: layoutPos.labelBackgroundColor,
		});
	}
	return result;
}
