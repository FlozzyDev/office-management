/**
 * useDynamicShadows
 *
 * Drives THREE time-of-day layers as one coordinated system:
 *   - `dynamicShadows`   (sun-cast interior shadows, sun-up only)
 *   - `exteriorShadows`  (building drop-shadow on cream, sun-up only)
 *   - `nightOverlay`     (moonlit blue tint over the floor, sun-down only)
 *
 * Subscribes to a singleton 1Hz clock (see `dynamic-shadows-clock.ts`) and
 * runs an RAF loop that dirty-checks the clock each frame; when the apparent
 * time changes (real second ticked OR the dev sun-slider moved the override),
 * we either:
 *   - recompute the sun position from workday progress and redraw shadows
 *     (daytime), OR
 *   - hide shadows and paint the night overlay (closed / off-hours).
 *
 * Outside live mode AND with no override, all three layers are hidden — no
 * work is done.
 *
 * Why not a React-state tick: keeping the second-counter in React would
 * cause `useCanvasRendering` (and every other dependent effect) to re-run
 * once per second, which we explicitly don't want.
 */

import type { FoundationNode, MapMetrics, WindowInstance } from "@app/map-core";
import type { WorkingHoursConfig } from "@/lib/api";
import { getDaylightState } from "@/lib/working-days";
import type * as PIXI from "pixi.js";
import { type RefObject, useEffect } from "react";
import type { DoorInstance, MapOrientation } from "../../../../types";
import {
	getShadowClockNow,
	startShadowClock,
	useShadowClockOverrideStore,
} from "../dynamic-shadows-clock";
import {
	EXTERIOR_SHADOW_ALPHA,
	configureExteriorShadowsLayer,
	renderExteriorShadows,
} from "../renderers/exterior-shadows";
import {
	SHADOW_ALPHA,
	computeArcLightPos,
	configureDynamicShadowsLayer,
	renderDynamicShadows,
} from "../renderers/dynamic-shadows";
import {
	NIGHT_OVERLAY_ALPHA,
	configureNightOverlayLayer,
	renderNightOverlay,
} from "../renderers/night-overlay";
import { setStarfieldNightFactor } from "../renderers/starfield";
import { getFloorMetrics } from "../floor-metrics";
import { setEntityShadowSun, updateEntityShadows } from "../renderers/entity-shadows";
import { BACKGROUND_COLOR_DAY, BACKGROUND_COLOR_NIGHT, type PixiLayers } from "../setup";
import { clearContainer } from "../utils/clear-container";

// ─── Canvas background lerp ─────────────────────────────────────────────────

const DAY_R = (BACKGROUND_COLOR_DAY >> 16) & 0xff;
const DAY_G = (BACKGROUND_COLOR_DAY >> 8) & 0xff;
const DAY_B = BACKGROUND_COLOR_DAY & 0xff;
const NIGHT_R = (BACKGROUND_COLOR_NIGHT >> 16) & 0xff;
const NIGHT_G = (BACKGROUND_COLOR_NIGHT >> 8) & 0xff;
const NIGHT_B = BACKGROUND_COLOR_NIGHT & 0xff;

/**
 * Linear interpolate the canvas clear color between cream (daytime) and a
 * deep warm-blue (nighttime) by `nightFactor`. Returns a 24-bit RGB int
 * compatible with `app.renderer.background.color`.
 *
 * `nightFactor` already follows a smoothstep through the twilight window
 * (see `getDaylightState`), so the cream→blue crossfade picks up that
 * same slow easing for free.
 */
function lerpBackgroundColor(nightFactor: number): number {
	const t = nightFactor < 0 ? 0 : nightFactor > 1 ? 1 : nightFactor;
	const inv = 1 - t;
	const r = Math.round(DAY_R * inv + NIGHT_R * t);
	const g = Math.round(DAY_G * inv + NIGHT_G * t);
	const b = Math.round(DAY_B * inv + NIGHT_B * t);
	return (r << 16) | (g << 8) | b;
}

