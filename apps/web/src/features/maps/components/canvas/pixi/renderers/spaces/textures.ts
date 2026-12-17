/**
 * Texture generation, SVG-to-texture conversion, and cache management
 * for space visual rendering.
 */

import type { SpaceVisualObject } from "@/lib/api";
import { getSvgNativeSize } from "@/lib/svg-utils";
import { ensureSvgXmlns, prepareSpaceVisualSvg } from "@app/map-core";
import type { DeskLayout } from "@app/map-core";
import * as PIXI from "pixi.js";
import type { SpaceAvailabilityStatus } from "../../../../../types";
import { fireGroupDotHover } from "./state";

/** Render textures at higher resolution for crisp zooming (render quality only, not dimension scaling) */
export const TEXTURE_SCALE = 4;

// Texture cache for base textures (SVG with dynamic elements stripped)
const baseTextureCache = new Map<string, PIXI.Texture>();
const loadingCache = new Map<string, Promise<PIXI.Texture>>();

/**
 * Create base texture from SVG (with dynamic elements stripped).
 *
 * `prepareSpaceVisualSvg` (@app/map-core) strips the portrait circle /
 * legacy portrait rect and the label text — the renderer draws both itself —
 * while keeping `baseVisual` so its gradient shows through when no group
 * color is assigned.
 */
function createBaseTextureFromSvg(template: SpaceVisualObject): Promise<PIXI.Texture> {
	return new Promise((resolve, reject) => {
		try {
			const processedSvg = ensureSvgXmlns(prepareSpaceVisualSvg(template.svg_data));

			const nativeSize = getSvgNativeSize(template.svg_data);
			const width = nativeSize?.width ?? template.width;
			const height = nativeSize?.height ?? template.height;

			// Render at higher resolution for crisp zooming
			const scaledWidth = width * TEXTURE_SCALE;
			const scaledHeight = height * TEXTURE_SCALE;

			const blob = new Blob([processedSvg], { type: "image/svg+xml" });
			const url = URL.createObjectURL(blob);

			const img = new Image();

			img.onload = () => {
				URL.revokeObjectURL(url);

				const canvas = document.createElement("canvas");
				const ctx = canvas.getContext("2d");
				if (!ctx) {
					reject(new Error("Failed to get canvas context"));
					return;
				}

				canvas.width = scaledWidth;
				canvas.height = scaledHeight;
				ctx.drawImage(img, 0, 0, scaledWidth, scaledHeight);

				const texture = PIXI.Texture.from(canvas);
				// Mipmaps: prevents minification aliasing (sub-pixel strokes
				// shimmering in/out) when the viewport is zoomed out. Static
				// texture — one-time generation on upload.
				texture.source.autoGenerateMipmaps = true;

				// NOTE: Do NOT zero canvas dimensions here.
				// PixiJS 8 uses lazy GPU upload — Texture.from(canvas) holds a
				// reference and uploads when first rendered. Zeroing the canvas
				// before upload destroys the pixel data, producing an empty texture.

				resolve(texture);
			};

			img.onerror = () => {
				URL.revokeObjectURL(url);
				reject(new Error("Failed to load SVG image"));
			};

			img.src = url;
		} catch (error) {
			reject(error);
		}
	});
}

/**
 * Load base texture (with dynamic elements stripped) asynchronously
 */
export async function loadBaseTextureAsync(
	template: SpaceVisualObject,
	cacheKey: string,
): Promise<PIXI.Texture> {
	// Check cache again
	const cached = baseTextureCache.get(cacheKey);
	if (cached) return cached;

	// Check if already loading
	const loading = loadingCache.get(cacheKey);
	if (loading) return loading;

	// Start loading
	const loadPromise = createBaseTextureFromSvg(template);
	loadingCache.set(cacheKey, loadPromise);

	try {
		const texture = await loadPromise;
		baseTextureCache.set(cacheKey, texture);
		loadingCache.delete(cacheKey);
		return texture;
	} catch (error) {
		loadingCache.delete(cacheKey);
		throw error;
	}
}

/**
 * Add the desk art to its container, stretched to the drawn size.
 */
