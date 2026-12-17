/**
 * Canvas Camera Controls
 *
 * Viewport manipulation functions: pan, zoom, fit-to-view, panToSpace.
 * These are pure functions that operate on PixiJS Application and Container refs.
 */

import type * as PIXI from "pixi.js";
import { type FitInsets, NO_FIT_INSETS } from "../../../lib/fit-insets";
import type { ViewportWithUserMotion } from "./hooks/usePixiPanZoom";

// Cubic ease-out for smooth deceleration
const easeOutCubic = (t: number) => 1 - (1 - t) ** 3;

/**
 * Cancel any in-flight USER motion (pan momentum / wheel-zoom glide) before
 * a programmatic camera op takes over — without this, momentum keeps sliding
 * the viewport after e.g. flick-pan → Zoom to Fit.
 */
function stopUserMotion(viewport: PIXI.Container): void {
	(viewport as ViewportWithUserMotion)._stopUserMotion?.();
}

/** Parameters shared by camera operations */
export interface CameraRefs {
	appRef: React.RefObject<PIXI.Application | null>;
	viewportRef: React.RefObject<PIXI.Container | null>;
	panAnimationRef: React.MutableRefObject<number>;
}

/** Content bounds for fit-to-content calculations */
export interface ContentBoundsData {
	contentX: number;
	contentY: number;
	contentWidth: number;
	contentHeight: number;
}

/**
 * Smoothly pan the viewport to center on a world coordinate.
 */
export function panTo(refs: CameraRefs, worldX: number, worldY: number, duration = 450): void {
	const app = refs.appRef.current;
	const viewport = refs.viewportRef.current;
	if (!app || !viewport) return;

	stopUserMotion(viewport);
	// Cancel any ongoing pan animation
	if (refs.panAnimationRef.current) {
		cancelAnimationFrame(refs.panAnimationRef.current);
	}

	const { width, height } = app.screen;
	const scale = viewport.scale.x;

	// Calculate target offset to center the world point in viewport
	const targetX = width / 2 - worldX * scale;
	const targetY = height / 2 - worldY * scale;

	const startX = viewport.position.x;
	const startY = viewport.position.y;
	const startTime = performance.now();

	const animate = (currentTime: number) => {
		const elapsed = currentTime - startTime;
		const progress = Math.min(elapsed / duration, 1);
		const eased = easeOutCubic(progress);

		viewport.position.set(startX + (targetX - startX) * eased, startY + (targetY - startY) * eased);

		if (progress < 1) {
			refs.panAnimationRef.current = requestAnimationFrame(animate);
		}
	};

	refs.panAnimationRef.current = requestAnimationFrame(animate);
}

/**
 * Fit the viewport to show all content with optional padding and animation.
 *
 * `insets` carve the screen furniture off each side (see `lib/fit-insets.ts`);
 * content is sized and centred in what is left.
 *
 * Returns the computed target scale so callers can anchor a "100% = fit"
 * percentage display. Returns `null` if no fit could be computed (refs not
 * ready or zero-sized content).
 */
