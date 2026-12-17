/**
 * Effects layer registry — module-level handle to the overlay container so
 * one-shot world-space effects (dust poofs) can spawn from anywhere in the
 * canvas code without prop drilling. Registered by usePixiApp when layers
 * are created; cleared on teardown.
 */

import type * as PIXI from "pixi.js";

let effectsLayer: PIXI.Container | null = null;

export function setEffectsLayer(layer: PIXI.Container | null): void {
	effectsLayer = layer;
}

export function getEffectsLayer(): PIXI.Container | null {
	if (effectsLayer?.destroyed) return null;
	return effectsLayer;
}
