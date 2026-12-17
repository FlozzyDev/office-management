/**
 * Metrics of the floor on the canvas.
 *
 * The render pass gets them as a parameter. Pointer and keyboard handlers
 * run outside a render pass and read the current floor's metrics here.
 */

import { DEFAULT_MAP_METRICS, type MapMetrics } from "@app/map-core";

let currentMetrics: MapMetrics = DEFAULT_MAP_METRICS;

export function setFloorMetrics(metrics: MapMetrics): void {
	currentMetrics = metrics;
}

export function getFloorMetrics(): MapMetrics {
	return currentMetrics;
}