export function fitToContent(
	refs: CameraRefs,
	bounds: ContentBoundsData,
	padding = 50,
	duration = 0,
	insets: FitInsets = NO_FIT_INSETS,
): number | null {
	const app = refs.appRef.current;
	const viewport = refs.viewportRef.current;
	if (!app || !viewport || bounds.contentWidth <= 0 || bounds.contentHeight <= 0) return null;

	stopUserMotion(viewport);
	// Cancel any ongoing pan animation
	if (refs.panAnimationRef.current) {
		cancelAnimationFrame(refs.panAnimationRef.current);
	}

	const { width: screenWidth, height: screenHeight } = app.screen;

	// Calculate content center (pivot point)
	const contentCenterX = bounds.contentX + bounds.contentWidth / 2;
	const contentCenterY = bounds.contentY + bounds.contentHeight / 2;

	// Account for rotation when calculating scale
	// When rotated 90 or 270, width and height swap visually
	const currentRotation = viewport.rotation;
	const isRotated90or270 = Math.abs(Math.sin(currentRotation)) > 0.5;
	const effectiveContentWidth = isRotated90or270 ? bounds.contentHeight : bounds.contentWidth;
	const effectiveContentHeight = isRotated90or270 ? bounds.contentWidth : bounds.contentHeight;

	// Padding is applied symmetrically inside the free region.
	const visibleWidth = screenWidth - insets.left - insets.right;
	const visibleHeight = screenHeight - insets.top - insets.bottom;
	const availableWidth = Math.max(visibleWidth - padding * 2, 1);
	const availableHeight = Math.max(visibleHeight - padding * 2, 1);
	const scaleX = availableWidth / effectiveContentWidth;
	const scaleY = availableHeight / effectiveContentHeight;
	const targetScale = Math.min(scaleX, scaleY, 2); // Cap at 2x zoom

	// Target: pivot at content center, position at center of the free region.
	const targetPivotX = contentCenterX;
	const targetPivotY = contentCenterY;
	const targetX = insets.left + visibleWidth / 2;
	const targetY = insets.top + visibleHeight / 2;

	if (duration === 0) {
		// Instant update - use pivot-based centering
		viewport.pivot.set(targetPivotX, targetPivotY);
		viewport.scale.set(targetScale);
		viewport.position.set(targetX, targetY);
	} else {
		// Animated transition
		const startScale = viewport.scale.x;
		const startPivotX = viewport.pivot.x;
		const startPivotY = viewport.pivot.y;
		const startX = viewport.position.x;
		const startY = viewport.position.y;
		const startTime = performance.now();

		const animate = (currentTime: number) => {
			const elapsed = currentTime - startTime;
			const progress = Math.min(elapsed / duration, 1);
			const eased = easeOutCubic(progress);

			viewport.pivot.set(
				startPivotX + (targetPivotX - startPivotX) * eased,
				startPivotY + (targetPivotY - startPivotY) * eased,
			);
			viewport.scale.set(startScale + (targetScale - startScale) * eased);
			viewport.position.set(
				startX + (targetX - startX) * eased,
				startY + (targetY - startY) * eased,
			);

			if (progress < 1) {
				refs.panAnimationRef.current = requestAnimationFrame(animate);
			}
		};

		refs.panAnimationRef.current = requestAnimationFrame(animate);
	}

	return targetScale;
}

/** Scale bounds shared by the +/-, slider, and wheel zoom paths. */
export const MIN_SCALE = 0.25;
export const MAX_SCALE = 3;

// Shared RAF handle for the +/- button zoom tween. Only one button tween can
// run at a time; the slider (setZoom) cancels it because a live drag should
// track the thumb instantly.
let buttonZoomRaf = 0;

function cancelButtonZoomTween(): void {
	if (buttonZoomRaf) {
		cancelAnimationFrame(buttonZoomRaf);
		buttonZoomRaf = 0;
	}
}

/** Tween the viewport scale to a target over a short ease-out. */
function tweenZoomTo(viewport: PIXI.Container, targetScale: number, duration = 180): void {
	stopUserMotion(viewport);
	cancelButtonZoomTween();
	const startScale = viewport.scale.x;
	const startTime = performance.now();

	const animate = (currentTime: number) => {
		if (viewport.destroyed) {
			buttonZoomRaf = 0;
			return;
		}
		const progress = Math.min((currentTime - startTime) / duration, 1);
		viewport.scale.set(startScale + (targetScale - startScale) * easeOutCubic(progress));
		buttonZoomRaf = progress < 1 ? requestAnimationFrame(animate) : 0;
	};
	buttonZoomRaf = requestAnimationFrame(animate);
}

/**
 * Zoom in by 10%, capped at MAX_SCALE. Eased.
 */
