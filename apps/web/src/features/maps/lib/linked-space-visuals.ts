/**
 * The booking node of a bookable object. Its space stores no piece and no
 * position: the node is the Spot piece drawn at the object's seat point.
 */

import type { FloorObject, LayoutPosition, ObjectTemplate, Space } from "@/lib/api";
import { type SpaceVisualInstance, seatPointOnMap } from "@app/map-core";

export function linkedSpaceVisuals(
	objects: ReadonlyArray<FloorObject>,
	spaces: ReadonlyArray<Space>,
	positions: Record<string, LayoutPosition> | undefined,
	objectTemplates: ReadonlyMap<string, ObjectTemplate>,
	nodeTemplateId: string | undefined,
): SpaceVisualInstance[] {
	if (!nodeTemplateId || !positions) return [];
	const spaceById = new Map(spaces.map((space) => [space._id, space]));
	const visuals: SpaceVisualInstance[] = [];
	for (const object of objects) {
		const space = object.linked_space_id ? spaceById.get(object.linked_space_id) : undefined;
		const position = positions[object._id];
		const template = objectTemplates.get(object.template_id);
		if (!space || !position || !template) continue;
		const seat = seatPointOnMap(position, template);
		visuals.push({
			id: `space_visual_${space._id}`,
			spaceId: space._id,
			templateId: nodeTemplateId,
			x: seat.x,
			y: seat.y,
			rotation: 0,
			slots: space.slots,
			linkedObjectId: object._id,
		});
	}
	return visuals;
}
