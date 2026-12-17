/**
 * useCanvasCamera Hook
 *
 * Manages camera orientation, initial centering, and exposes
 * camera control methods via forwardRef/useImperativeHandle.
 */

import type * as PIXI from "pixi.js";
import { useEffect, useImperativeHandle, useMemo, useRef } from "react";
import type { FitInsets } from "../../../../lib/fit-insets";
import type { MapOrientation } from "../../../../types";
import {
	type CameraRefs,
	applyOrientationAndCenter,
	fitToContent as cameraFitToContent,
	getZoom as cameraGetZoom,
	panTo as cameraPanTo,
	panToSpace as cameraPanToSpace,
	setZoom as cameraSetZoom,
	zoomIn as cameraZoomIn,
	zoomOut as cameraZoomOut,
} from "../canvas-camera";

/** Ref interface for camera controls (matches PixiMapCanvasRef) */
interface CanvasRef {
	panTo: (x: number, y: number, duration?: number) => void;
	/** Returns the computed target scale, or `null` if the canvas wasn't
	 * ready (PIXI app/viewport not yet initialized, or zero-sized content).
	 * Callers can retry until they get a non-null result. */
	fitToContent: (padding?: number, duration?: number, insets?: FitInsets) => number | null;
	panToSpace: (
		worldX: number,
		worldY: number,
		width: number,
		height: number,
		targetZoom?: number,
		duration?: number,
	) => boolean;
	zoomIn: () => void;
	zoomOut: () => void;
	setZoom: (scale: number) => void;
	getZoom: () => number;
	/** Last scale produced by `fitToContent`, used to anchor "100% = fit" in
	 * the zoom-percent display. Null until the first fit completes. */
	getFitScale: () => number | null;
	/** Open the inline label editor for a label (Enter-to-edit). Implemented
	 * by PixiMapCanvas and delegated through extraHandleRef. */
	openLabelEditor: (target: { parentKind: "space" | "icon" | "free"; id: string }) => boolean;
}

interface UseCanvasCameraParams {
	ref: React.ForwardedRef<CanvasRef>;
	appRef: React.RefObject<PIXI.Application | null>;
	viewportRef: React.RefObject<PIXI.Container | null>;
	panAnimationRef: React.MutableRefObject<number>;
	contentX: number;
	contentY: number;
	contentWidth: number;
	contentHeight: number;
	mapOrientation: MapOrientation;
	/** Changes when the async Pixi init finishes, so a rotation that arrived first is applied. */
	renderKey: number;
	skipInitialCenter: boolean;
	/** Non-camera ref methods owned by PixiMapCanvas (kept in a ref so this
	 * hook's useImperativeHandle doesn't need their dependencies). */
	extraHandleRef?: React.RefObject<Pick<CanvasRef, "openLabelEditor"> | null>;
}

export function useCanvasCamera(params: UseCanvasCameraParams): void {
	const {
		ref,
		appRef,
		viewportRef,
		panAnimationRef,
		contentX,
		contentY,
		contentWidth,
		contentHeight,
		mapOrientation,
		renderKey,
		skipInitialCenter,
		extraHandleRef,
	} = params;

	// ─── Camera: Orientation & Initial Center ──────────────────────────

	const initialCenteringDoneRef = useRef(false);
	const lastContentBoundsRef = useRef({ x: 0, y: 0, w: 0, h: 0 });
	const fitScaleRef = useRef<number | null>(null);

	// biome-ignore lint/correctness/useExhaustiveDependencies: renderKey re-runs this once the async Pixi init has filled the refs
	useEffect(() => {
		const app = appRef.current;
		const viewport = viewportRef.current;
		if (!app || !viewport) return;

		applyOrientationAndCenter({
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
		});
	}, [
		appRef,
		viewportRef,
		renderKey,
		mapOrientation,
		contentX,
		contentY,
		contentWidth,
		contentHeight,
		skipInitialCenter,
	]);

	// ─── Camera Ref Methods ────────────────────────────────────────────

	const cameraRefs: CameraRefs = useMemo(
		() => ({ appRef, viewportRef, panAnimationRef }),
		[appRef, viewportRef, panAnimationRef],
	);

	const boundsData = useMemo(
		() => ({ contentX, contentY, contentWidth, contentHeight }),
		[contentX, contentY, contentWidth, contentHeight],
	);

	useImperativeHandle(
		ref,
		() => ({
			panTo: (worldX: number, worldY: number, duration?: number) =>
				cameraPanTo(cameraRefs, worldX, worldY, duration),
			fitToContent: (padding?: number, duration?: number, insets?: FitInsets) => {
				// The fit reads the viewport's rotation, which the effect above may not have set yet.
				const viewport = viewportRef.current;
				if (viewport) viewport.rotation = (mapOrientation * Math.PI) / 180;
				const scale = cameraFitToContent(cameraRefs, boundsData, padding, duration, insets);
				if (scale !== null) fitScaleRef.current = scale;
				return scale;
			},
			zoomIn: () => cameraZoomIn(viewportRef),
			zoomOut: () => cameraZoomOut(viewportRef),
			setZoom: (scale: number) => cameraSetZoom(viewportRef, scale),
			panToSpace: (
				worldX: number,
				worldY: number,
				width: number,
				height: number,
				targetZoom?: number,
				duration?: number,
			) => cameraPanToSpace(cameraRefs, worldX, worldY, width, height, targetZoom, duration),
			getZoom: () => cameraGetZoom(viewportRef),
			getFitScale: () => fitScaleRef.current,
			openLabelEditor: (target) => extraHandleRef?.current?.openLabelEditor(target) ?? false,
		}),
		[cameraRefs, boundsData, viewportRef, extraHandleRef, mapOrientation],
	);
}