export function zoomIn(viewportRef: React.RefObject<PIXI.Container | null>): void {
	const viewport = viewportRef.current;
	if (!viewport) return;
	tweenZoomTo(viewport, Math.min(viewport.scale.x * 1.1, MAX_SCALE));
}

/**
 * Zoom out by 10%, floored at MIN_SCALE. Eased.
 */
export function zoomOut(viewportRef: React.RefObject<PIXI.Container | null>): void {
	const viewport = viewportRef.current;
	if (!viewport) return;
	tweenZoomTo(viewport, Math.max(viewport.scale.x / 1.1, MIN_SCALE));
}

/**
 * Set viewport zoom directly. Clamps to [MIN_SCALE, MAX_SCALE]. Used by
 * the MapOptionsBar slider so drag-to-zoom updates the canvas live —
 * intentionally instant so the canvas tracks the thumb.
 */
export function setZoom(viewportRef: React.RefObject<PIXI.Container | null>, scale: number): void {
	const viewport = viewportRef.current;
	if (!viewport) return;
	stopUserMotion(viewport);
	cancelButtonZoomTween();
	const clamped = Math.min(Math.max(scale, MIN_SCALE), MAX_SCALE);
	viewport.scale.set(clamped);
}

/**
 * Pan and zoom to focus on a specific space/area.
 * Returns false when PIXI isn't ready yet (app/viewport still initializing) —
 * callers (highlight deep-links especially) retry on rAF until true.
 */
export function panToSpace(
	refs: CameraRefs,
	worldX: number,
	worldY: number,
	width: number,
	height: number,
	targetZoom?: number,
	duration = 450,
): boolean {
	const app = refs.appRef.current;
	const viewport = refs.viewportRef.current;
	if (!app || !viewport) return false;

	stopUserMotion(viewport);
	// Cancel any ongoing pan animation
	if (refs.panAnimationRef.current) {
		cancelAnimationFrame(refs.panAnimationRef.current);
	}

	const { width: screenWidth, height: screenHeight } = app.screen;

	// Calculate center of the space
	const spaceCenterX = worldX;
	const spaceCenterY = worldY;

	// Calculate zoom to make the space a reasonable size on screen
	// We want the space to fill about 1/3 of the smaller screen dimension
	// This makes profile pictures clearly visible
	const targetScreenSize = Math.min(screenWidth, screenHeight) / 3;
	const spaceSize = Math.max(width, height);
	const calculatedZoom = targetScreenSize / spaceSize;

	// Use provided targetZoom or calculated, clamp between 0.5 and 3
	const finalZoom = Math.min(3, Math.max(0.5, targetZoom ?? calculatedZoom));

	// Start values
	const startScale = viewport.scale.x;
	const startPivotX = viewport.pivot.x;
	const startPivotY = viewport.pivot.y;
	const startX = viewport.position.x;
	const startY = viewport.position.y;

	// Target values - center the space on screen
	const targetPivotX = spaceCenterX;
	const targetPivotY = spaceCenterY;
	const targetX = screenWidth / 2;
	const targetY = screenHeight / 2;

	const startTime = performance.now();

	const animate = (currentTime: number) => {
		const elapsed = currentTime - startTime;
		const progress = Math.min(elapsed / duration, 1);
		const eased = easeOutCubic(progress);

		viewport.pivot.set(
			startPivotX + (targetPivotX - startPivotX) * eased,
			startPivotY + (targetPivotY - startPivotY) * eased,
		);
		viewport.scale.set(startScale + (finalZoom - startScale) * eased);
		viewport.position.set(startX + (targetX - startX) * eased, startY + (targetY - startY) * eased);

		if (progress < 1) {
			refs.panAnimationRef.current = requestAnimationFrame(animate);
		}
	};

	refs.panAnimationRef.current = requestAnimationFrame(animate);
	return true;
}

/**
 * Get the current zoom level from the viewport.
 */
