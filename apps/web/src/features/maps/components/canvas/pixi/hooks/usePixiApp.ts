/**
 * usePixiApp Hook
 *
 * Manages PixiJS application lifecycle: initialization, WebGL context handling,
 * and pan/zoom re-setup on admin mode changes.
 *
 * Memory fixes applied:
 * - #1: WebGL context lost/restored listeners removed on cleanup
 * - #2: waitForDimensions rAF cancelled on unmount
 * - #6: app.stage.off() before destroy
 * - #7: Console.logs gated behind import.meta.env.DEV
 * - #8: Renderer resize listener explicitly removed on cleanup
 * - #9: Walls/icon/object texture caches cleared on cleanup
 */

import { ensurePixiInitialized, resetPixiInitialization } from "@/lib/pixi-init";
import * as PIXI from "pixi.js";
import { useEffect, useReducer, useRef, useState } from "react";
import type { RenderCallbacks } from "../canvas-rendering";
import { clearBackgroundImageCache } from "../renderers/background-image";
import { clearFloorCache } from "../renderers/floor-polygon";
import { clearWallsCache } from "../renderers/foundation";
import { clearIconContainerCache, clearIconTextureCache } from "../renderers/icons";
import { clearLabelContainerCache } from "../renderers/labels";
import { clearObjectContainerCache, clearObjectTextureCache } from "../renderers/objects";
import {
	clearAdminSectionCache,
	clearSectionCache,
	setZoneLabelLayer,
} from "../renderers/sections";
import { clearSpaceContainerCache, clearTextureCache } from "../renderers/spaces";
import { destroyStarfield } from "../renderers/starfield";
import { setEntityShadowLayer } from "../renderers/entity-shadows";
import { type PixiLayers, initializePixiApp } from "../setup";
import { registerTapCandidate } from "../tap-gesture";
import { setEffectsLayer } from "../utils/effects-layer";
import { clearOutlineTextureCache } from "../utils/silhouette-outline";
import { startSelectionPulseLoop, stopSelectionPulseLoop } from "../utils/selection-pulse";
import { setupPanZoom } from "./usePixiPanZoom";

interface UsePixiAppParams {
	containerRef: React.RefObject<HTMLDivElement | null>;
	appRef: React.MutableRefObject<PIXI.Application | null>;
	viewportRef: React.MutableRefObject<PIXI.Container | null>;
	layersRef: React.MutableRefObject<PixiLayers | null>;
	panAnimationRef: React.MutableRefObject<number>;
	hasTrace: boolean;
	isEditMode: boolean;
	callbacksRef: React.RefObject<RenderCallbacks>;
}

interface UsePixiAppReturn {
	renderKey: number;
	forceRender: () => void;
	webglError: string | null;
}

