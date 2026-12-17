/**
 * Window Renderer (PixiJS)
 *
 * Renders windows as pale-blue glass rectangles along the wall they're
 * placed on. Each window has two stored endpoints; the renderer derives
 * direction, length, and orientation from those endpoints and draws a
 * rounded rectangle of length × (3/4 × wall thickness), centered on the
 * wall centerline.
 *
 * In window-edit mode windows are interactive: hovering with the window
 * tool active shows a red delete affordance (body tint + X icon).
 * Hovering with the select tool active shows a white hover ring. A
 * pointerdown fires `onWindowSelect` so the caller can route to select
 * (in select tool) or delete (in window tool).
 */

import { clearContainer } from "../utils/clear-container";
import {
	WINDOW_BORDER_COLOR as WINDOW_BORDER_HEX,
	WINDOW_COLOR as WINDOW_HEX,
	WINDOW_THICKNESS_RATIO,
	hexToNumber,
} from "@app/map-core";
import type { WindowInstance } from "@app/map-core";
import { useAdminCanvasStore } from "@/features/maps/store/admin-canvas-store";
import type { MapMetrics } from "@app/map-core";
import * as PIXI from "pixi.js";
import { drawDeleteIcon } from "../utils/delete-icon";

// ─── Tuning Knobs (values live in @app/map-core) ────────────────────────

/** Window perpendicular thickness as a fraction of wall thickness. */
export { WINDOW_THICKNESS_RATIO };
/** Pale-blue glass fill (warm-blue tone consistent with COZY1.0). */
export const WINDOW_COLOR = hexToNumber(WINDOW_HEX);
/** Slightly darker blue for the window's outline. */
export const WINDOW_BORDER_COLOR = hexToNumber(WINDOW_BORDER_HEX);
/** Selected ring color (sage green to match selection elsewhere). */
const SELECTED_RING_COLOR = 0x5c9069;
/** Corner radius for the rounded-rect — keeps the COZY1.0 soft-corner feel. */
const CORNER_RADIUS = 2;
/** Red used for the delete-affordance body tint. */
const DELETE_TINT_COLOR = 0xdc2626;
/** World-px radius of the resize handle dot drawn on each end of a selected window. */
const END_HANDLE_RADIUS = 4;

/**
 * Render windows on the map.
 *
 * @param container PIXI container to draw into.
 * @param windows Array of window instances.
 * @param selectedWindowId Optional id of the currently selected window.
 * @param isWindowEditMode Whether window edit mode is active (windows are
 *   only interactive in this mode).
 * @param onWindowHover Callback for hover state changes (windowId or null).
 * @param onWindowSelect Callback for window pointerdown.
 * @param isWindowToolActive Whether the window placement tool is active.
 *   When true, hovering an existing window shows the red delete affordance.
 */
