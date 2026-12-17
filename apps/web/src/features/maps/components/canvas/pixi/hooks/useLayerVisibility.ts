import type * as PIXI from "pixi.js";
import type { RefObject } from "react";
import { useEffect } from "react";
import { useAdminCanvasStore } from "../../../../store/admin-canvas-store";
import type { PixiLayers } from "../setup";

/**
 * Static layer ID to PixiJS container mapping.
 * Sub-type visibility (e.g., "spaces:Desk") is NOT handled here —
 * sub-types share containers and are filtered per-entity in renderers.
 */
type ContainerMapping = Record<string, (layers: PixiLayers) => PIXI.Container[]>;

const LAYER_TO_CONTAINERS: ContainerMapping = {
	walls: (l) => [l.walls],
	doors: (l) => [l.doors, l.doorDetails],
	// Floor is intentionally NOT here — its visibility is persisted on the
	// trace (`floor_visible`) and managed by a dedicated effect in
	// PixiMapCanvas that wins in both admin and viewer modes.
	floorplan: (l) => [l.backgroundImage],
	areas: (l) => [l.sections],
	spaces: (l) => [l.spaces],
	icons: (l) => [l.icons],
	objects: (l) => [l.objects, l.rects, l.stairs],
};

/**
 * Syncs admin canvas store layer visibility to PixiJS containers.
 * When exiting admin mode, restores all layers to visible.
 *
 * Uses a reactive Zustand selector (NOT `subscribe()` with a captured
 * closure) so the effect re-runs on every visibility change with the
 * current `layersRef.current`. This guarantees that toggling a layer's
 * visibility takes effect even when the user just generated something
 * locally (e.g. the floor polygon working copy) and hasn't saved yet —
 * the previous `subscribe()` pattern captured `layers` at effect-mount
 * time, which could be null if PIXI initialized after isEditMode flipped,
 * leaving the subscription pointing at nothing.
 *
 * `renderKey` is in the dep list so the effect also re-runs when the
 * PIXI app finishes its async init and `layersRef.current` becomes
 * available.
 */
export function useLayerVisibility(
	layersRef: RefObject<PixiLayers | null>,
	isEditMode: boolean,
	renderKey: number,
): void {
	const layerVisibility = useAdminCanvasStore((s) => s.layerVisibility);

	// biome-ignore lint/correctness/useExhaustiveDependencies: layersRef.current is read at effect time; renderKey forces re-run when PIXI initializes
	useEffect(() => {
		const layers = layersRef.current;
		if (!layers) return;

		if (!isEditMode) {
			// Restore all layers to visible when not in admin mode
			for (const getContainers of Object.values(LAYER_TO_CONTAINERS)) {
				for (const container of getContainers(layers)) {
					container.visible = true;
				}
			}
			return;
		}

		// Apply current visibility state to every container in the map
		for (const [layerType, getContainers] of Object.entries(LAYER_TO_CONTAINERS)) {
			const isVisible = layerVisibility[layerType] ?? true;
			for (const container of getContainers(layers)) {
				container.visible = isVisible;
			}
		}
	}, [isEditMode, layerVisibility, renderKey]);
}
