/**
 * useContentBounds Hook
 *
 * Manages content bounds derivation and viewport bounds calculation for the PixiJS map canvas.
 */

import { calculateContentBounds } from "@app/map-core";
import type { FoundationNode } from "@app/map-core";
import type { IconTemplate, ObjectTemplate, SpaceVisualObject, Trace } from "@/lib/api";
import type { AABB } from "@/lib/spatial-index";
import type * as PIXI from "pixi.js";
import { useCallback, useEffect, useMemo, useRef } from "react";
import type {
	IconInstance,
	ObjectInstance,
	SectionWithSpace,
	SpaceVisualInstance,
} from "../../../../types";

interface UseContentBoundsParams {
	trace: Trace | null;
	foundation: FoundationNode | null;
	sections: SectionWithSpace[];
	spaceVisuals: SpaceVisualInstance[];
	icons: IconInstance[];
	objects: ObjectInstance[];
	spaceTemplates: Map<string, SpaceVisualObject>;
	iconTemplates: Map<string, IconTemplate>;
	objectTemplates: Map<string, ObjectTemplate>;
	backgroundImage?: {
		transform: { x: number; y: number; scale: number };
		naturalWidth: number | null;
		naturalHeight: number | null;
		visible: boolean;
	} | null;
	appRef: React.RefObject<PIXI.Application | null>;
	viewportRef: React.RefObject<PIXI.Container | null>;
}

interface UseContentBoundsReturn {
	contentX: number;
	contentY: number;
	contentWidth: number;
	contentHeight: number;
	contentBoundsRef: React.RefObject<{
		x: number;
		y: number;
		width: number;
		height: number;
	}>;
	getViewportBounds: () => AABB | null;
}

export function useContentBounds(params: UseContentBoundsParams): UseContentBoundsReturn {
	const {
		trace,
		foundation,
		sections,
		spaceVisuals,
		icons,
		objects,
		spaceTemplates,
		iconTemplates,
		objectTemplates,
		backgroundImage,
		appRef,
		viewportRef,
	} = params;

	// ─── Content Bounds ─────────────────────────────────────────────────
	// PRIORITY: Use persisted trace.bounds if available (bounding box from admin mode)

	const contentBounds = useMemo(() => {
		if (trace?.bounds) {
			return trace.bounds;
		}
		return calculateContentBounds(
			foundation,
			sections,
			spaceVisuals,
			icons,
			objects,
			spaceTemplates,
			iconTemplates,
			objectTemplates,
			backgroundImage,
		);
	}, [
		trace?.bounds,
		foundation,
		sections,
		spaceVisuals,
		icons,
		objects,
		spaceTemplates,
		iconTemplates,
		objectTemplates,
		backgroundImage,
	]);

	const contentWidth = contentBounds?.width ?? 800;
	const contentHeight = contentBounds?.height ?? 600;
	const contentX = contentBounds?.x ?? 0;
	const contentY = contentBounds?.y ?? 0;

	// ─── Content Bounds Ref (for drop handler, avoids stale closures) ───

	const contentBoundsRef = useRef({
		x: contentX,
		y: contentY,
		width: contentWidth,
		height: contentHeight,
	});

	useEffect(() => {
		contentBoundsRef.current = {
			x: contentX,
			y: contentY,
			width: contentWidth,
			height: contentHeight,
		};
	}, [contentX, contentY, contentWidth, contentHeight]);

	// ─── Viewport Bounds ────────────────────────────────────────────────

	const getViewportBounds = useCallback((): AABB | null => {
		const app = appRef.current;
		const viewport = viewportRef.current;
		if (!app || !viewport) return null;

		const { width: screenWidth, height: screenHeight } = app.screen;
		const scale = viewport.scale.x;

		const pivotX = viewport.pivot.x;
		const pivotY = viewport.pivot.y;
		const posX = viewport.position.x;
		const posY = viewport.position.y;

		const worldLeft = pivotX + (0 - posX) / scale;
		const worldTop = pivotY + (0 - posY) / scale;
		const worldWidth = screenWidth / scale;
		const worldHeight = screenHeight / scale;

		return {
			x: worldLeft,
			y: worldTop,
			width: worldWidth,
			height: worldHeight,
		};
	}, [appRef, viewportRef]);

	return {
		contentX,
		contentY,
		contentWidth,
		contentHeight,
		contentBoundsRef,
		getViewportBounds,
	};
}
