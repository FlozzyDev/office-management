/**
 * Drag Lift Effect
 *
 * Visual feedback during drag: the item shrinks to 80% and a sage green
 * outline of the piece appears at 100% size showing where it will land.
 * The outline is drawn inside the scaled container at 1/DRAG_SCALE so it
 * appears full-size in world space.
 */

import * as PIXI from "pixi.js";
import { animateScale } from "./utils/entity-animations";

const DRAG_SCALE = 0.8;
const LIFT_TWEEN_MS = 120;
const FOOTPRINT_COLOR = 0x5c9069; // sage green

/** Containers with an active drag lift are flagged so hover/pop animations
 *  don't fight the lift for control of container.scale. */
type LiftableContainer = PIXI.Container & { _dragLift?: boolean };

/**
 * Apply the drag lift visual effect to a container.
 *
 * @param container  The PIXI container being dragged
 * @param footprintW Piece width in pixels (at 100% world size)
 * @param footprintH Piece height in pixels (at 100% world size)
 * @param offsetX    Horizontal offset of footprint center from container center (default 0)
 * @param offsetY    Vertical offset of footprint center from container center (default 0)
 */
export function applyDragLiftEffect(
	container: PIXI.Container,
	footprintW: number,
	footprintH: number,
	offsetX = 0,
	offsetY = 0,
): void {
	(container as LiftableContainer)._dragLift = true;
	animateScale(container, DRAG_SCALE, LIFT_TWEEN_MS);

	const inv = 1 / DRAG_SCALE;
	const fp = new PIXI.Graphics();

	fp.rect(
		(-footprintW / 2 + offsetX) * inv,
		(-footprintH / 2 + offsetY) * inv,
		footprintW * inv,
		footprintH * inv,
	);
	fp.fill({ color: FOOTPRINT_COLOR, alpha: 0.08 });
	fp.stroke({ color: FOOTPRINT_COLOR, width: 1.5 / DRAG_SCALE, alpha: 0.6 });

	fp.label = "dragFootprint";
	fp.eventMode = "none";

	container.addChildAt(fp, 0);
}

/**
 * Remove the drag lift visual effect from a container.
 * Restores scale to 1.0 and removes the footprint graphic.
 */
export function removeDragLiftEffect(container: PIXI.Container): void {
	(container as LiftableContainer)._dragLift = false;
	animateScale(container, 1, LIFT_TWEEN_MS);

	const fp = container.children.find((c) => c.label === "dragFootprint");
	if (fp) {
		container.removeChild(fp);
		fp.destroy();
	}
}