export function addBaseSprite(
	container: PIXI.Container,
	texture: PIXI.Texture,
	size: { width: number; height: number },
	index?: number,
): void {
	const sprite = new PIXI.Sprite(texture);
	sprite.anchor.set(0.5);
	sprite.width = size.width;
	sprite.height = size.height;
	sprite.label = "baseDesk";
	if (index === undefined) container.addChild(sprite);
	else container.addChildAt(sprite, index);
}

/**
 * Create a placeholder graphic while SVG loads
 */
export function createPlaceholder(
	w: number,
	h: number,
	status: SpaceAvailabilityStatus | undefined,
): PIXI.Graphics {
	const placeholder = new PIXI.Graphics();
	placeholder.roundRect(-w / 2, -h / 2, w, h, 4);
	placeholder.fill({
		color: status === "available" ? 0x5c9069 : 0x4a4843,
		alpha: 0.2,
	});
	placeholder.stroke({ color: 0x4a4843, width: 1, alpha: 0.5 });
	placeholder.label = "placeholder";
	return placeholder;
}

/**
 * Centre of the group dot in container-local pixels: the corner of the box
 * that shows as top-right on screen for the desk's rotation.
 *   0° / 270° → local top-right
 *   90°       → local top-left
 *   180°      → local bottom-left
 */
export function groupDotPosition(layout: DeskLayout, rotation: number): { x: number; y: number } {
	const r = groupDotRadius(layout);
	const halfW = layout.width / 2;
	const halfH = layout.height / 2;
	const normRot = ((rotation % 360) + 360) % 360;
	if (normRot >= 90 && normRot < 180) return { x: -halfW + r, y: -halfH + r };
	if (normRot >= 180 && normRot < 270) return { x: -halfW + r, y: halfH - r };
	return { x: halfW - r, y: -halfH + r };
}

function groupDotRadius(layout: DeskLayout): number {
	return layout.portrait.width / 6;
}

/**
 * Draw the small group-colour dot on a desk. Nothing is drawn without a
 * group colour, so the art shows untouched.
 */
export function renderGroupIndicator(
	container: PIXI.Container,
	layout: DeskLayout,
	groupColor: string | undefined,
	rotation: number,
	spaceId: string,
): void {
	if (!groupColor) return;

	const radius = groupDotRadius(layout);
	const circle = new PIXI.Graphics();
	circle.circle(0, 0, radius);
	circle.fill({ color: Number.parseInt(groupColor.replace("#", ""), 16) });
	circle.label = "groupIndicator";
	const position = groupDotPosition(layout, rotation);
	circle.position.set(position.x, position.y);

	// Dwell tooltip: hovering the dot for ≥1s shows the group name. Over/out
	// only, so clicks still select the desk underneath.
	attachGroupDotHover(circle, spaceId, radius);

	container.addChild(circle);
}

/** Dwell delay before the group-name tooltip appears. */
const GROUP_DOT_DWELL_MS = 1000;

/**
 * Make a group-indicator circle hover-aware: after a 1s dwell, fire the
 * group-dot hover callback (spaces/state.ts) with the pointer's screen
 * position; pointerout cancels the timer and clears the tooltip.
 */
function attachGroupDotHover(circle: PIXI.Graphics, spaceId: string, radius: number): void {
	circle.eventMode = "static";
	circle.hitArea = new PIXI.Circle(0, 0, radius);
	let dwellTimer: ReturnType<typeof setTimeout> | null = null;

	circle.on("pointerover", (e: PIXI.FederatedPointerEvent) => {
		const { globalX, globalY } = e;
		dwellTimer = setTimeout(() => {
			fireGroupDotHover(spaceId, { x: globalX, y: globalY });
		}, GROUP_DOT_DWELL_MS);
	});
	circle.on("pointerout", () => {
		if (dwellTimer) {
			clearTimeout(dwellTimer);
			dwellTimer = null;
		}
		fireGroupDotHover(null, null);
	});
}

/**
 * Get a cached texture by key (for synchronous access in create.ts)
 */
export function getCachedTexture(cacheKey: string): PIXI.Texture | undefined {
	return baseTextureCache.get(cacheKey);
}

/**
 * Clear the texture cache (call when component unmounts or templates change)
 */
export function clearTextureCache(): void {
	for (const texture of baseTextureCache.values()) {
		texture.destroy(true);
	}
	baseTextureCache.clear();
	loadingCache.clear();
}
