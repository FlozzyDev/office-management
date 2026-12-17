/**
 * Selection Pulse — shared alpha animation for selection rings.
 *
 * One PIXI.Ticker callback drives the alpha of every registered selection
 * Graphics so all selected items pulse in sync. Per-renderer ticker
 * subscriptions would drift and duplicate work; this module keeps it
 * O(n_visible_selections) per frame from a single tick handler.
 *
 * Renderers that draw a "selected" ring call `registerPulseTarget(graphics)`
 * after creating it. They do not need to unregister — destroyed PIXI objects
 * are detected and culled on the next tick.
 *
 * Hidden rings (`graphics.visible = false`) still receive alpha updates;
 * those updates are visually a no-op, so we skip the check for simplicity.
 */

import type * as PIXI from "pixi.js";

const PULSE_PERIOD_MS = 1200;
const MIN_ALPHA = 0.55;
const MAX_ALPHA = 1.0;

const targets = new Set<PIXI.Container>();
let tickerApp: PIXI.Application | null = null;

/**
 * Compute the pulse alpha at the given time. Pure function — exposed so
 * callers can sample the same wave for one-off rendering without registering
 * for the loop (rare; mostly internal).
 */
export function getPulseAlpha(time: number = performance.now()): number {
	const t = (time % PULSE_PERIOD_MS) / PULSE_PERIOD_MS; // 0..1
	// Shifted sine so the wave starts at MIN_ALPHA and rises first.
	const wave = (Math.sin(t * Math.PI * 2 - Math.PI / 2) + 1) / 2; // 0..1
	return MIN_ALPHA + wave * (MAX_ALPHA - MIN_ALPHA);
}

function tick(): void {
	const alpha = getPulseAlpha();
	for (const target of targets) {
		// Destroyed PIXI objects throw on property access in strict-typed paths;
		// the `.destroyed` flag is set synchronously on .destroy(), so this is
		// safe and self-cleaning.
		if (target.destroyed) {
			targets.delete(target);
			continue;
		}
		target.alpha = alpha;
	}
}

/**
 * Start the shared pulse ticker. Idempotent per app — calling with the same
 * app twice is a no-op. Switching apps removes the previous binding.
 */
export function startSelectionPulseLoop(app: PIXI.Application): void {
	if (tickerApp === app) return;
	if (tickerApp) tickerApp.ticker.remove(tick);
	tickerApp = app;
	app.ticker.add(tick);
}

/**
 * Stop the pulse ticker and clear all registrations. Call on PIXI app
 * teardown (e.g. unmount).
 */
export function stopSelectionPulseLoop(): void {
	if (tickerApp) {
		tickerApp.ticker.remove(tick);
		tickerApp = null;
	}
	targets.clear();
}

/**
 * Register a Graphics (or any Container) whose `alpha` should pulse while
 * selected. Safe to call multiple times on the same target. Destroyed
 * targets are culled automatically on the next tick.
 */
export function registerPulseTarget(target: PIXI.Container): void {
	targets.add(target);
}