export function getZoom(viewportRef: React.RefObject<PIXI.Container | null>): number {
	const scale = viewportRef.current?.scale;
	return scale?.x ?? 1;
}

/**
 * Apply initial centering and orientation to the viewport.
 * Handles first load and orientation changes.
 */
export function applyOrientationAndCenter(params: {
	app: PIXI.Application;
	viewport: PIXI.Container;
	contentX: number;
	contentY: number;
	contentWidth: number;
	contentHeight: number;
	mapOrientation: number;
	skipInitialCenter: boolean;
	initialCenteringDoneRef: React.MutableRefObject<boolean>;
	lastContentBoundsRef: React.MutableRefObject<{
		x: number;
		y: number;
		w: number;
		h: number;
	}>;
}): void {
	const {
		app,
		viewport,
		contentX,
		contentY,
		contentWidth,
		contentHeight,
		mapOrientation,
		skipInitialCenter,
		initialCenteringDoneRef,
		lastContentBoundsRef,
	} = params;

	if (contentWidth <= 0 || contentHeight <= 0) return;

	// Check if content bounds changed significantly (new map loaded)
	const boundsChanged =
		Math.abs(lastContentBoundsRef.current.x - contentX) > 10 ||
		Math.abs(lastContentBoundsRef.current.y - contentY) > 10 ||
		Math.abs(lastContentBoundsRef.current.w - contentWidth) > 10 ||
		Math.abs(lastContentBoundsRef.current.h - contentHeight) > 10;

	// Skip ALL auto-centering when the parent owns framing (MapPage's initial
	// fit / highlight zoom). This includes bounds-change re-centering — a
	// content-bounds shift mid-edit must not yank the user's camera.
	if (skipInitialCenter) {
		initialCenteringDoneRef.current = true;
		lastContentBoundsRef.current = {
			x: contentX,
			y: contentY,
			w: contentWidth,
			h: contentHeight,
		};
		// Only set rotation, let parent handle position/zoom
		const rotationRadians = (mapOrientation * Math.PI) / 180;
		viewport.rotation = rotationRadians;
		return;
	}

	// Only do initial centering if not done yet or if bounds changed
	if (initialCenteringDoneRef.current && !boundsChanged) {
		// Only update rotation if orientation changed, keep user's zoom/pan
		const rotationRadians = (mapOrientation * Math.PI) / 180;
		viewport.rotation = rotationRadians;
		return;
	}

	const { width: screenWidth, height: screenHeight } = app.screen;
	const padding = 50;

	// Calculate content center (pivot point for rotation)
	const contentCenterX = contentX + contentWidth / 2;
	const contentCenterY = contentY + contentHeight / 2;

	// Convert degrees to radians
	const rotationRadians = (mapOrientation * Math.PI) / 180;

	// When rotated 90 or 270, width and height swap visually
	const isRotated90or270 = mapOrientation === 90 || mapOrientation === 270;
	const effectiveContentWidth = isRotated90or270 ? contentHeight : contentWidth;
	const effectiveContentHeight = isRotated90or270 ? contentWidth : contentHeight;

	// Calculate scale to fit rotated content in screen
	const availableWidth = screenWidth - padding * 2;
	const availableHeight = screenHeight - padding * 2;
	const scaleX = availableWidth / effectiveContentWidth;
	const scaleY = availableHeight / effectiveContentHeight;
	const targetScale = Math.min(scaleX, scaleY, 2); // Cap at 2x zoom

	// Set pivot to content center for rotation
	viewport.pivot.set(contentCenterX, contentCenterY);
	viewport.rotation = rotationRadians;
	viewport.scale.set(targetScale);

	// Center content on screen (pivot point goes to screen center)
	viewport.position.set(screenWidth / 2, screenHeight / 2);

	// Mark initial centering as done and save bounds
	initialCenteringDoneRef.current = true;
	lastContentBoundsRef.current = {
		x: contentX,
		y: contentY,
		w: contentWidth,
		h: contentHeight,
	};
}
