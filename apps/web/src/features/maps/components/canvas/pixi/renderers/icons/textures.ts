/**
 * Texture generation, SVG-to-texture, and cache management for icons
 */

import { ensureSvgXmlns } from "@app/map-core";
import * as PIXI from "pixi.js";

// Texture cache for icons
const textureCache = new Map<string, PIXI.Texture>();
const loadingCache = new Map<string, Promise<PIXI.Texture>>();

/** Render textures at higher resolution for crisp zooming */
export const TEXTURE_SCALE = 4;

/**
 * Get a texture from cache if it exists (synchronous check)
 */
export function getCachedTexture(cacheKey: string): PIXI.Texture | undefined {
	return textureCache.get(cacheKey);
}

/**
 * Load SVG texture asynchronously
 */
export async function loadTextureAsync(
	svgContent: string,
	cacheKey: string,
	nativeSize: { width: number; height: number } | null,
): Promise<PIXI.Texture> {
	const cached = textureCache.get(cacheKey);
	if (cached) return cached;

	const loading = loadingCache.get(cacheKey);
	if (loading) return loading;

	const loadPromise = createTextureFromSvgAsync(svgContent, nativeSize);
	loadingCache.set(cacheKey, loadPromise);

	try {
		const texture = await loadPromise;
		textureCache.set(cacheKey, texture);
		loadingCache.delete(cacheKey);
		return texture;
	} catch (error) {
		loadingCache.delete(cacheKey);
		throw error;
	}
}

/**
 * Create a PixiJS texture from SVG string asynchronously
 */
function createTextureFromSvgAsync(
	svgString: string,
	nativeSize: { width: number; height: number } | null,
): Promise<PIXI.Texture> {
	return new Promise((resolve, reject) => {
		try {
			if (!svgString || svgString.length === 0) {
				reject(new Error("Empty SVG string"));
				return;
			}

			let processedSvg = ensureSvgXmlns(svgString);

			if (nativeSize && !processedSvg.includes("width=")) {
				processedSvg = processedSvg.replace(
					"<svg",
					`<svg width="${nativeSize.width}" height="${nativeSize.height}"`,
				);
			}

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

				const width = nativeSize?.width ?? img.naturalWidth ?? img.width;
				const height = nativeSize?.height ?? img.naturalHeight ?? img.height;

				// Render at higher resolution for crisp zooming
				const scaledWidth = width * TEXTURE_SCALE;
				const scaledHeight = height * TEXTURE_SCALE;

				canvas.width = scaledWidth;
				canvas.height = scaledHeight;
				// No desaturation filter here: icon SVGs are AUTHORED as grey
				// single-tone glyphs; the user's tint is injected into the SVG
				// string (applyIconTint) before it reaches this rasterizer.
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
 * Clear the icon texture cache
 */
export function clearIconTextureCache(): void {
	for (const texture of textureCache.values()) {
		texture.destroy(true);
	}
	textureCache.clear();
	loadingCache.clear();
}

/**
 * Create a placeholder graphic while SVG loads
 */
export function createPlaceholder(w: number, h: number, color: number): PIXI.Graphics {
	const placeholder = new PIXI.Graphics();
	placeholder.roundRect(-w / 2, -h / 2, w, h, 4);
	placeholder.fill({ color, alpha: 0.2 });
	placeholder.stroke({ color, width: 1, alpha: 0.5 });
	return placeholder;
}