export function usePixiApp(params: UsePixiAppParams): UsePixiAppReturn {
	const {
		containerRef,
		appRef,
		viewportRef,
		layersRef,
		panAnimationRef,
		hasTrace,
		isEditMode,
		callbacksRef,
	} = params;

	// Keep isEditMode in a ref so async init closure reads the latest value
	const isEditModeRef = useRef(isEditMode);
	isEditModeRef.current = isEditMode;

	const panZoomCleanupRef = useRef<(() => void) | null>(null);

	// Force re-render counter
	const [renderKey, forceRender] = useReducer((x: number) => x + 1, 0);

	// WebGL error state
	const [webglError, setWebglError] = useState<string | null>(null);

	// ─── PixiJS Initialization ─────────────────────────────────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: isEditMode changes are handled by a separate effect that re-setups pan/zoom without recreating the WebGL context
	useEffect(() => {
		if (!hasTrace || !containerRef.current) return;
		if (appRef.current) return;

		let mounted = true;
		let waitRafId: number | null = null; // Fix #2: track rAF for cancellation
		const container = containerRef.current;

		// Fix #2: rAF-based dimension wait with cancellation support
		const waitForDimensions = (): Promise<void> => {
			return new Promise((resolve) => {
				const check = () => {
					if (container.offsetWidth > 0 && container.offsetHeight > 0) {
						waitRafId = null;
						resolve();
					} else {
						waitRafId = requestAnimationFrame(check);
					}
				};
				check();
			});
		};

		// Store canvas + handlers for cleanup (Fix #1)
		let canvasEl: HTMLCanvasElement | null = null;
		let handleContextLost: ((event: Event) => void) | null = null;
		let handleContextRestored: (() => void) | null = null;

		const setup = async () => {
			try {
				await waitForDimensions();
				if (!mounted) return;

				// Initialize PixiJS assets (atlas, fonts, pools) on first map mount
				await ensurePixiInitialized();
				if (!mounted) return;

				const { app, viewport, layers } = await initializePixiApp(container);

				if (!mounted) {
					app.destroy(true, { children: true, texture: true });
					return;
				}

				appRef.current = app;
				viewportRef.current = viewport;
				layersRef.current = layers;

				// Register the overlay as the one-shot effects layer (dust poofs)
				setEffectsLayer(layers.overlay);
				setZoneLabelLayer(layers.zoneLabels);

				// Start the shared selection-pulse ticker. Idempotent per app, so
				// re-mounts under React Strict Mode safely re-bind.
				startSelectionPulseLoop(app);

				// Setup pan/zoom handlers (read ref for latest value after async init)
				panZoomCleanupRef.current = setupPanZoom(app, viewport, container, {
					isEditMode: isEditModeRef.current,
				});

				// Enable stage interactivity for background clicks
				app.stage.eventMode = "static";
				app.stage.hitArea = app.screen;

				// Background click to deselect — admin mode clears on a single
				// click on empty canvas, viewer mode requires a double-click so
				// users don't lose a panel they were referencing while clicking
				// around. Viewer mode also has ESC and the panel X as alternatives.
				let lastBgClickTime = 0;
				const DBL_CLICK_MS = 300;
				app.stage.on("pointerdown", (e: PIXI.FederatedPointerEvent) => {
					if (e.target !== app.stage) return;
					// A pinch's second finger must never count as a background
					// click (it would eat the deselect double-tap window).
					if (!e.isPrimary) return;

					const clearAll = () => {
						callbacksRef.current.onSelectSection(null);
						callbacksRef.current.onSelectSpace(null);
						callbacksRef.current.onSelectVisual(null);
					};

					const handleBgClick = () => {
						if (isEditModeRef.current) {
							clearAll();
							return;
						}

						const now = performance.now();
						if (now - lastBgClickTime < DBL_CLICK_MS) {
							clearAll();
							lastBgClickTime = 0;
						} else {
							lastBgClickTime = now;
						}
					};

					// Touch background presses only count when they end as a clean
					// tap — a pan starting on empty canvas is not click #1 of a
					// deselect double-tap (tap-gesture.ts).
					if (e.pointerType === "touch") {
						registerTapCandidate(handleBgClick);
					} else {
						handleBgClick();
					}
				});

				// Fix #1: WebGL context loss listeners with cleanup tracking
				canvasEl = app.canvas as HTMLCanvasElement;
				handleContextLost = (event: Event) => {
					event.preventDefault();
					console.error("[PixiJS] WebGL context lost!");
					setWebglError(
						"WebGL context was lost. This usually happens when GPU resources are exhausted. " +
							"Please close some browser tabs and refresh the page.",
					);
				};
				handleContextRestored = () => {
					setWebglError(null);
					forceRender();
				};
				canvasEl.addEventListener("webglcontextlost", handleContextLost);
				canvasEl.addEventListener("webglcontextrestored", handleContextRestored);

				forceRender();
			} catch (error) {
				console.error("Failed to initialize PixiJS:", error);
				const errorMessage = error instanceof Error ? error.message : String(error);
				setWebglError(errorMessage);
			}
		};

		setup();

		return () => {
			mounted = false;

			// Fix #2: Cancel pending rAF from waitForDimensions
			if (waitRafId !== null) {
				cancelAnimationFrame(waitRafId);
			}

			if (panZoomCleanupRef.current) {
				panZoomCleanupRef.current();
				panZoomCleanupRef.current = null;
			}
			if (panAnimationRef.current) {
				cancelAnimationFrame(panAnimationRef.current);
			}

			// Fix #1: Remove WebGL context listeners before destroy
			if (canvasEl && handleContextLost && handleContextRestored) {
				canvasEl.removeEventListener("webglcontextlost", handleContextLost);
				canvasEl.removeEventListener("webglcontextrestored", handleContextRestored);
			}

			// Reset the pixi-init singleton so the next mount re-runs
			// initialization from scratch instead of returning the stale
			// resolved promise.
			resetPixiInitialization();

			// Stop the shared selection-pulse ticker before destroying the app —
			// the ticker holds a reference to `app.ticker` that would dangle.
			stopSelectionPulseLoop();

			// Fix #6: Remove stage pointer listeners before destroy
			if (appRef.current) {
				appRef.current.stage.off("pointerdown");
				// texture: FALSE — `texture: true` walked the stage and destroyed
				// the Assets-managed floor material texture directly, leaving a
				// destroyed texture keyed in PIXI's Assets cache. The next mount's
				// Assets.load returned the zombie, and one destroyed TextureSource
				// in a render batch corrupts every draw batched with it (desks,
				// rings, labels rendered wrong/invisible — prod bug 2026-07-07).
				// GPU memory is reclaimed by the renderer/context destruction
				// anyway; JS-side textures are freed by the explicit per-cache
				// clears below (clearTextureCache etc. destroy their own entries,
				// clearFloorCache releases via Assets.unload).
				appRef.current.destroy(true, {
					children: true,
					texture: false,
				});
				appRef.current = null;
			}
			setEffectsLayer(null);
			setEntityShadowLayer(null);

			// Fix #9: Clear all renderer caches (containers + textures)
			clearTextureCache();
			clearSpaceContainerCache();
			clearSectionCache();
			clearAdminSectionCache();
			setZoneLabelLayer(null);
			clearIconContainerCache();
			clearIconTextureCache();
			clearObjectContainerCache();
			clearObjectTextureCache();
			clearLabelContainerCache();
			clearWallsCache();
			clearFloorCache();
			clearBackgroundImageCache();
			clearOutlineTextureCache();
			destroyStarfield();
		};
	}, [hasTrace]);

	// ─── Pan/Zoom Re-setup on Admin Mode Change ───────────────────────

	// biome-ignore lint/correctness/useExhaustiveDependencies: refs are read inside but not reactive deps - only isEditMode should trigger re-setup
	useEffect(() => {
		const app = appRef.current;
		const viewport = viewportRef.current;
		if (!app || !viewport || !containerRef.current) return;

		if (panZoomCleanupRef.current) {
			panZoomCleanupRef.current();
		}

		panZoomCleanupRef.current = setupPanZoom(app, viewport, containerRef.current, { isEditMode });

		// Update cursor on existing containers — admin mode always uses "grab"
		if (layersRef.current) {
			const cursor = isEditMode ? "grab" : "pointer";
			for (const child of layersRef.current.spaces.children) {
				if (child instanceof PIXI.Container) {
					child.cursor = cursor;
				}
			}
			for (const child of layersRef.current.icons.children) {
				if (child instanceof PIXI.Container) {
					child.cursor = cursor;
				}
			}
			for (const child of layersRef.current.objects.children) {
				if (child instanceof PIXI.Container) {
					child.cursor = cursor;
				}
			}
		}
	}, [isEditMode]);

	return {
		renderKey,
		forceRender,
		webglError,
	};
}