export function renderWindows(
	container: PIXI.Container,
	windows: WindowInstance[],
	metrics: MapMetrics,
	selectedWindowId?: string | null,
	isWindowEditMode = false,
	onWindowHover?: (windowId: string | null) => void,
	onWindowSelect?: (windowId: string) => void,
	isWindowToolActive = false,
): void {
	clearContainer(container);

	if (windows.length === 0) return;

	const layerLocked = useAdminCanvasStore.getState().layerLocked.doors;

	for (const w of windows) {
		const dx = w.x2 - w.x1;
		const dy = w.y2 - w.y1;
		const len = Math.sqrt(dx * dx + dy * dy);
		if (len < 0.5) continue;
		const cx = (w.x1 + w.x2) / 2;
		const cy = (w.y1 + w.y2) / 2;
		const angle = Math.atan2(dy, dx);

		const wallThickness = metrics.wallThickness[w.wallType];
		const windowThickness = wallThickness * WINDOW_THICKNESS_RATIO;
		const halfLength = len / 2;
		const halfWidth = windowThickness / 2;

		const g = new PIXI.Graphics();
		g.label = `window_${w.id}`;

		g.roundRect(-halfLength, -halfWidth, len, windowThickness, CORNER_RADIUS);
		g.fill({ color: WINDOW_COLOR, alpha: 0.85 });
		g.stroke({ color: WINDOW_BORDER_COLOR, width: 1, alpha: 0.8 });

		g.moveTo(-halfLength + 4, 0);
		g.lineTo(halfLength - 4, 0);
		g.stroke({ color: WINDOW_BORDER_COLOR, width: 0.5, alpha: 0.45 });

		g.position.set(cx, cy);
		g.rotation = angle;

		// Selection ring
		if (selectedWindowId === w.id) {
			const ring = new PIXI.Graphics();
			ring.roundRect(
				-halfLength - 2,
				-halfWidth - 2,
				len + 4,
				windowThickness + 4,
				CORNER_RADIUS + 2,
			);
			ring.stroke({ color: SELECTED_RING_COLOR, width: 2, alpha: 0.9 });
			ring.position.set(cx, cy);
			ring.rotation = angle;
			container.addChild(ring);

			// End handles (select tool only): drag one to resize the window
			// along its wall. Inert here — `useWindowInteraction` hit-tests
			// the ends itself (`hitTestWindowEnd`) before the body.
			if (isWindowEditMode && !isWindowToolActive) {
				const handles = new PIXI.Graphics();
				handles.label = `window_handles_${w.id}`;
				for (const x of [-halfLength, halfLength]) {
					handles.circle(x, 0, END_HANDLE_RADIUS);
					handles.fill({ color: 0xffffff, alpha: 1 });
					handles.stroke({ color: SELECTED_RING_COLOR, width: 2, alpha: 1 });
				}
				handles.position.set(cx, cy);
				handles.rotation = angle;
				handles.eventMode = "none";
				container.addChild(handles);
			}
		}

		container.addChild(g);

		// Hover ring (select-mode hover affordance, hidden by default)
		const hoverGraphics = new PIXI.Graphics();
		hoverGraphics.label = `window_hover_${w.id}`;
		const hoverPadding = 3;
		hoverGraphics.roundRect(
			-halfLength - hoverPadding,
			-halfWidth - hoverPadding,
			len + hoverPadding * 2,
			windowThickness + hoverPadding * 2,
			CORNER_RADIUS + hoverPadding,
		);
		hoverGraphics.stroke({ color: 0xffffff, width: 2, alpha: 0.8 });
		hoverGraphics.position.set(cx, cy);
		hoverGraphics.rotation = angle;
		hoverGraphics.visible = false;
		hoverGraphics.eventMode = "none";
		container.addChild(hoverGraphics);

		// Red tint overlay (delete affordance, hidden by default)
		const redTint = new PIXI.Graphics();
		redTint.label = `window_red_tint_${w.id}`;
		redTint.roundRect(-halfLength, -halfWidth, len, windowThickness, CORNER_RADIUS);
		redTint.fill({ color: DELETE_TINT_COLOR, alpha: 0.5 });
		redTint.position.set(cx, cy);
		redTint.rotation = angle;
		redTint.visible = false;
		redTint.eventMode = "none";
		container.addChild(redTint);

		// Delete X icon (delete affordance, hidden by default)
		const deleteIcon = new PIXI.Graphics();
		deleteIcon.label = `window_delete_${w.id}`;
		drawDeleteIcon(deleteIcon, 12);
		deleteIcon.position.set(cx, cy);
		deleteIcon.visible = false;
		deleteIcon.eventMode = "none";
		container.addChild(deleteIcon);

		const interactive = isWindowEditMode && !layerLocked;
		g.eventMode = interactive ? "static" : "none";
		g.cursor = interactive ? "pointer" : "default";

		if (interactive) {
			g.on("pointerover", () => {
				if (isWindowToolActive) {
					redTint.visible = true;
					deleteIcon.visible = true;
					hoverGraphics.visible = false;
				} else {
					hoverGraphics.visible = true;
				}
				onWindowHover?.(w.id);
			});
			g.on("pointerout", () => {
				hoverGraphics.visible = false;
				redTint.visible = false;
				deleteIcon.visible = false;
				onWindowHover?.(null);
			});
			g.on("pointerdown", (e) => {
				e.stopPropagation();
				onWindowSelect?.(w.id);
			});
		}
	}
}
