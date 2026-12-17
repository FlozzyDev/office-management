/**
 * Shared delete-affordance icon for canvas hover-to-delete UX.
 * Drawn at origin; callers position the parent Graphics where the icon
 * should appear (e.g. door/window center).
 */

import type * as PIXI from "pixi.js";

export function drawDeleteIcon(g: PIXI.Graphics, size: number): void {
	const half = size / 2;
	g.circle(0, 0, half + 2);
	g.fill({ color: 0xdc2626, alpha: 0.85 });

	const arm = half * 0.55;
	g.moveTo(-arm, -arm);
	g.lineTo(arm, arm);
	g.moveTo(arm, -arm);
	g.lineTo(-arm, arm);
	g.stroke({ color: 0xffffff, width: 2 });
}
