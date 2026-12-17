/**
 * Module-level 1Hz clock for the dynamic-shadow renderer.
 *
 * Why this exists (instead of a React useState/useEffect tick): the shadow
 * layer only needs to know the current second. Wiring that through React
 * props would force `useCanvasRendering` (and every other dependent effect)
 * to re-run once per second. Instead we keep a singleton `setInterval` here
 * and a getter; the renderer's RAF loop dirty-checks the value cheaply each
 * frame and redraws only when the relevant minute changes.
 *
 * Ref-counted: the first subscriber starts the interval, the last
 * unsubscriber stops it. Multiple PixiMapCanvas mounts share the same tick.
 */

import { create } from "zustand";

let intervalId: ReturnType<typeof setInterval> | null = null;
let refCount = 0;
let currentEpochMs = Date.now();

/**
 * Override store. When `overrideEpochMs` is non-null, `getShadowClockNow`
 * returns it instead of the real-time clock. Kept as a Zustand store rather
 * than a plain module variable so React consumers (like the render hook)
 * can subscribe to flips and re-run effects when the dev sun-slider toggles
 * scrubbing on or off.
 */
interface ShadowClockOverrideState {
	overrideEpochMs: number | null;
}
export const useShadowClockOverrideStore = create<ShadowClockOverrideState>(() => ({
	overrideEpochMs: null,
}));

function tick(): void {
	currentEpochMs = Date.now();
}

/**
 * Increment the ref count. Starts the 1Hz interval on the first call.
 * Returns a stop function to pair with this start (call exactly once on
 * unmount to keep the ref count balanced).
 */
export function startShadowClock(): () => void {
	refCount++;
	if (refCount === 1 && intervalId === null) {
		currentEpochMs = Date.now();
		intervalId = setInterval(tick, 1000);
	}
	let stopped = false;
	return () => {
		if (stopped) return;
		stopped = true;
		refCount--;
		if (refCount <= 0) {
			refCount = 0;
			if (intervalId !== null) {
				clearInterval(intervalId);
				intervalId = null;
			}
		}
	};
}

/**
 * Latest "now" in epoch ms. Returns the override value when one is set
 * (dev sun-slider scrubbing), otherwise the real-time clock that ticks
 * once per second while at least one subscriber is mounted. Reads are
 * O(1) — safe to call from an RAF loop.
 */
export function getShadowClockNow(): Date {
	const override = useShadowClockOverrideStore.getState().overrideEpochMs;
	return new Date(override ?? currentEpochMs);
}

/**
 * Override the clock. Pass an epoch ms to freeze the apparent time at that
 * moment, or `null` to release the override and return to real-time.
 */
export function setShadowClockOverride(epochMs: number | null): void {
	useShadowClockOverrideStore.setState({ overrideEpochMs: epochMs });
}