interface UseDynamicShadowsParams {
	layersRef: RefObject<PixiLayers | null>;
	/** PIXI app ref — used to drive the renderer's canvas clear color
	 *  through the day/night crossfade. */
	appRef: RefObject<PIXI.Application | null>;
	foundation: FoundationNode | null;
	doors: DoorInstance[];
	metrics: MapMetrics;
	windows: WindowInstance[];
	mapOrientation: MapOrientation;
	workingHoursConfig: WorkingHoursConfig | undefined;
	isLiveMode: boolean;
	/** Edit mode: the whole sun/night system is off — the wall + exterior
	 *  shadows are two full-screen blur passes per frame that made dragging
	 *  stutter, and the moonlit veil hid the map. The canvas stays daytime
	 *  cream while editing. */
	isEditMode: boolean;
	/** Floor polygon for clipping shadows to the building interior. */
	floorPolygon: Array<{ x: number; y: number }> | null;
	renderKey: number;
}

export function useDynamicShadows(params: UseDynamicShadowsParams): void {
	const {
		layersRef,
		appRef,
		foundation,
		doors,
		metrics,
		windows,
		mapOrientation,
		workingHoursConfig,
		isLiveMode,
		isEditMode,
		floorPolygon,
		renderKey,
	} = params;

	// React-side subscription so the effect re-runs when the dev sun-slider
	// toggles the override on/off. The RAF loop still reads the current value
	// imperatively via getShadowClockNow().
	const hasOverride = useShadowClockOverrideStore((s) => s.overrideEpochMs !== null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey re-mounts effect when PIXI ready
	useEffect(() => {
		const layers = layersRef.current;
		if (!layers?.dynamicShadows || !layers.exteriorShadows || !layers.nightOverlay) return;
		const interior = layers.dynamicShadows;
		const exterior = layers.exteriorShadows;
		const night = layers.nightOverlay;
		const entityShadowLayer = layers.entityShadows;

		const teardownInterior = () => {
			if (interior.mask) {
				const prev = interior.mask as PIXI.Container;
				interior.mask = null;
				if (!prev.destroyed) prev.destroy({ children: true });
			}
			clearContainer(interior);
		};
		const teardownExterior = () => {
			clearContainer(exterior);
		};
		const teardownNight = () => {
			clearContainer(night);
		};
		const hideDaytime = () => {
			interior.visible = false;
			exterior.visible = false;
			if (entityShadowLayer) {
				entityShadowLayer.visible = false;
				setEntityShadowSun(null);
				updateEntityShadows();
			}
			teardownInterior();
			teardownExterior();
		};
		const hideNighttime = () => {
			night.visible = false;
			teardownNight();
		};
		const hideAll = () => {
			hideDaytime();
			hideNighttime();
		};

		// Canvas-clear color is driven by `nightFactor` too. Track the last
		// applied color so we only poke the renderer when the lerped value
		// actually changes (cheap, but no point setting it 60×/sec when the
		// shadow clock only ticks once per second).
		let lastBgColor = -1;
		const applyBackgroundColor = (nightFactor: number) => {
			const app = appRef.current;
			if (!app?.renderer?.background) return;
			const color = lerpBackgroundColor(nightFactor);
			if (color === lastBgColor) return;
			lastBgColor = color;
			app.renderer.background.color = color;
		};
		const restoreDayBackground = () => {
			const app = appRef.current;
			if (!app?.renderer?.background) return;
			if (lastBgColor === BACKGROUND_COLOR_DAY) return;
			lastBgColor = BACKGROUND_COLOR_DAY;
			app.renderer.background.color = BACKGROUND_COLOR_DAY;
		};

		// Render gate: live mode runs the system normally; the dev sun-slider
		// override also runs it so developers can scrub time outside of
		// working hours / live mode for testing. Edit mode never runs it — the
		// interior/exterior shadow layers are permanent BlurFilter passes
		// (strength 4, quality 4 → ~8 GPU blur draws each, every frame) plus a
		// stencil mask, and the editor needs every frame for the drag.
		const shouldRender = (isLiveMode || hasOverride) && !isEditMode;
		if (!shouldRender || !foundation || !foundation.edges?.length) {
			hideAll();
			restoreDayBackground();
			setStarfieldNightFactor(0);
			return;
		}

		configureDynamicShadowsLayer(interior);
		configureExteriorShadowsLayer(exterior);
		configureNightOverlayLayer(night);
		const stopClock = startShadowClock();

		let rafId = 0;
		let cancelled = false;
		let lastEpochMs = -1;

		// Per-frame state we DON'T want to re-emit geometry for unless it
		// actually changed (re-running poly tessellation 60×/sec while only
		// the alpha glides across twilight would be wasteful). We track the
		// last sun progress + last "had floor" + last night-on state and
		// re-render geometry only when those flip.
		let lastSunProgress = Number.NaN;
		let lastNightRendered = false;

		const renderNow = () => {
			const now = getShadowClockNow();
			const state = getDaylightState(now, workingHoursConfig);

			// Crossfade alphas. The geometry below is computed conditionally,
			// but the alpha tracks `nightFactor` continuously every tick so
			// the transition feels smooth even between minute boundaries.
			const dayWeight = 1 - state.nightFactor;
			interior.alpha = SHADOW_ALPHA * dayWeight;
			exterior.alpha = EXTERIOR_SHADOW_ALPHA * dayWeight;
			if (entityShadowLayer) entityShadowLayer.alpha = dayWeight;
			night.alpha = NIGHT_OVERLAY_ALPHA * state.nightFactor;
			// Canvas clear color crossfades on the same factor — cream → dusk
			// blue → deep night, with the smoothstep easing baked into
			// `nightFactor` doing the "slow as the office gets closer to
			// closing" curve for us.
			applyBackgroundColor(state.nightFactor);
			// Night sky (screen-space, behind the viewport) rides the same
			// factor — stars fade in through twilight, in edit mode too (only
			// the interior veil is suppressed there, not the sky).
			setStarfieldNightFactor(state.nightFactor);

			// ── Sun side: render shadows when sun is on the arc ─────────────
			if (state.sunProgress !== null) {
				const light = computeArcLightPos(foundation, mapOrientation, state.sunProgress);
				if (light) {
					interior.visible = dayWeight > 0.001;
					exterior.visible = dayWeight > 0.001;
					if (entityShadowLayer) entityShadowLayer.visible = dayWeight > 0.001;
					// Only re-tessellate when the sun has actually moved.
					if (state.sunProgress !== lastSunProgress) {
						lastSunProgress = state.sunProgress;
						renderDynamicShadows(interior, foundation, {
							doors,
							doorLengthPx: metrics.doorLength.default,
							windows,
							light,
							floorPolygon,
						});
						renderExteriorShadows(exterior, foundation, {
							light,
							floorPolygon,
							exteriorWallThickness: metrics.wallThickness.exterior,
						});
						// Per-entity drop shadows follow the same sun tick
						setEntityShadowSun(state.sunProgress);
						updateEntityShadows();
					}
				} else {
					hideDaytime();
					lastSunProgress = Number.NaN;
				}
			} else {
				hideDaytime();
				lastSunProgress = Number.NaN;
			}

			// ── Night side: render the moonlit veil when nightFactor > 0 ────
			const shouldShowNight = state.nightFactor > 0.001;
			if (shouldShowNight && floorPolygon && floorPolygon.length >= 3) {
				night.visible = true;
				// Only re-build the night geometry when the on/off state
				// flips; alpha already handles the fade.
				if (!lastNightRendered) {
					lastNightRendered = true;
					renderNightOverlay(night, {
						floorPolygon,
						exteriorWallThickness: getFloorMetrics().wallThickness.exterior,
					});
				}
			} else {
				if (lastNightRendered) {
					hideNighttime();
					lastNightRendered = false;
				} else {
					night.visible = false;
				}
			}
		};

		const tick = () => {
			if (cancelled) return;
			const epochMs = getShadowClockNow().getTime();
			if (epochMs !== lastEpochMs) {
				lastEpochMs = epochMs;
				renderNow();
			}
			rafId = requestAnimationFrame(tick);
		};
		rafId = requestAnimationFrame(tick);

		return () => {
			cancelled = true;
			cancelAnimationFrame(rafId);
			stopClock();
			hideAll();
			// Make sure the cream comes back if the user navigates away mid-night.
			restoreDayBackground();
			setStarfieldNightFactor(0);
		};
	}, [
		foundation,
		doors,
		metrics,
		windows,
		mapOrientation,
		workingHoursConfig,
		isLiveMode,
		isEditMode,
		hasOverride,
		floorPolygon,
		renderKey,
	]);
}
