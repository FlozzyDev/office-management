/**
 * Shared multi-select Alt+drag clone helper.
 *
 * Caller pre-builds a ghost child PIXI container for each selected entity
 * and passes them as `entries` (the anchor — the entity the user pressed
 * Alt and dragged from — is `entries[0]` with offset 0,0). This helper:
 *
 * 1. Builds a parent PIXI container at the anchor's world point and
 *    reparents each ghost into it at its relative offset + rotation.
 * 2. Hands the parent to the centralized drag manager with `liftEffect`
 *    (drop position equals the last-rendered ghost position).
 * 3. On drop, computes each entity's final world position from the
 *    parent's final position plus its child's offset, calls
 *    `onDuplicateBatch` with the full list, and tears down the ghosts.
 */

import { Container } from "pixi.js";
import type * as PIXI from "pixi.js";
import type { DuplicateEntityData } from "../../../../types";
import { startDrag } from "../drag-manager";

export interface CloneEntry {
	/** The pre-built ghost container. Will be reparented under the group. */
	ghost: PIXI.Container;
	/** Source data persisted on drop. */
	sourceData: DuplicateEntityData;
	/** Local offset from the anchor (anchor itself: 0, 0). */
	offsetX: number;
	offsetY: number;
	/** Ghost rotation in radians. */
	rotation: number;
	/** Per-ghost size in pixels — each ghost shows its own outline at its
	 * own position during the drag. */
	footprintW: number;
	footprintH: number;
}

export interface StartMultiCloneParams {
	type: "space" | "icon" | "object";
	anchorId: string;
	anchorWorldX: number;
	anchorWorldY: number;
	/** Anchor's size in pixels — the box the alignment guides snap. Sibling
	 * ghosts move with the anchor. */
	footprintW: number;
	footprintH: number;
	/** Includes the anchor as the first entry with offsetX/Y = 0. */
	entries: CloneEntry[];
	/** Layer the group container should be added to (typically the same
	 * parent the anchor's container lives in). */
	parentLayer: PIXI.Container;
	mouseX: number;
	mouseY: number;
	onDuplicateBatch: (
		items: Array<{
			entityType: "space" | "icon" | "object";
			sourceData: DuplicateEntityData;
			dropPosition: { x: number; y: number };
		}>,
	) => Promise<void>;
}

export function startMultiClone(params: StartMultiCloneParams): void {
	const {
		type,
		anchorId,
		anchorWorldX,
		anchorWorldY,
		footprintW,
		footprintH,
		entries,
		parentLayer,
		mouseX,
		mouseY,
		onDuplicateBatch,
	} = params;

	// Group container at the anchor's world position; children sit at
	// relative offsets so the group drags + snaps as a single unit. The
	// `_isCloneGroup` flag tells `applyLiftToContainer` to lift each child
	// individually (so each ghost shows its own outline) rather than
	// scaling the parent.
	const group = new Container();
	group.position.set(anchorWorldX, anchorWorldY);
	(group as PIXI.Container & { _isCloneGroup?: boolean })._isCloneGroup = true;
	parentLayer.addChild(group);

	// Reparent each ghost under the group at its offset + rotation. Each
	// ghost stashes its own size so the lift effect can draw its outline.
	for (const entry of entries) {
		group.addChild(entry.ghost);
		entry.ghost.position.set(entry.offsetX, entry.offsetY);
		entry.ghost.rotation = entry.rotation;
		(
			entry.ghost as PIXI.Container & {
				_cloneFootprintW?: number;
				_cloneFootprintH?: number;
			}
		)._cloneFootprintW = entry.footprintW;
		(
			entry.ghost as PIXI.Container & {
				_cloneFootprintW?: number;
				_cloneFootprintH?: number;
			}
		)._cloneFootprintH = entry.footprintH;
	}

	startDrag({
		id: `duplicate_group_${anchorId}_${Date.now()}`,
		type,
		container: group,
		mouseX,
		mouseY,
		liftEffect: { footprintW, footprintH },
		onDragComplete: async (position) => {
			// Snapshot before tear-down — `entries` references stay valid.
			const items = entries.map((entry) => ({
				entityType: type,
				sourceData: entry.sourceData,
				dropPosition: {
					x: position.x + entry.offsetX,
					y: position.y + entry.offsetY,
				},
			}));

			group.parent?.removeChild(group);
			group.destroy({ children: true });

			await onDuplicateBatch(items);
		},
	});
}
